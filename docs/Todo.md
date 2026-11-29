# To-Do List with backlog for Project

## Codex - 01a200d6-e42a-7ce0-a2c5-fcfb62f4f5ff
Codex findings: 
2. Circular-reference risk. The current graph is acyclic. Adding a Sensor collection to Classroom would create School → Sensor → School with the current references. Adding a typed User property to AlarmRule would create Sensor → User → Sensor. The existing ClassroomId and CreatedByUserId fields keep those links one-way.
3. Most valuable next implementation task. Connect SensorReading to AlarmEvent with one domain operation in Core.Sensor. Given a sensor, a reading, and a rule, check that the reading belongs to the sensor and that the rule matches its classroom and sensor type. Then use AlarmRule.IsTriggered to decide whether to emit an event. This gives simulated readings a working path to alarms.

## GPT - 6b0c0e7a-7438-83eb-b2cb-781195b2af80
Current implementation status
- [ ] Solution structure reviewed
- [ ] Core domain model finalized
- [ ] Telemetry event contract defined
- [ ] C# MQTT sensor simulator created
- [ ] AWS IoT Core Thing and device policy configured
- [ ] IoT Rule configured
- [ ] Telemetry Lambda created
- [ ] DynamoDB schema implemented
- [ ] API Lambda created
- [ ] Cognito roles configured
- [ ] Tauri client connected
- [ ] Tests added
- [ ] AWS deployment configured