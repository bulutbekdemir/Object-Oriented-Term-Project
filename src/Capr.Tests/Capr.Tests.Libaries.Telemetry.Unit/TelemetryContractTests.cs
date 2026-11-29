using System.Text.Json;
using Capr.Libraries.Core.Sensor;
using Capr.Libraries.Telemetry;
using Xunit;
using TemperatureHumidityTelemetry = Capr.Libraries.Telemetry.TH_Sensor;

namespace Capr.Tests.Libaries.Telemetry.Unit;

public sealed class TelemetryContractTests
{
    private static readonly Guid ClassroomId = Guid.Parse("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
    private static readonly Guid DeviceId = Guid.Parse("11111111-2222-3333-4444-555555555555");
    private static readonly DateTime MeasuredAtUtc = new(2026, 11, 29, 12, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void CreateTopic_UsesClassroomAndDeviceIdsInDocumentedOrder()
    {
        string topic = new CreateTelemetry().CreateTopic(ClassroomId, DeviceId);

        Assert.Equal(
            "capr/v1/classrooms/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/devices/11111111-2222-3333-4444-555555555555/telemetry",
            topic);
    }

    [Fact]
    public void TemperaturePayload_UsesDocumentedSingleReadingContract()
    {
        var telemetry = new TemperatureHumidityTelemetry(new CreateTelemetry(), new SensorData())
        {
            ClassroomId = ClassroomId,
            DeviceId = DeviceId
        };

        using var document = JsonDocument.Parse(telemetry.ToJson());
        JsonElement payload = document.RootElement;

        string[] keys = payload.EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal).ToArray();
        Assert.Equal(new[] { "At", "Cid", "Did", "H", "T" }, keys);
        Assert.False(string.IsNullOrWhiteSpace(payload.GetProperty("messageId").GetString()));
        Assert.Equal("Temperature", payload.GetProperty("sensorType").GetString());
        Assert.Equal(22.6m, payload.GetProperty("value").GetDecimal());
        Assert.Equal("Celsius", payload.GetProperty("unit").GetString());

        DateTimeOffset measuredAt = payload.GetProperty("measuredAtUtc").GetDateTimeOffset();
        Assert.Equal(TimeSpan.Zero, measuredAt.Offset);
        Assert.Equal(MeasuredAtUtc, measuredAt.UtcDateTime);
    }

    private sealed class SensorData : ITH_SensorData
    {
        public DateTime GetLastReading() => MeasuredAtUtc;
        public decimal GetTemperature() => 22.6m;
        public decimal GetHumidity() => 45m;
    }
}
