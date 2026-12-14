using MQTTnet;

namespace Capr.Runtimes.MockSensor;

public sealed class MqttPublisher : IDisposable
{
    private readonly IMqttClient _client = new MqttClientFactory().CreateMqttClient();

    public async Task ConnectAsync(
        string host, int port, string clientId, CancellationToken cancellationToken = default)
    {
        var options = new MqttClientOptionsBuilder()
            .WithTcpServer(host, port)
            .WithClientId(clientId)
            .Build();

        var result = await _client.ConnectAsync(options, cancellationToken);
        if (result.ResultCode != MqttClientConnectResultCode.Success)
            throw new InvalidOperationException($"MQTT connection refused: {result.ResultCode}");
    }

    public async Task PublishAsync(
        string topic, string payload, CancellationToken cancellationToken = default)
    {
        var message = new MqttApplicationMessageBuilder()
            .WithTopic(topic)
            .WithPayload(payload)
            .Build();

        var result = await _client.PublishAsync(message, cancellationToken);
        if (!result.IsSuccess)
            throw new InvalidOperationException($"MQTT publish failed: {result.ReasonCode}");
    }

    public void Dispose() => _client.Dispose();
}
