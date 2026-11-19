using Capr.Libraries.Core.School;

namespace Capr.Libraries.Core.User;

public class Teacher : EducationUser
{
    public required Classroom Room {get; set;}
}