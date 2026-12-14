using System.Text.Json.Serialization;

namespace Capr.Libraries.Telemetry;

[JsonSerializable(typeof(TH_Sensor))]
[JsonSerializable(typeof(CO2_Sensor))]
[JsonSerializable(typeof(PM_Sensor))]
internal partial class TelemetryJson: JsonSerializerContext
{
}