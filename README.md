# CAPR - Controlled Ambiance Pristine Rooms 
CAPR monitors classroom air quality. Simulated sensors publish to Mosquitto, a .NET 10 worker processes telemetry and alarms, and PocketBase stores accounts and readings. The classroom dashboard runs in a browser.

See the [v1 plan](docs/plan.md) and [Droplet setup](Scripts/readme.md).

> [!WARNING]
> This project uses mock based simulated sensors and sensor gateways.
> Real hardware will be cause differences on the application.

- Project minimum requirements are which firstly indicated in
`Project Suggestion` document:
    1. Measured parameters are Temperature, Humidity, $CO_2$, $PM_{1,2.5,10}$   
    2. Live alarm mechanism 
    3. Minimum 3 Different User Roles: Student, Teacher, Engineer.  
 - Project scope additions are:
    1. A Time Series Database hosted on network server.
    2. Different Classrooms.

## User Roles
1. Student
    1. Sees the current classroom's rolling 10-minute average during an enrolled class.
2. Teacher
    1. Sees the latest reading and averages for assigned classrooms.
    2. Sets personal temperature and CO₂ alarm thresholds.
    3. Can create student accounts and manage enrollments in their own classes.
3. Engineer
    1. Registers devices and assigns them to classrooms.
    2. Creates classrooms, teachers, classes, and weekly slots, and manages student enrollments.
    3. Sees room readings and can create personal alarms.

## Class diagram

This UML diagram shows the main C# classes in `src/Capr.Libraries`: users and classrooms, sensors and alarms, and the telemetry payloads built from sensor data. PocketBase collections and deployment services are outside this class model.

```mermaid
classDiagram
    class Entity {
        <<abstract>>
        +Guid Id
        +DateTime CreatedAt
    }
    class EntityRecord["EntityRecord (record)"] {
        <<abstract>>
        +Guid Id
    }
    class User {
        <<abstract>>
        +string Name
        +string Email
        +CreateAlarmRule(Classroom classroom, SensorType sensorType, ComparisonCondition condition, decimal threshold) AlarmRule
    }
    class EducationUser {
        <<abstract>>
        +string SchoolId
    }
    class Classroom {
        +string Name
        +string Faculty
    }
    class Course {
        +DayOfWeek Day
        +TimeOnly StartTime
        +TimeOnly EndTime
    }
    class Sensor {
        +Guid ClassroomId
    }
    class SensorReading {
        <<abstract>>
        +GetLastReading() DateTime
    }
    class AlarmRule {
        +Guid CreatedByUserId
        +Guid ClassroomId
        +SensorType SensorType
        +ComparisonCondition Condition
        +decimal Threshold
        +IsTriggered(decimal currentValue) bool
    }
    class AlarmEvent["AlarmEvent (record)"] {
        +Guid AlarmRuleId
        +Guid SensorId
        +decimal ObservedValue
        +DateTime TriggeredAt
    }
    class TelemetryData {
        <<abstract>>
        +string MessageId
        +DateTime Date
        +ToJson(bool indented) string
    }
    class TelemetryTH["Telemetry.TH_Sensor"]
    class TelemetryCO2["Telemetry.CO2_Sensor"]
    class TelemetryPM["Telemetry.PM_Sensor"]
    class ITH_SensorData {
        <<interface>>
    }
    class ICO2_SensorData {
        <<interface>>
    }
    class IPM_SensorData {
        <<interface>>
    }

    Entity <|-- User
    User <|-- EducationUser
    User <|-- Engineer
    EducationUser <|-- Student
    EducationUser <|-- Teacher
    Entity <|-- Classroom
    Entity <|-- Course
    EducationUser --> "0..*" Course : Courses
    Teacher --> "1" Classroom : Room
    Course --> "0..*" Classroom : Classrooms

    Entity <|-- Sensor
    Sensor <|-- SensorReading
    SensorReading <|-- TH_Sensor
    TH_Sensor <|-- CO2_Sensor
    TH_Sensor <|-- PM_Sensor
    Sensor ..> Classroom : ClassroomId

    Entity <|-- AlarmRule
    EntityRecord <|-- AlarmEvent
    User ..> AlarmRule : creates
    AlarmRule ..> Classroom : ClassroomId
    AlarmEvent ..> AlarmRule : AlarmRuleId
    AlarmEvent ..> Sensor : SensorId

    ITH_SensorData <|-- ICO2_SensorData
    ITH_SensorData <|-- IPM_SensorData
    ITH_SensorData <|.. TH_Sensor
    ICO2_SensorData <|.. CO2_Sensor
    IPM_SensorData <|.. PM_Sensor
    TelemetryData <|-- TelemetryTH
    TelemetryTH <|-- TelemetryCO2
    TelemetryTH <|-- TelemetryPM
    TelemetryTH ..> ITH_SensorData : reads
    TelemetryCO2 ..> ICO2_SensorData : reads
    TelemetryPM ..> IPM_SensorData : reads
```

