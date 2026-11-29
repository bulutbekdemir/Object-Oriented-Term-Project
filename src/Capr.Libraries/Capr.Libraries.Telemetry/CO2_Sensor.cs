using System.Text.Json.Serialization;
using Capr.Libraries.Core.Sensor;

namespace Capr.Libraries.Telemetry;

public class CO2_Sensor : TH_Sensor
{
    [JsonPropertyName("CO2")]
    public int CO2 { get; init; }

    public CO2_Sensor(ICreateTelemetryId TelemetryIdCreator,
                      ICreateTelemetry TelemetryCreator, 
                      ICO2_SensorData SensorData) 
                      : base(TelemetryIdCreator, TelemetryCreator, SensorData)
    {
        this.CO2 = SensorData.GetCO2();
    }
}