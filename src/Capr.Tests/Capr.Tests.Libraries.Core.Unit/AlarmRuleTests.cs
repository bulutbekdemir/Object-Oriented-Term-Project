using Capr.Libraries.Core.Sensor;
using Xunit;

namespace Capr.Tests.Libraries.Core.Unit;

public sealed class AlarmRuleTests
{
    [Theory]
    [InlineData(ComparisonCondition.GreaterThan, false, false, true)]
    [InlineData(ComparisonCondition.GreaterThanOrEqual, false, true, true)]
    [InlineData(ComparisonCondition.LessThan, true, false, false)]
    [InlineData(ComparisonCondition.LessThanOrEqual, true, true, false)]
    [InlineData(ComparisonCondition.Equal, false, true, false)]
    public void IsTriggered_HandlesValuesBelowAtAndAboveThreshold(
        ComparisonCondition condition, bool below, bool equal, bool above)
    {
        var rule = new AlarmRule
        {
            CreatedByUserId = Guid.NewGuid(),
            ClassroomId = Guid.NewGuid(),
            SensorType = SensorType.Temperature,
            Condition = condition,
            Threshold = 25m
        };

        Assert.Equal(below, rule.IsTriggered(24.9m));
        Assert.Equal(equal, rule.IsTriggered(25m));
        Assert.Equal(above, rule.IsTriggered(25.1m));
    }
}
