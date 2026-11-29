/// <summary>
/// Based on Sensirion SEN65
/// </summary>

namespace Capr.Libraries.Core.Sensor;

public interface IPM_SensorData : ITH_SensorData
{
    decimal GetPM1();
    decimal GetPM2_5();
    decimal GetPM4();
    decimal GetPM10();
    decimal GetVOC();
    decimal GetNOx();
}

public interface IPM_SensorReading : ITH_SensorReading
{
    void NewPM1(decimal pm1);
    void NewPM2_5(decimal pm2_5);
    void NewPM4(decimal pm4);
    void NewPM10(decimal pm10);
    void NewVOC(decimal voc);
    void NewNOx(decimal nox);
}

public class PM_Sensor: TH_Sensor, IPM_SensorData, IPM_SensorReading
{
    public PM_Sensor(Guid ClassroomId) : base(ClassroomId)
    {}

    public decimal GetPM1()
    {
        return base.GetReading(SensorType.PM1);
    }

    public decimal GetPM2_5()
    {
        return base.GetReading(SensorType.PM2_5);
    }

    public decimal GetPM4()
    {
        return base.GetReading(SensorType.PM4);
    }

    public decimal GetPM10()
    {
        return base.GetReading(SensorType.PM10);
    }

    public decimal GetVOC()
    {
        return base.GetReading(SensorType.VOC);
    }

    public decimal GetNOx()
    {
        return base.GetReading(SensorType.NOx);
    }

    public void NewPM1(decimal pm1)
    {
        base.NewReading(SensorType.PM1, pm1);
    }

    public void NewPM2_5(decimal pm2_5)
    {
        base.NewReading(SensorType.PM2_5, pm2_5);
    }

    public void NewPM4(decimal pm4)
    {
        base.NewReading(SensorType.PM4, pm4);
    }

    public void NewPM10(decimal pm10)
    {
        base.NewReading(SensorType.PM10, pm10);
    }

    public void NewVOC(decimal voc)
    {
        base.NewReading(SensorType.VOC, voc);
    }

    public void NewNOx(decimal nox)
    {
        base.NewReading(SensorType.NOx, nox);
    }
}
