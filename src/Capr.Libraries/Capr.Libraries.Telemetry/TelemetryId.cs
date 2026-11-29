using System;
using System.Security.Cryptography;

namespace Capr.Libraries.Telemetry;

public interface ICreateTelemetryId
{
    string NewMsgId(); 
}

public class TelemetryId : ICreateTelemetryId
{
    private const string Base36 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

    public string NewMsgId()
    {
        // Current minute wrapped into a 32-day cycle (46,656 minutes = 3 Base36 chars)
        long minutes = (DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 60) % 46656;        
        
        Span<char> id = stackalloc char[5];
        id[0] = Base36[(int)(minutes / 1296)];
        id[1] = Base36[(int)((minutes / 36) % 36)];
        id[2] = Base36[(int)(minutes % 36)];
        
        // Add 2 random chars (1,296 combinations per minute) for retries/bursts
        string rand = RandomNumberGenerator.GetString(Base36, 2);
        id[3] = rand[0];
        id[4] = rand[1];

        return new string(id); // Always 5 chars, e.g., "8K2P9"
    }
}
