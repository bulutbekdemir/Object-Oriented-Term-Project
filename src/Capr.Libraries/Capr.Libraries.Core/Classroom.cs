namespace Capr.Libraries.Core;

///<summary>
/// A classroom is not meant to be 
/// changing its names or faculty
/// </summary>
public class ClassroomRecord : Entity
{
    public required string Name { get; init; }
    public required string Faculty { get; init; }
}

public class Classroom 
{
    public required Classroom ClassroomId {get; set;}
    public required Classroom Classroom;

    public required Dictionary<DayOfWeek, List<Course>> ClassTimes
    =  new Dictionary<DayOfWeek, List<Course>>();
}

public class Course : Entity
{
    public Guid ClassroomId { get; set; }
    private readonly List<Classroom> _classroomList = 
        new List<Classroom>(); 

    public DayOfWeek Day { get; set; }
    public TimeOnly StartTime { get; set; }
    public TimeOnly EndTime { get; set; }

    public Course(Classroom _classroom) 
    {
        this._classroom = _classroom;

    }
}