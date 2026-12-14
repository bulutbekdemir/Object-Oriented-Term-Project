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
    /// <summary>As Message Id</summary>
    [JsonPropertyName("Mid")]
    public string MessageId { get; }

    /// <summary> Sensor last red at </summary>
    [JsonPropertyName("At")]
    public DateTime Date { get; init; } 

    [JsonIgnore]
    public Guid ClassroomId { get; init; }

    [JsonIgnore]
    public Guid DeviceId { get; init; }

    public string ToJson(bool indented = false)
    {
        var context = indented
            ? new TelemetryJson(new JsonSerializerOptions { WriteIndented = true })
            : TelemetryJson.Default;

        return JsonSerializer.Serialize(this, GetType(), context);
    }

    public TelemetryData(ICreateTelemetryId TelemetryIdCreator)
    {
        this.MessageId = TelemetryIdCreator.NewMsgId();
    }
}