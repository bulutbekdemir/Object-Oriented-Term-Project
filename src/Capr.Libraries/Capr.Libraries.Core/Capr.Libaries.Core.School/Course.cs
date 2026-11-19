namespace Capr.Libraries.Core.School;

public class Course : Entity
{
    private readonly List<readonly Classroom> _classroomList = 
                                        new List<Classroom>(); 

    public DayOfWeek Day { get; set; }
    public TimeOnly StartTime { get; set; }
    public TimeOnly EndTime { get; set; }

    public IReadOnlyList List<readonly Classroom> ClassroomList 
                                                => _classroomList;

    public Course(Classroom classroom) 
    {
        this._classroom = classroom;

    }
}