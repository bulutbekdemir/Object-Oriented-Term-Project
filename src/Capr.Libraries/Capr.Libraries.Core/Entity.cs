namespace Capr.Libraries.Core;

/// <summary>
/// Seperate Entity class so I no longer 
/// have to repeat same pattern everywhere.
/// </summary>
public abstract class Entity 
{
    public Guid Id {get; init; } = Guid.CreateVersion7(); 
    public DateTime CreatedAt {get; init;} = DateTime.UtcNow; 
}
