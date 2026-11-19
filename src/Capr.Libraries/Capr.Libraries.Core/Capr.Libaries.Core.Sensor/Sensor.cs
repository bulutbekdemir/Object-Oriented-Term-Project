using Capr.Libraries.Core.School;

namespace Capr.Libraries.Core.Sensor;

public enum SensorType
{
    Temperature,
    Humidity,
    CarbonDioxide,
    PM1,
    PM2_5,
    PM10
}

public enum ComparisonCondition
{
    GreaterThan,
    GreaterThanOrEqual,
    LessThan,
    LessThanOrEqual,
    Equal
}

public sealed class Sensor : Entity
{
    public required SensorType Type { get; init; }

    public required Classroom Classroom { get; init; }
}
