using System;
using System.Collections.Generic;

namespace Capr.Libraries.Core.Sensor;

public abstract class SensorReading : Sensor
{
    public SensorReading(Guid ClassroomId) : base(ClassroomId)
    {}

    private DateTime _lastReading {get; set;}

    private readonly Dictionary<SensorType, decimal> _reading = new();

    public IReadOnlyDictionary<SensorType, decimal> Reading => _reading;

    protected decimal GetReading(SensorType type)
    {
        return _reading.TryGetValue(type, out decimal value) ? value : 0m;
    }

    protected void NewReading(SensorType type, decimal value)
    {
        _reading[type] = value;
        this._lastReading = DateTime.UtcNow;
    }

    public DateTime GetLastReading()
    {
        return this._lastReading;
    }
}