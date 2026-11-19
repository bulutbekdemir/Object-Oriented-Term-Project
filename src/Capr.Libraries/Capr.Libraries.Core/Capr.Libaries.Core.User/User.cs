using Capr.Libraries.Core.Sensor;

namespace Capr.Libraries.Core.User;

public abstract record User : Entity, ICreateAlarm
{
    public required string Name {get; set;}
    public string? MiddleName{get; set;};
    public required string Surname {get; set;}
    public required string Email {get; set;}
    public string? PhoneNumber {get; set;}

    public virtual AlarmRule CreateAlarmRule(
                            Classroom classroom,
                            SensorType sensorType,
                            ComparisonCondition condition,
                            decimal threshold)
    {
        return new AlarmRule
        {
            CreatedBy = this,
            Classroom = classroom,
            SensorType = sensorType,
            Condition = condition,
            Threshold = threshold
        };
    }
}