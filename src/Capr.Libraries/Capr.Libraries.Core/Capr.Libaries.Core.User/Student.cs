using System;
using Capr.Libraries.Core.Sensor;
using Capr.Libraries.Core.School;

namespace Capr.Libraries.Core.User;

public class Student : EducationUser
{
    public override AlarmRule CreateAlarmRule(
                                Classroom classroom,
                                SensorType sensorType,
                                ComparisonCondition condition,
                                decimal threshold)
    {
        throw new InvalidOperationException("Student can NOT create alarm rule."); 
    }
}