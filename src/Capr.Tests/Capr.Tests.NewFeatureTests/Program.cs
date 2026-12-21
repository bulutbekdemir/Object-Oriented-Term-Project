
#define LOCAL

using System.Net.Http.Headers;
using System.Net.Http.Json;
using Capr.Runtimes.EmailSender;

// Reuse a single HttpClient instance across your application
using var client = new HttpClient();

#if LOCAL
Console.WriteLine("Hi\nPlease configure .env file\nDetails (will be) in docs/env.md");

EnvReader.Load(".env");
#endif

var accountId = Environment.GetEnvironmentVariable("CLOUDFLARE_ACCOUNT_ID");
var apiToken = Environment.GetEnvironmentVariable("CLOUDFLARE_API_TOKEN");

var url = $"https://api.cloudflare.com/client/v4/accounts/{accountId}/email/sending/send";

client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", apiToken);

var payload = new
{
    to = "yonca.sanem.meric@gmail.com",
    from = "welcome@bulutbekdemir.com",
    subject = "Welcome to our service!",
    html = "<h1>Welcome!</h1><p>Thanks for signing up.</p>",
    text = "Welcome! Thanks for signing up."
};

HttpResponseMessage response = await client.PostAsJsonAsync(url, payload);
string responseBody = await response.Content.ReadAsStringAsync();

if (response.IsSuccessStatusCode)
{
    Console.WriteLine("Email sent successfully!");
    Console.WriteLine(responseBody);
}
else
{
    Console.WriteLine($"Error ({response.StatusCode}): {responseBody}");
}

