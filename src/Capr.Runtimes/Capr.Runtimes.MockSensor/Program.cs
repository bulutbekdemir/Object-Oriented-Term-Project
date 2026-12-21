/// <summary> 
/// This is for local or container work\
/// if this macro not defined, code looks for 
/// env variables;
/// if defined code looks for .env file
/// </summary>
#define LOCAL

using Sensor = Capr.Libraries.Core.Sensor;
using Telemetry = Capr.Libraries.Telemetry;
using Capr.Runtimes.MockSensor;

#if LOCAL
if (File.Exists(".env"))
{
    EnvReader.Load(".env");
}
#endif

string? _debug = Environment.GetEnvironmentVariable("DEBUG");
bool dbg = _debug=="TRUE" ? true : false; 

string? _sensorType = Environment.GetEnvironmentVariable("SENSOR");

string? _wait = Environment.GetEnvironmentVariable("WAIT");
int waitSeconds = _wait == null ? 15000 : Convert.ToInt32(_wait)*1000;

string? _classroomId = Environment.GetEnvironmentVariable("CLASSROOM_ID");
Guid ClassroomId = _classroomId == null ?  Guid.CreateVersion7() :  
                                                Guid.Parse(_classroomId);

string? _sensorId = Environment.GetEnvironmentVariable("SENSOR_ID");
Guid SensorId = _sensorId == null ?  Guid.CreateVersion7() :  
                                                Guid.Parse(_sensorId);

string? _mqtt = Environment.GetEnvironmentVariable("MQTT");
string MQTT = _mqtt == null ?  "127.0.0.1":  _mqtt;

if(dbg)
    Console.WriteLine($"Sensor: {_sensorType}");

Sensor.Sensor sensor = _sensorType switch
{
    "SHT4x" => new Sensor.TH_Sensor(ClassroomId){Id = SensorId}, 
    "SCD4x" => new Sensor.CO2_Sensor(ClassroomId){Id = SensorId}, 
    "SEN65" => new Sensor.PM_Sensor(ClassroomId){Id = SensorId}, 
    _ => throw new ArgumentOutOfRangeException(nameof(_sensorType), _sensorType, "Unexpected or null sensor type.")
};

Telemetry.ICreateTelemetryId _telemetryIdCreator = new Telemetry.TelemetryId();
Telemetry.ICreateTelemetry _telemetryCreator = new Telemetry.CreateTelemetry();

using var publisher = new MqttPublisher(); // AI assited code idont get it whats happening  in this line only. I know the consequences.
bool mqttTls = Environment.GetEnvironmentVariable("MQTT_TLS") == "true";
int mqttPort = int.Parse(Environment.GetEnvironmentVariable("MQTT_PORT") ?? (mqttTls ? "8883" : "1883"));
await publisher.ConnectAsync(MQTT, mqttPort, SensorId.ToString(),
    Environment.GetEnvironmentVariable("MQTT_USERNAME"),
    Environment.GetEnvironmentVariable("MQTT_PASSWORD"), mqttTls);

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

            await publisher.PublishAsync(telData.Topic, telData.ToJson());

            Thread.Sleep(waitSeconds);
        }
    case "SCD4x" when sensor is Sensor.CO2_Sensor co2Sensor:
        for (;;)
        {
            // Sensirion SCD4x measurement ranges: CO2 (400–5000 ppm), T (-10..60 °C), RH (0..100 %)
            decimal temp = Random.Shared.Next(-1000, 6001) / 100m;
            decimal hum = Random.Shared.Next(0, 1001) / 10m;
            int co2 = Random.Shared.Next(400, 5001);

            co2Sensor.NewTemperature(temp);
            co2Sensor.NewHumidity(hum);
            co2Sensor.NewCO2(co2);

            Console.WriteLine($"CO2: {co2Sensor.GetCO2()}, Temp: {co2Sensor.GetTemperature()}, Hum: {co2Sensor.GetHumidity()}, Time: {co2Sensor.GetLastReading()}");

            var telData = new Telemetry.CO2_Sensor(
                _telemetryIdCreator,
                _telemetryCreator,
                co2Sensor)
            {
                DeviceId = co2Sensor.Id,
                ClassroomId = co2Sensor.ClassroomId
            };

            Console.WriteLine($"Topic: {telData.Topic} Payload: {telData.ToJson()}");

            await publisher.PublishAsync(telData.Topic, telData.ToJson());

            Thread.Sleep(waitSeconds);
        }

    case "SEN65" when sensor is Sensor.PM_Sensor pmSensor:
        for (;;)
        {
            // Sensirion SEN65 measurement ranges: PM (0..1000 µg/m³), VOC/NOx index (1..500), T (-10..50 °C), RH (0..90 %)
            decimal temp = Random.Shared.Next(-1000, 5001) / 100m;
            decimal hum = Random.Shared.Next(0, 901) / 10m;
            decimal pm1 = Random.Shared.Next(0, 10001) / 10m;
            decimal pm2_5 = Random.Shared.Next((int)(pm1 * 10), 10001) / 10m;
            decimal pm4 = Random.Shared.Next((int)(pm2_5 * 10), 10001) / 10m;
            decimal pm10 = Random.Shared.Next((int)(pm4 * 10), 10001) / 10m;
            decimal voc = Random.Shared.Next(1, 501);
            decimal nox = Random.Shared.Next(1, 501);

            pmSensor.NewTemperature(temp);
            pmSensor.NewHumidity(hum);
            pmSensor.NewPM1(pm1);
            pmSensor.NewPM2_5(pm2_5);
            pmSensor.NewPM4(pm4);
            pmSensor.NewPM10(pm10);
            pmSensor.NewVOC(voc);
            pmSensor.NewNOx(nox);

            Console.WriteLine($"PM1: {pmSensor.GetPM1()}, PM2.5: {pmSensor.GetPM2_5()}, PM4: {pmSensor.GetPM4()}, PM10: {pmSensor.GetPM10()}, VOC: {pmSensor.GetVOC()}, NOx: {pmSensor.GetNOx()}, Temp: {pmSensor.GetTemperature()}, Hum: {pmSensor.GetHumidity()}, Time: {pmSensor.GetLastReading()}");

            var telData = new Telemetry.PM_Sensor(
                _telemetryIdCreator,
                _telemetryCreator,
                pmSensor)
            {
                DeviceId = pmSensor.Id,
                ClassroomId = pmSensor.ClassroomId
            };

            Console.WriteLine($"Topic: {telData.Topic} Payload: {telData.ToJson()}");

            await publisher.PublishAsync(telData.Topic, telData.ToJson());

            Thread.Sleep(waitSeconds);
        }
}

