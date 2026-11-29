/// <summary>
/// Based on Sensirion SCD4x
/// </summary>

namespace Capr.Libraries.Core.Sensor;

public interface ICO2_SensorData : ITH_SensorData
{
    int GetCO2();
}

public interface ICO2_SensorReading : ITH_SensorReading
{
    void NewCO2(int co2);
}

public class CO2_Sensor : TH_Sensor, ICO2_SensorData, ICO2_SensorReading
{
    public CO2_Sensor(Guid ClassroomId) : base(ClassroomId)
    {}

    public int GetCO2()
    {
        return (int)base.GetReading(SensorType.CarbonDioxide);
    }

    public void NewCO2(int co2)
    {
        base.NewReading(SensorType.CarbonDioxide, co2);
    }
}
