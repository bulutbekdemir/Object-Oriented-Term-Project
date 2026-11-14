namespace Capr.Libraries.Core;

/// <summary>
/// Seperate Entity class so I no longer 
/// have to repeat same pattern everywhere.
/// </summary>
public abstract class Entitiy 
{
    public Guid Id {get; private set;} = Guid.CreateVersion7(); 
    public DateTime CreatedAt {get; private set;} = DateTime.UtcNow; 
}