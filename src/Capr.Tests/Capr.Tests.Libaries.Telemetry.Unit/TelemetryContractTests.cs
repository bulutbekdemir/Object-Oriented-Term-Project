using Capr.Libraries.Telemetry;
using Xunit;

namespace Capr.Tests.Libaries.Telemetry.Unit;

public sealed class TelemetryContractTests
{
    private static readonly Guid ClassroomId = Guid.Parse("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
    private static readonly Guid DeviceId = Guid.Parse("11111111-2222-3333-4444-555555555555");
    [Fact]
    public void CreateTopic_UsesClassroomAndDeviceIdsInDocumentedOrder()
    {
        string topic = new CreateTelemetry().CreateTopic(ClassroomId, DeviceId);

        Assert.Equal(
            "capr/v1/classrooms/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/devices/11111111-2222-3333-4444-555555555555/telemetry",
            topic);
    }

    [Fact]
    public void NewMessageId_UsesFiveUppercaseBase36Characters()
    {
        ICreateTelemetryId generator = new TelemetryId();

        Assert.Matches(@"\A[0-9A-Z]{5}\z", generator.NewMsgId());
    }
}
