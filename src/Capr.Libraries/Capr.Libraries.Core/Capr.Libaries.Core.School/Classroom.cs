using Capr.Libraries.Core;

namespace Capr.Libraries.Core.School;

public class Classroom : Entity
{
    public required string Name { get; init; }
    public required string Faculty { get; init; }

    public required Dictionary<DayOfWeek, List<Course>> ClassTimes
                     =  new Dictionary<DayOfWeek, List<Course>>();
}
