namespace Capr.Libraries.Core;

public class Classroom : Entity
{
    public required string Name { get; set; }
    public string? Faculty { get; set; }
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