using Capr.Libraries.Core.School;

namespace Capr.Libraries.Core.User;

public abstract record EducationUser : User 
{
    private readonly List<Course> _courses = [];

    public required string SchoolId { get; init; }
    public required string Faculty { get; init; }
    public required string Program { get; init; }

    public IReadOnlyList<Course> Courses => _courses;

    public void AddCourse(Course course)
    {
        this._courses.Add(course);
    }

    public void RemoveCourse(Course course)
    {
        this._courses.Remove(course);
    }

}