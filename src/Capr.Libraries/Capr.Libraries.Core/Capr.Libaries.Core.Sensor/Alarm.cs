using Capr.Libraries.Core.School;
using Capr.Libraries.Core.User;

namespace Capr.Libraries.Core.Sensor;

public sealed class AlarmRule : Entity
{
    public required User.User CreatedBy { get; init; }
    public required Classroom Classroom { get; init; }
    public required SensorType SensorType { get; init; }
    public required ComparisonCondition Condition { get; init; }
    public required decimal Threshold { get; init; }

    public bool IsTriggered(decimal currentValue)
    {
        return Condition switch
        {
            ComparisonCondition.GreaterThan =>
                currentValue > this.Threshold,

            ComparisonCondition.GreaterThanOrEqual =>
                currentValue >= this.Threshold,

            ComparisonCondition.LessThan =>
                currentValue < this.Threshold,

            ComparisonCondition.LessThanOrEqual =>
                currentValue <= this.Threshold,

            ComparisonCondition.Equal =>
                currentValue == this.Threshold,

            _ => false
        };
    }
}