using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

namespace Capr.Runtimes.TelemetryWorker;

internal static class NotificationDispatch
{
    public static async Task<int> RunAsync(HttpClient pocketBase, Func<CancellationToken, Task<bool>> signIn)
    {
        string? account = Environment.GetEnvironmentVariable("CLOUDFLARE_ACCOUNT_ID");
        string? apiToken = Environment.GetEnvironmentVariable("CLOUDFLARE_API_TOKEN");
        string? from = Environment.GetEnvironmentVariable("CLOUDFLARE_EMAIL_FROM");
        string? smsEmail = Environment.GetEnvironmentVariable("CAPR_SMS_SENDER_EMAIL");
        string? smsPassword = Environment.GetEnvironmentVariable("CAPR_SMS_SENDER_PASSWORD");
        bool emailEnabled = !string.IsNullOrWhiteSpace(account) && !string.IsNullOrWhiteSpace(apiToken) &&
            !string.IsNullOrWhiteSpace(from);
        bool smsEnabled = !string.IsNullOrWhiteSpace(smsEmail) && !string.IsNullOrWhiteSpace(smsPassword);
        if (!emailEnabled && !smsEnabled)
        {
            Console.Error.WriteLine("Configure the Cloudflare email sender or the CAPR SMS sender.");
            return 1;
        }

        using var stop = new CancellationTokenSource();
        Console.CancelKeyPress += (_, args) => { args.Cancel = true; stop.Cancel(); };
        using var outgoing = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
        try
        {
            while (!stop.IsCancellationRequested)
            {
                try
                {
                    if (await signIn(stop.Token))
                    {
                        if (emailEnabled) await Dispatch("email", stop.Token);
                        if (smsEnabled) await Dispatch("sms", stop.Token);
                    }
                }
                catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException)
                {
                    Console.Error.WriteLine("Notification processing interrupted; queued work remains in PocketBase.");
                }
                await Task.Delay(TimeSpan.FromSeconds(5), stop.Token);
            }
        }
        catch (OperationCanceledException) when (stop.IsCancellationRequested)
        {
        }
        return 0;

        async Task Dispatch(string channel, CancellationToken cancellationToken)
        {
            using var claim = await pocketBase.PostAsJsonAsync("/api/capr/worker/notifications/claim",
                new { channel }, cancellationToken);
            claim.EnsureSuccessStatusCode();
            using var result = JsonDocument.Parse(await claim.Content.ReadAsStringAsync(cancellationToken));
            JsonElement job = result.RootElement.GetProperty("job");
            if (job.ValueKind == JsonValueKind.Null)
            {
                return;
            }

            string id = job.GetProperty("id").GetString()!;
            string destination = job.GetProperty("destination").GetString()!;
            string message = job.GetProperty("message").GetString()!;
            string? number = job.TryGetProperty("number", out JsonElement configuredNumber)
                ? configuredNumber.GetString()
                : null;
            string state;
            try
            {
                using HttpResponseMessage delivery = channel == "email"
                    ? await SendEmail(destination, message, cancellationToken)
                    : await SendSms(id, destination, message, number, cancellationToken);
                state = delivery.IsSuccessStatusCode ? "sent"
                    : (int)delivery.StatusCode >= 500 ? "unknown" : "failed";
            }
            catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException)
            {
                // The provider may have accepted the request before the connection failed.
                state = "unknown";
            }

            using var finish = await pocketBase.PostAsJsonAsync($"/api/capr/worker/notifications/{id}/finish",
                new { state }, cancellationToken);
            finish.EnsureSuccessStatusCode();
            Console.WriteLine($"{channel} notification {id}: {state}.");
        }

        async Task<HttpResponseMessage> SendEmail(string destination, string message, CancellationToken cancellationToken)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post,
                $"https://api.cloudflare.com/client/v4/accounts/{Uri.EscapeDataString(account!)}/email/sending/send");
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiToken);
            request.Content = JsonContent.Create(new { from, to = destination, subject = "CAPR classroom alert", text = message });
            return await outgoing.SendAsync(request, cancellationToken);
        }

        async Task<HttpResponseMessage> SendSms(string id, string gateway, string message, string? number,
            CancellationToken cancellationToken)
        {
            using var login = await outgoing.PostAsJsonAsync(
                new Uri(pocketBase.BaseAddress!, "/api/collections/sms_senders/auth-with-password"),
                new { identity = smsEmail, password = smsPassword }, cancellationToken);
            if (!login.IsSuccessStatusCode)
            {
                return new HttpResponseMessage(login.StatusCode);
            }
            using var auth = JsonDocument.Parse(await login.Content.ReadAsStringAsync(cancellationToken));
            using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(pocketBase.BaseAddress!, "/send"));
            request.Headers.TryAddWithoutValidation("Authorization", auth.RootElement.GetProperty("token").GetString());
            request.Content = JsonContent.Create(new { gateway, key = $"alert:{id}", message, to = number });
            return await outgoing.SendAsync(request, cancellationToken);
        }
    }
}
