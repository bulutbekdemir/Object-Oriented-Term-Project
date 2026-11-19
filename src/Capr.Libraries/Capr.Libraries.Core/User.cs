using System;
using Capr.Libraries.Core.Entity;
namespace Capr.Libraries.Core;

public abstract class User : Entity
{
    public required string Name {get; set;}
    public string? MiddleName{get; set;};
    public required string Surname {get; set;}
    public required string Email {get; set;}
    public string? PhoneNumber {get; set;}
}

public class Student : User
{
    private string StudentNumber {get; init;}
    public required string Faculty {get; init;}
    public required string Program {get; init;}
}

public class Teacher : Student
{
    public required ClassroomRecord Room {get; set;}
    public required 
}

/// Nothing more to add
public class Engineer : User 
{
    public string EmployeeNumber {get; init;}
}