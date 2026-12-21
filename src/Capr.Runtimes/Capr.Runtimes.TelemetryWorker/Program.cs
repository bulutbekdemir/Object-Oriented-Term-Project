using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Capr.Runtimes.TelemetryWorker;

if (args.Length != 2)
{
    Console.WriteLine("Usage: dotnet run -- '<topic>' '<json>'");
    return 1;
}

return await HandleMessageAsync(args[0], args[1]);

static async Task<int> HandleMessageAsync(string topic, string payloadJson)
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

    if (File.Exists(".env"))
    {
        EnvReader.Load(".env");
    }

    string? email = Environment.GetEnvironmentVariable("PB_ACCOUNT_EMAIL");
    string? password = Environment.GetEnvironmentVariable("PB_PASSWORD");
    if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password))
    {
        Console.WriteLine("Set PB_ACCOUNT_EMAIL and PB_PASSWORD for your telemetry worker account.");
        return 1;
    }

    string pocketBaseUrl = Environment.GetEnvironmentVariable("PB_URL") ?? "http://127.0.0.1:8090";
    using var client = new HttpClient { BaseAddress = new Uri(pocketBaseUrl) };
    using var loginResponse = await client.PostAsJsonAsync(
        "/api/collections/telemetry_workers/auth-with-password",
        new { identity = email, password });

    if (!loginResponse.IsSuccessStatusCode)
    {
        Console.WriteLine($"PocketBase login failed: {(int)loginResponse.StatusCode}.");
        return 1;
    }

    using var login = JsonDocument.Parse(await loginResponse.Content.ReadAsStringAsync());
    string token = login.RootElement.GetProperty("token").GetString()!;
    client.DefaultRequestHeaders.TryAddWithoutValidation("Authorization", token);

    // Check the room assignment in the same lookup as the device GUID.
    string deviceFilter = Uri.EscapeDataString($"guid = '{deviceId}' && classroom.guid = '{classroomId}'");
    using var deviceResponse = await client.GetAsync($"/api/collections/devices/records?filter={deviceFilter}");
    if (!deviceResponse.IsSuccessStatusCode)
    {
        Console.WriteLine($"Device lookup failed: {(int)deviceResponse.StatusCode}.");
        return 1;
    }

    using var devices = JsonDocument.Parse(await deviceResponse.Content.ReadAsStringAsync());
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
    const string readingsPath = "/api/collections/readings/records";
    using var saveResponse = await client.PostAsJsonAsync(readingsPath, new
    {
        device = deviceRecordId,
        classroom = classroomRecordId,
        message_id = messageId,
        observed_at = observedAt.UtcDateTime,
        payload
    });

    if (saveResponse.IsSuccessStatusCode)
    {
        Console.WriteLine($"Saved reading {messageId}.");
        return 0;
    }

    if (saveResponse.StatusCode == HttpStatusCode.BadRequest)
    {
        // PocketBase rejects a repeated message ID for this device with a unique-index error.
        using var error = JsonDocument.Parse(await saveResponse.Content.ReadAsStringAsync());
        if (error.RootElement.TryGetProperty("data", out JsonElement fields) &&
            fields.TryGetProperty("message_id", out JsonElement messageIdError) &&
            messageIdError.GetProperty("code").GetString() == "validation_not_unique")
        {
            Console.WriteLine($"Reading {messageId} is already stored.");
            return 0;
        }
    }

    Console.WriteLine($"Saving the reading failed: {(int)saveResponse.StatusCode}.");
    return 1;
}
