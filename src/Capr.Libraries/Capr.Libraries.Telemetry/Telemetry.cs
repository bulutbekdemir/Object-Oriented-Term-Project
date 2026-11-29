using System.Text.Json;
using System.Text.Json.Serialization;
using Capr.Libraries.Core.Sensor;

namespace Capr.Libraries.Telemetry;

public interface ICreateTelemetry
{
    string CreateTopic(Guid ClassroomId, 
                        Guid DeviceId);
}

public class CreateTelemetry : ICreateTelemetry
{
    public string CreateTopic(Guid ClassroomId, 
                                Guid DeviceId)
    {
        string _str = "capr/v1/classrooms/"+ ClassroomId.ToString()+ 
                        "/devices/"+DeviceId.ToString() +"/telemetry";
        return _str;
    }   
}

public abstract class TelemetryData
{
    [JsonPropertyName("At")]
    public DateTime Date { get; init; } 
    
    /// <summary>As Classroom Id</summary>
    [JsonPropertyName("Cid")]
    public required Guid ClassroomId { get; init; }

    /// <summary>As Device Id</summary>
    [JsonPropertyName("Did")]
    public required Guid DeviceId { get; init; }

    public string ToJson(bool indented = false)
    {
        var options = new JsonSerializerOptions { WriteIndented = indented };
        return JsonSerializer.Serialize(this, GetType(), options);
    }
}