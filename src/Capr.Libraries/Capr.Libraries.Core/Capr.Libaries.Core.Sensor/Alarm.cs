using Capr.Libraries.Core.School;
// Alias usage recommended by LLM.
using CaprUser = Capr.Libraries.Core.User.User;

namespace Capr.Libraries.Core.Sensor;

public sealed class AlarmRule : Entity
{
    public required CaprUser CreatedBy { get; init; }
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