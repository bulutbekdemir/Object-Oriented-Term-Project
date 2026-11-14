using System;
using Capr.Libraries.Core.Entitiy;
namespace Capr.Libraries.Core;

public class User : Entitiy
{
    public required string Name {get; set;}
    public string? MiddleName{get; set;};
    public required string Surname {get; set;}
    public required string Email {get; set;}
    public required string Number {get; set;}
    public string? PhoneNumber {get; set;}
}

public class Student : User
{
    
}


