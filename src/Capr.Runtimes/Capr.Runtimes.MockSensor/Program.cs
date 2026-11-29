using Sensor = Capr.Libraries.Core.Sensor;
using Telemetry = Capr.Libraries.Telemetry;
using Capr.Runtimes.MockSensor;

Console.WriteLine("Hi\nPlease configure .env file\nDetails (will be) in docs/env.md");

EnvReader.Load(".env");

string? _debug = Environment.GetEnvironmentVariable("DEBUG");
bool dbg = _debug=="TRUE" ? true : false; 

string? _sensorType = Environment.GetEnvironmentVariable("SENSOR");

if(dbg)
{
    Console.WriteLine($"Sensor: {_sensorType}");
}

Guid ClassroomId = Guid.CreateVersion7(); 

Sensor.Sensor sensor = _sensorType switch
{
    "SHT4x" => new Sensor.TH_Sensor(){ClassroomId = ClassroomId}, 
    "SCD4x" => new Sensor.CO2_Sensor(){ClassroomId = ClassroomId}, 
    "SEN65" => new Sensor.PM_Sensor(){ClassroomId = ClassroomId}, 
    _ => throw new ArgumentOutOfRangeException(nameof(_sensorType), _sensorType, "Unexpected or null sensor type.")
};

Telemetry.ICreateTelemetryId _telemetryIdCreator = new Telemetry.TelemetryId();
Telemetry.ICreateTelemetry _telemetryCreator = new Telemetry.CreateTelemetry();

switch (_sensorType)
{
    case "SHT4x" when sensor is Sensor.TH_Sensor thSensor:
        for (;;)
        {
            decimal temp = Random.Shared.Next(-4000, 12501) / 100m;
            decimal hum = Random.Shared.Next(0, 1010) / 10m;
            
            thSensor.NewTemperature(temp);
            thSensor.NewHumidity(hum);

            Console.WriteLine($"Temp: {thSensor.GetTemperature()}, Hum: {thSensor.GetHumidity()}, Time: {thSensor.GetLastReading()}");

            var telData = new Telemetry.TH_Sensor(
                _telemetryIdCreator,
                _telemetryCreator,
                thSensor)
            {
                DeviceId = thSensor.Id,
                ClassroomId = thSensor.ClassroomId
            };
            
            Console.WriteLine($"Topic: {telData.Topic} Payload: {telData.ToJson()}");

            Thread.Sleep(15000);
        }
        break;
}

