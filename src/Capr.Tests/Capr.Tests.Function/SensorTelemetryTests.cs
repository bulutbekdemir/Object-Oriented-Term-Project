using System.Text.Json;
using Capr.Libraries.Telemetry;
using Xunit;
using Sensors = Capr.Libraries.Core.Sensor;

namespace Capr.Tests.Function;

public sealed class SensorTelemetryTests
{
    private static readonly Guid ClassroomId = Guid.Parse("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
    private static readonly Guid DeviceId = Guid.Parse("11111111-2222-3333-4444-555555555555");

    private const string MessageId = "8K2P9";

    [Fact]
    public void TemperatureHumiditySensor_ProducesTemperatureAndHumidity()
    {
        var sensor = new Sensors.TH_Sensor { Id = DeviceId, ClassroomId = ClassroomId };
        AddTemperatureAndHumidity(sensor);

        var telemetry = new TH_Sensor(new FixedTelemetryId(), new CreateTelemetry(), sensor)
        {
            ClassroomId = sensor.ClassroomId,
            DeviceId = sensor.Id
        };

        AssertTelemetry(sensor, telemetry, ("T", 22.6m), ("H", 45m));
    }

    [Fact]
    public void CarbonDioxideSensor_IncludesCarbonDioxide()
    {
        var sensor = new Sensors.CO2_Sensor { Id = DeviceId, ClassroomId = ClassroomId };
        AddTemperatureAndHumidity(sensor);
        sensor.NewCO2(720);

        TH_Sensor telemetry = new CO2_Sensor(new FixedTelemetryId(), new CreateTelemetry(), sensor)
        {
            ClassroomId = sensor.ClassroomId,
            DeviceId = sensor.Id
        };

        AssertTelemetry(sensor, telemetry, ("T", 22.6m), ("H", 45m), ("CO2", 720m));
    }

    [Fact]
    public void ParticulateSensor_IncludesItsAdditionalMeasurements()
    {
        var sensor = new Sensors.PM_Sensor { Id = DeviceId, ClassroomId = ClassroomId };
        AddTemperatureAndHumidity(sensor);
        sensor.NewPM1(1.1m);
        sensor.NewPM2_5(2.5m);
        sensor.NewPM4(4.4m);
        sensor.NewPM10(10.2m);
        sensor.NewVOC(60m);
        sensor.NewNOx(12m);

        TH_Sensor telemetry = new PM_Sensor(new FixedTelemetryId(), new CreateTelemetry(), sensor)
        {
            ClassroomId = sensor.ClassroomId,
            DeviceId = sensor.Id
        };

        AssertTelemetry(sensor, telemetry,
            ("T", 22.6m), ("H", 45m), ("PM1", 1.1m), ("PM2_5", 2.5m),
            ("PM4", 4.4m), ("PM10", 10.2m), ("VOC", 60m), ("NOx", 12m));
    }

    private static void AddTemperatureAndHumidity(Sensors.TH_Sensor sensor)
    {
        sensor.NewTemperature(22.6m);
        sensor.NewHumidity(45m);
    }

    private static void AssertTelemetry(
        Sensors.SensorReading sensor,
        TH_Sensor telemetry,
        params (string Key, decimal Value)[] measurements)
    {
        Assert.Equal($"capr/v1/classrooms/{ClassroomId}/devices/{DeviceId}/telemetry", telemetry.Topic);

        string json = telemetry.ToJson();
        Assert.Equal(json, telemetry.ToJson());
        using var document = JsonDocument.Parse(json);
        JsonElement payload = document.RootElement;
        var expectedKeys = measurements.Select(measurement => measurement.Key)
            .Concat(new[] { "At", "Mid" })
            .Order(StringComparer.Ordinal)
            .ToArray();
        var actualKeys = payload.EnumerateObject()
            .Select(property => property.Name)
            .Order(StringComparer.Ordinal)
            .ToArray();

        Assert.Equal(expectedKeys, actualKeys);
        Assert.Equal(MessageId, payload.GetProperty("Mid").GetString());

        DateTime timestamp = payload.GetProperty("At").GetDateTime();
        Assert.Equal(DateTimeKind.Utc, timestamp.Kind);
        Assert.Equal(sensor.GetLastReading(), timestamp);

        foreach (var (key, value) in measurements)
        {
            Assert.Equal(value, payload.GetProperty(key).GetDecimal());
        }
    }

    private sealed class FixedTelemetryId : ICreateTelemetryId
    {
        public string NewMsgId() => MessageId;
    }
}
