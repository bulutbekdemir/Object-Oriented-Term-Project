using Capr.Libraries.Core.Sensor;
using Capr.Libraries.Telemetry;
using Capr.Runtimes.MockSensor;

Console.WriteLine("Hi\nPlease configure .env file\nDetails (will be) in docs/env.md");

EnvReader.Load(".env");

string apiKey = Environment.GetEnvironmentVariable("API_KEY");
string databaseUrl = Environment.GetEnvironmentVariable("DATABASE_URL");
string debug = Environment.GetEnvironmentVariable("DEBUG");

// Output the values
Console.WriteLine($"API Key: {apiKey}");
Console.WriteLine($"Database URL: {databaseUrl}");
Console.WriteLine($"Debug Mode: {debug}");
