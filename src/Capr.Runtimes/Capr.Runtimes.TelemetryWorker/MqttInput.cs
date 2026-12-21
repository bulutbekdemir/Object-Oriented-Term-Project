using MQTTnet;
using MQTTnet.Formatter;
using MQTTnet.Protocol;
using System.Text.Json;

namespace Capr.Runtimes.TelemetryWorker;

internal static class MqttInput
{
    public static async Task<int> RunAsync(Func<string, string, CancellationToken, Task<int>> handleMessage)
    {
        string host = Environment.GetEnvironmentVariable("MQTT") ?? "127.0.0.1";
        string? username = Environment.GetEnvironmentVariable("MQTT_USERNAME");
        string? password = Environment.GetEnvironmentVariable("MQTT_PASSWORD");
        bool tls = Environment.GetEnvironmentVariable("MQTT_TLS") == "true";
        string port = Environment.GetEnvironmentVariable("MQTT_PORT") ?? (tls ? "8883" : "1883");
        string clientId = Environment.GetEnvironmentVariable("MQTT_CLIENT_ID") ?? "capr-telemetry-worker";
        if (!int.TryParse(port, out int portNumber) || portNumber is < 1 or > 65535 ||
            string.IsNullOrEmpty(username) != string.IsNullOrEmpty(password))
        {
            Console.Error.WriteLine("Set a valid MQTT_PORT and supply both MQTT credentials or neither.");
            return 1;
        }

        using var shutdown = new CancellationTokenSource();
        Console.CancelKeyPress += (_, args) =>
        {
            args.Cancel = true;
            shutdown.Cancel();
        };

        var factory = new MqttClientFactory();
        using var mqtt = factory.CreateMqttClient();
        var options = new MqttClientOptionsBuilder()
            .WithTcpServer(host, portNumber)
            .WithClientId(clientId)
            .WithProtocolVersion(MqttProtocolVersion.V311)
            .WithCleanSession(false);
        if (!string.IsNullOrEmpty(username))
        {
            options.WithCredentials(username, password);
        }
        if (tls)
        {
            options.WithTlsOptions(settings => settings.UseTls());
        }

        var subscription = factory.CreateSubscribeOptionsBuilder()
            .WithTopicFilter(filter => filter.WithTopic("capr/v1/classrooms/+/devices/+/telemetry")
                .WithQualityOfServiceLevel(MqttQualityOfServiceLevel.AtLeastOnce))
            .Build();
        TaskCompletionSource reconnect = new(TaskCreationOptions.RunContinuationsAsynchronously);
        mqtt.DisconnectedAsync += _ =>
        {
            reconnect.TrySetResult();
            return Task.CompletedTask;
        };
        mqtt.ApplicationMessageReceivedAsync += async message =>
        {
            message.AutoAcknowledge = false;
            try
            {
                int result = await handleMessage(message.ApplicationMessage.Topic,
                    message.ApplicationMessage.ConvertPayloadToString(), shutdown.Token);
                if (result != 2)
                {
                    await message.AcknowledgeAsync(shutdown.Token);
                    return;
                }
            }
            catch (Exception error) when (error is HttpRequestException or OperationCanceledException or JsonException)
            {
                Console.Error.WriteLine($"Telemetry processing interrupted: {error.Message}");
            }

            // An unacknowledged QoS 1 message can be replayed when the session reconnects.
            reconnect.TrySetResult();
        };

        try
        {
            while (!shutdown.IsCancellationRequested)
            {
                reconnect = new(TaskCreationOptions.RunContinuationsAsynchronously);
                try
                {
                    var connected = await mqtt.ConnectAsync(options.Build(), shutdown.Token);
                    if (connected.ResultCode != MqttClientConnectResultCode.Success)
                    {
                        Console.Error.WriteLine($"MQTT connection refused: {connected.ResultCode}.");
                        return 1;
                    }

                    var subscribed = await mqtt.SubscribeAsync(subscription, shutdown.Token);
                    if (subscribed.Items.Any(item => (int)item.ResultCode >= 128))
                    {
                        Console.Error.WriteLine("The broker refused the telemetry subscription.");
                        return 1;
                    }

                    Console.WriteLine($"Listening for telemetry on {host}:{portNumber}.");
                    await reconnect.Task.WaitAsync(shutdown.Token);
                    if (mqtt.IsConnected)
                    {
                        await mqtt.DisconnectAsync(cancellationToken: shutdown.Token);
                    }
                }
                catch (MQTTnet.Exceptions.MqttCommunicationException error)
                {
                    Console.Error.WriteLine($"MQTT connection interrupted: {error.Message}");
                }

                await Task.Delay(TimeSpan.FromSeconds(5), shutdown.Token);
            }
        }
        catch (OperationCanceledException) when (shutdown.IsCancellationRequested)
        {
            // Ctrl+C or service shutdown.
        }

        return 0;
    }
}