## Build

From the repository root, with the .NET 10 SDK:

```bash
dotnet build src/Capr.slnx -c Release
dotnet test src/Capr.slnx -c Release --no-build
```

This builds the C# libraries, telemetry worker, and mock sensor. PocketBase and Mosquitto use prebuilt binaries, and `pb_public/` is plain HTML, CSS, and JavaScript. The optional [Luckfox SMS gateway](sms-gw/README.md#build-and-run-the-gateway) is built separately for ARMv7.

## Run and use

1. **Locally:** Start Mosquitto and use the [local PocketBase command](Scripts/readme.md#local-development). Open `http://127.0.0.1:8090`. For a new database, follow the installer link, then create an engineer in `users` and a login in `telemetry_workers` in the PocketBase admin dashboard (`/_/`).
2. **Set up classes:** In **Setup → Rooms and devices**, add a classroom and register a named device. Open **Sensor settings** for its IDs and broker topic. Use **Teachers and classes** to invite a teacher, then share their one-time password setup link privately. In **Schedule**, choose days and a start/end time for each class block and save them together. Engineers can use **Students → Assign classes** to select an existing student and add one or more classes, even if the student hasn't opened their setup link.
3. **Feed readings:** From `src/Capr.Runtimes/Capr.Runtimes.TelemetryWorker`, run `dotnet run -c Release -- --mqtt` with `PB_ACCOUNT_EMAIL`, `PB_PASSWORD`, and the broker settings. From `src/Capr.Runtimes/Capr.Runtimes.MockSensor`, run `dotnet run -c Release` with `SENSOR=SCD4x`, `CLASSROOM_ID`, and `SENSOR_ID` set to the registered GUIDs. Both processes default to `127.0.0.1:1883` for local MQTT.
4. **Try an alarm:** As the teacher, choose a room, CO₂ or temperature, a threshold, and a delivery method. SMS becomes available once an engineer assigns your gateway and international-format phone number under **Setup → SMS delivery**. The next reading at or above the threshold creates one alert; it re-arms only below the threshold minus 75 ppm or 3 °C. Delivery requires the notification credentials in the Droplet guide.

**On the Droplet:** Run `python3 Scripts/droplet.py create`, finish the PocketBase account setup, then run `python3 Scripts/droplet.py deploy-worker`. The app is at `https://sincap.dev` and administration is at `https://dev.sincap.dev/_/`. See [Droplet setup](Scripts/readme.md) for credentials, notification setup, and backups.

#### About how I named the project
- First I wrote the project scope which basically it's name on the 
`Project Suggestion` document
`Sensor-Based Classroom Air Quality Monitoring & Controlling System`
- After that I wrote 6 keywords and looked their synonyms. Wrote down which I liked.
``` 
Smart, Clean, Air, Breathe, Control, Monitor
Knowing, Unpolluted, Ambiance, Management , Observe
        , Pristine, , , Notice
```
