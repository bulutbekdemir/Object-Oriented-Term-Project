using Capr.Libraries.Core.Sensor;
using Xunit;

namespace Capr.Tests.Libraries.Core.Unit;

public sealed class SensorTests
{
    [Fact]
    public void UpdatingTemperature_ReplacesItsReadingAndPreservesHumidity()
    {
        var sensor = new TH_Sensor { ClassroomId = Guid.NewGuid() };
        sensor.NewTemperature(20m);
        sensor.NewHumidity(48m);

        sensor.NewTemperature(23m);

        Assert.Equal(23m, sensor.GetTemperature());
        Assert.Equal(48m, sensor.GetHumidity());
        Assert.Equal(2, sensor.Reading.Count);
        Assert.Equal(DateTimeKind.Utc, sensor.GetLastReading().Kind);
    }

    [Fact]
    public void RecordingZero_AddsAReadingForThatMetric()
    {
        var sensor = new CO2_Sensor { ClassroomId = Guid.NewGuid() };
        Assert.False(sensor.Reading.ContainsKey(SensorType.CarbonDioxide));

        sensor.NewCO2(0);

        Assert.Equal(0, sensor.GetCO2());
        Assert.Equal(0m, sensor.Reading[SensorType.CarbonDioxide]);
    }
}
