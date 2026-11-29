using Capr.Libraries.Core.School;
using Capr.Libraries.Core.Sensor;
using Capr.Libraries.Core.User;
using Xunit;

namespace Capr.Tests.Libraries.Core.Unit;

public sealed class UserTests
{
    private readonly Classroom _classroom = new() { Name = "A101", Faculty = "Engineering" };

    [Fact]
    public void EngineerCanCreateAnAlarmRule()
    {
        User engineer = new Engineer
        {
            Name = "Deniz", Surname = "Kaya", Email = "deniz@example.test", EmployeeNumber = "E1"
        };

        AssertRuleCreatedBy(engineer);
    }

    [Fact]
    public void TeacherCanCreateAnAlarmRule()
    {
        User teacher = new Teacher
        {
            Name = "Ece", Surname = "Kaya", Email = "ece@example.test",
            SchoolId = "T1", Faculty = "Engineering", Program = "Computing", Room = _classroom
        };

        AssertRuleCreatedBy(teacher);
    }

    [Fact]
    public void StudentCannotCreateAnAlarmRuleThroughTheUserApi()
    {
        User student = CreateStudent();

        Assert.Throws<InvalidOperationException>(() =>
            student.CreateAlarmRule(_classroom, SensorType.Temperature, ComparisonCondition.GreaterThan, 25m));
    }

    [Fact]
    public void EducationUserCanAddAndRemoveACourse()
    {
        var student = CreateStudent();
        var course = new Course([_classroom]);

        student.AddCourse(course);
        Assert.Same(course, Assert.Single(student.Courses));

        student.RemoveCourse(course);
        Assert.Empty(student.Courses);
    }

    private void AssertRuleCreatedBy(User user)
    {
        var rule = user.CreateAlarmRule(_classroom, SensorType.Temperature, ComparisonCondition.GreaterThan, 25m);

        Assert.Equal(user.Id, rule.CreatedByUserId);
        Assert.Equal(_classroom.Id, rule.ClassroomId);
        Assert.Equal(SensorType.Temperature, rule.SensorType);
        Assert.Equal(ComparisonCondition.GreaterThan, rule.Condition);
        Assert.Equal(25m, rule.Threshold);
    }

    private static Student CreateStudent() => new()
    {
        Name = "Can", Surname = "Kaya", Email = "can@example.test",
        SchoolId = "S1", Faculty = "Engineering", Program = "Computing"
    };
}
