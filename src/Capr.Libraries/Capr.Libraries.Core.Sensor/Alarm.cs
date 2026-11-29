namespace Capr.Libraries.Core.Sensor;

public sealed class AlarmRule : Entity
{
    public required Guid CreatedByUserId { get; init; }
    public required Guid ClassroomId { get; init; }
    public required SensorType SensorType { get; init; }
    public required ComparisonCondition Condition { get; init; }
    public required decimal Threshold { get; init; }

    public bool IsTriggered(decimal currentValue)
    {
        return Condition switch
        {
            ComparisonCondition.GreaterThan => currentValue > Threshold,
            ComparisonCondition.GreaterThanOrEqual => currentValue >= Threshold,
            ComparisonCondition.LessThan => currentValue < Threshold,
            ComparisonCondition.LessThanOrEqual => currentValue <= Threshold,
            ComparisonCondition.Equal => currentValue == Threshold,
            _ => false
        };
    }
}

public sealed record AlarmEvent : EntityRecord
{
    public required Guid AlarmRuleId { get; init; }

    public required Guid SensorId { get; init; }

    public required decimal ObservedValue { get; init; }

    public DateTime TriggeredAt { get; init; } = DateTime.UtcNow;
}