using System.Text.Json.Serialization;
using Capr.Libraries.Core.Sensor;

namespace Capr.Libraries.Telemetry;

public class PM_Sensor : TH_Sensor
{
    [JsonPropertyName("PM1")]
    public decimal PM1 { get; init; }

    [JsonPropertyName("PM2_5")]
    public decimal PM2_5 { get; init; }

    [JsonPropertyName("PM4")]
    public decimal PM4 { get; init; }

    [JsonPropertyName("PM10")]
    public decimal PM10 { get; init; }

    [JsonPropertyName("VOC")]
    public decimal VOC { get; init; }

    [JsonPropertyName("NOx")]
    public decimal NOx { get; init; }

    public PM_Sensor(ICreateTelemetryId TelemetryIdCreator,
                    ICreateTelemetry TelemetryCreator, 
                    IPM_SensorData SensorData) 
                    : base(TelemetryIdCreator,TelemetryCreator, SensorData)
    {
        this.PM1 = SensorData.GetPM1();
        this.PM2_5 = SensorData.GetPM2_5();
        this.PM4 = SensorData.GetPM4();
        this.PM10 = SensorData.GetPM10();
        this.VOC = SensorData.GetVOC();
        this.NOx = SensorData.GetNOx();
    }
}