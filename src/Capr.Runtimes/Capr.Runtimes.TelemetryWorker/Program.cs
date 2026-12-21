using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Capr.Libraries.Core.Sensor;
using Capr.Runtimes.TelemetryWorker;

if (args.Length != 2 && !args.SequenceEqual(["--mqtt"]) && !args.SequenceEqual(["--notify"]))
{
    Console.WriteLine("Usage: dotnet run -- '<topic>' '<json>'");
    Console.WriteLine("       dotnet run -- --mqtt");
    Console.WriteLine("       dotnet run -- --notify");
    return 1;
}

if (File.Exists(".env"))
{
    EnvReader.Load(".env");
}

string pocketBaseUrl = Environment.GetEnvironmentVariable("PB_URL") ?? "http://127.0.0.1:8090";
using var client = new HttpClient { BaseAddress = new Uri(pocketBaseUrl), Timeout = TimeSpan.FromSeconds(30) };
DateTimeOffset loginExpires = DateTimeOffset.MinValue;

if (args.Length == 1)
{
    return args[0] == "--mqtt"
        ? await MqttInput.RunAsync(HandleMessageAsync)
        : await NotificationDispatch.RunAsync(client, SignInAsync);
}

return await HandleMessageAsync(args[0], args[1], CancellationToken.None);

async Task<int> HandleMessageAsync(string topic, string payloadJson, CancellationToken cancellationToken)
{
    string[] parts = topic.Split('/');
    if (parts.Length != 7 ||
        parts[0] != "capr" || parts[1] != "v1" || parts[2] != "classrooms" ||
        parts[4] != "devices" || parts[6] != "telemetry" ||
        !Guid.TryParseExact(parts[3], "D", out Guid classroomId) ||
        !Guid.TryParseExact(parts[5], "D", out Guid deviceId))
    {
        Console.WriteLine("Invalid telemetry topic.");
        return 1;
    }

    JsonElement payload;
    try
    {
        payload = JsonSerializer.Deserialize<JsonElement>(payloadJson);
    }
    catch (JsonException)
    {
        Console.WriteLine("The payload is not valid JSON.");
        return 1;
    }

    if (payload.ValueKind != JsonValueKind.Object ||
        !payload.TryGetProperty("Mid", out JsonElement mid) ||
        mid.ValueKind != JsonValueKind.String ||
        string.IsNullOrWhiteSpace(mid.GetString()))
    {
        Console.WriteLine("The payload needs a message ID.");
        return 1;
    }
    string messageId = mid.GetString()!;

    if (!payload.TryGetProperty("At", out JsonElement at) ||
        at.ValueKind != JsonValueKind.String ||
        !at.TryGetDateTimeOffset(out DateTimeOffset observedAt))
    {
        Console.WriteLine("The payload needs a valid At timestamp.");
        return 1;
    }

    if (!await SignInAsync(cancellationToken))
    {
        return 2;
    }

    // Check the room assignment in the same lookup as the device GUID.
    string deviceFilter = Uri.EscapeDataString($"guid = '{deviceId}' && classroom.guid = '{classroomId}'");
    using var deviceResponse = await client.GetAsync($"/api/collections/devices/records?filter={deviceFilter}", cancellationToken);
    if (!deviceResponse.IsSuccessStatusCode)
    {
        Console.WriteLine($"Device lookup failed: {(int)deviceResponse.StatusCode}.");
        loginExpires = DateTimeOffset.MinValue;
        return 2;
    }

    using var devices = JsonDocument.Parse(await deviceResponse.Content.ReadAsStringAsync(cancellationToken));
    JsonElement matches = devices.RootElement.GetProperty("items");
    if (matches.GetArrayLength() == 0)
    {
        Console.WriteLine("The device is not registered to this classroom.");
        return 1;
    }

    // PocketBase relation fields use record IDs, not the GUIDs from the topic.
    JsonElement device = matches[0];
    string deviceRecordId = device.GetProperty("id").GetString()!;
    string classroomRecordId = device.GetProperty("classroom").GetString()!;
    using var alarmsResponse = await client.GetAsync($"/api/capr/worker/alarms/{classroomRecordId}", cancellationToken);
    if (!alarmsResponse.IsSuccessStatusCode)
    {
        Console.WriteLine($"Alarm lookup failed: {(int)alarmsResponse.StatusCode}.");
        loginExpires = DateTimeOffset.MinValue;
        return 2;
    }

    using var alarmList = JsonDocument.Parse(await alarmsResponse.Content.ReadAsStringAsync(cancellationToken));
    var alarms = alarmList.RootElement.EnumerateArray().Select(alarm =>
    {
        string metric = alarm.GetProperty("metric").GetString()!;
        bool latched = alarm.GetProperty("latched").GetBoolean();
        decimal threshold = alarm.GetProperty("threshold").GetDecimal();
        if (payload.TryGetProperty(metric, out JsonElement reading) &&
            reading.ValueKind == JsonValueKind.Number && reading.TryGetDecimal(out decimal value))
        {
            var rule = new AlarmRule
            {
                ClassroomId = classroomId,
                CreatedByUserId = Guid.Empty,
                SensorType = metric == "CO2" ? SensorType.CarbonDioxide : SensorType.Temperature,
                Condition = ComparisonCondition.GreaterThanOrEqual,
                Threshold = threshold
            };
            latched = latched
                ? value >= threshold - (metric == "CO2" ? 75m : 3m)
                : rule.IsTriggered(value);
        }
        return new { id = alarm.GetProperty("id").GetString(), revision = alarm.GetProperty("revision").GetInt32(), latched };
    }).ToArray();

    using var saveResponse = await client.PostAsJsonAsync("/api/capr/worker/readings", new
    {
        device = deviceRecordId,
        classroom = classroomRecordId,
        message_id = messageId,
        observed_at = observedAt.UtcDateTime,
        payload,
        alarms
    }, cancellationToken);

    if (saveResponse.IsSuccessStatusCode)
    {
        Console.WriteLine(saveResponse.StatusCode == HttpStatusCode.OK
            ? $"Reading {messageId} is already stored."
            : $"Saved reading {messageId}.");
        return 0;
    }

    Console.WriteLine($"Saving the reading failed: {(int)saveResponse.StatusCode}.");
    loginExpires = DateTimeOffset.MinValue;
    return saveResponse.StatusCode == HttpStatusCode.BadRequest ? 1 : 2;
}

async Task<bool> SignInAsync(CancellationToken cancellationToken)
{
    if (DateTimeOffset.UtcNow < loginExpires)
    {
        return true;
    }

    string? email = Environment.GetEnvironmentVariable("PB_ACCOUNT_EMAIL");
    string? password = Environment.GetEnvironmentVariable("PB_PASSWORD");
    if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password))
    {
        Console.Error.WriteLine("Set PB_ACCOUNT_EMAIL and PB_PASSWORD for your telemetry worker account.");
        return false;
    }

    using var response = await client.PostAsJsonAsync("/api/collections/telemetry_workers/auth-with-password",
        new { identity = email, password }, cancellationToken);
    if (!response.IsSuccessStatusCode)
    {
        Console.Error.WriteLine($"PocketBase login failed: {(int)response.StatusCode}.");
        return false;
    }

    using var login = JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancellationToken));
    string token = login.RootElement.GetProperty("token").GetString()!;
    client.DefaultRequestHeaders.Remove("Authorization");
    client.DefaultRequestHeaders.TryAddWithoutValidation("Authorization", token);
    loginExpires = DateTimeOffset.UtcNow.AddHours(1);
    return true;
}
