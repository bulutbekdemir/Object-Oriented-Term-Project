using Capr.Libraries.Core.Sensor;
using Capr.Libraries.Core.School;

namespace Capr.Libraries.Core.User;

public abstract class User : Entity
{
    public required string Name {get; set;}
    public string? MiddleName{get; set;}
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
            CreatedByUserId = this.Id,
            ClassroomId = classroom.Id,
            SensorType = sensorType,
            Condition = condition,
            Threshold = threshold
        };
    }
}