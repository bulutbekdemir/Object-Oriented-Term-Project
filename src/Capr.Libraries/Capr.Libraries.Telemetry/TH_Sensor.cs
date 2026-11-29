using System.Text.Json.Serialization;
using Capr.Libraries.Core.Sensor;

namespace Capr.Libraries.Telemetry;

public class TH_Sensor : TelemetryData
{
    private readonly ICreateTelemetry _telemetryCreator;

    [JsonIgnore]
    public string Topic
    {
        get
        {
            return _telemetryCreator.CreateTopic(base.ClassroomId, base.DeviceId);
        }
    }

    [JsonPropertyName("T")]
    public decimal Temperature { get; init; }

    [JsonPropertyName("H")]
    public decimal Humidity { get; init; }

    public TH_Sensor(ICreateTelemetryId TelemetryIdCreator,
                    ICreateTelemetry TelemetryCreator, 
                    ITH_SensorData SensorData) : base(TelemetryIdCreator)
    {
        _telemetryCreator = TelemetryCreator;
        base.Date = SensorData.GetLastReading();
        this.Temperature = SensorData.GetTemperature();
        this.Humidity = SensorData.GetHumidity(); 
    }
}
