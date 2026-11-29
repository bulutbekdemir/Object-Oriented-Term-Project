using Capr.Libraries.Core.School;

namespace Capr.Libraries.Core.Sensor;

public enum SensorType
{
    Temperature,
    Humidity,
    CarbonDioxide,
    PM1,
    PM2_5,
    PM4,
    PM10,
    VOC,
    NOx
}

public enum ComparisonCondition
{
    GreaterThan,
    GreaterThanOrEqual,
    LessThan,
    LessThanOrEqual,
    Equal
}

public class Sensor : Entity
{
    public Guid ClassroomId { get; init; }

    public Sensor(Guid ClassroomId)
    {
        this.ClassroomId = ClassroomId;
    }
}
