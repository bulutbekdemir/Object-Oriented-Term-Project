# CAPR - Controlled Ambiance Pristine Rooms 
This project uses Rust Tauri package as Webview OS frontend of the application.
Project utilizes .NET Core 10 as backend of the application. 

> [!WARNING]
> This project uses mock based simulated sensors and sensor gateways.
> Real hardware will be cause differences on the application.

- Project minimum requirements are which firstly indicated in
`Project Suggestion` document:
    1. Measured parameters are Temperature, Humidity, $CO_2$, $PM_{1,2.5,10}$   
    2. At least one device utilizes serial port.
    3. Live alarm mechanism 
    4. Minimum 3 Different User Roles: Student, Teacher, Engineer.  
 - Project scope additions are:
    1. A Time Series Database hosted on network server.
    2. Different Classrooms.
    3. Support of more than one gateway for STAR configured network nodes(sensors).
    4. One gateway-to-network server, handling API requests.
    5. Climate control via distributed NODE-RED on gateways.
## User Roles
1. Student
    1. Only sees live and timely average for him/her's current class.   
2. Teacher
    1. Can create and see alarm. 
    2. Can see timeseries data for him/her's class times.
    3. Can see live data from *current class.
    4. Can inspect status of climate devices.
    5. Can NOT access network gateway.
    6. Can NOT overwrite alarm or redefine limits. 
3. Engineer
    1. Can control gateway's via network gateway.
    2. Can define alarm limits.
    3. Can see all data points.
    4. Can see logs.
    5. Can inspect status and send commands to climate devices.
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
