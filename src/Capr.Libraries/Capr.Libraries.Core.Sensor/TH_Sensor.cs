/// <summary>
/// Based on Sensirion SHT4x
/// </summary>

namespace Capr.Libraries.Core.Sensor;

public interface ITH_SensorData
{
    DateTime GetLastReading();
    decimal GetTemperature();
    decimal GetHumidity(); 
}

public interface ITH_SensorReading
{
    void NewTemperature(decimal t);
    void NewHumidity(decimal h);
}

public class TH_Sensor : SensorReading, ITH_SensorData, ITH_SensorReading
{
    public TH_Sensor(Guid ClassroomId) : base(ClassroomId)
    {}

    public decimal GetTemperature() 
    {
        return base.GetReading(SensorType.Temperature);
    }

    public decimal GetHumidity() 
    {
        return base.GetReading(SensorType.Humidity);
    }

    public void NewTemperature(decimal t)
    {
        base.NewReading(SensorType.Temperature, t);
    }

    public void NewHumidity(decimal h)
    {
        base.NewReading(SensorType.Humidity, h);
    }
}
