namespace Capr.Libraries.Core.School;

public class Course : Entity
{
    private readonly List<Classroom> _classrooms = 
                                        new List<Classroom>(); 

    public DayOfWeek Day { get; set; }
    public TimeOnly StartTime { get; set; }
    public TimeOnly EndTime { get; set; }

    public IReadOnlyList<Classroom> Classrooms => _classrooms;

    public Course(Classroom[] classrooms) 
    {
        foreach(Classroom classroom in classrooms) 
            this._classrooms.Add(classroom);
    }
}