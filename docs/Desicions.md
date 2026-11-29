# 


## Current architecture decision

CAPR uses serverless AWS infrastructure and MQTT publish/subscribe ingestion.

```mermaid
flowchart TD
    A[Sensor or C# mock publisher] -->|MQTT/TLS| B[AWS IoT Core]
    B -->|IoT Rule subscription| C[Telemetry Lambda]
    C --> D[(DynamoDB)]
    E[API Lambda] --> D
    F[API Gateway HTTP API] --> E
    G[Tauri desktop client] --> F
```
