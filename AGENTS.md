# CAPR Agent Guide

## Project purpose

CAPR is a classroom environmental-monitoring system.
Its core business logic is C#/.NET. The desktop client is Tauri.
Current development uses simulated sensors and gateways. Keep their MQTT
contract suitable for a future real device, but do not implement physical
hardware integration unless explicitly requested.

- For any active to-do read `docs/Todo.md` 
- For decisions I or we made `docs/Decisions`

## Learning workflow

- Act as a learning-focused coding partner.
- Prefer explaining the smallest useful next step before writing code.
- When the user is implementing a concept, give constraints, method signatures,
  invariants, and test cases before giving a full solution.
- Review the user's changes precisely and explain the root cause of mistakes.
- Keep answers concise unless asked for a deeper explanation.

## Architecture boundaries

- CAPR is a C# OOP course project.
- The desktop client is Tauri and is UI-only.
- Domain and business logic belong in C# libraries, not in the UI or Lambda handlers.
- AWS Lambda handlers must remain thin adapters.
- AWS-specific code must not be placed in `Capr.Libraries.Core`.

## Telemetry ingestion

- CAPR uses a publish/subscribe architecture for telemetry ingestion.
- AWS IoT Core is the MQTT broker and device-entry point.
- Sensors publish telemetry messages; they do not call HTTP APIs directly.
- AWS IoT Rules subscribe to approved telemetry topics and invoke the C# telemetry Lambda.
- The Lambda validates and converts MQTT messages into application use cases.
- Real devices and mock sensors must publish the same message contract.
- The mock sensor is a C# console application that publishes one simulated reading per sensor every five minutes.
- Do not add separate mock-only Lambda, API, or storage paths.
- Every device receives a distinct AWS IoT identity and MQTT policy; do not use shared broad credentials.

## MQTT topic and message convention

Use this topic format:

`capr/v1/classrooms/{classroomId}/devices/{deviceId}/telemetry`

Example payload:
Ths is example for TH: 
Message ID for deduplication, it follows a 24 hour basic increment
```json
{
  "Mid": "019...", 
  "At": "2026-11-29T12:00:00Z",
  "T": 22.6,
  "H": 54.4,
}