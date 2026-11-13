# Gateway
Main roles of a gateway:
- Accruing sensor data.
- Sending sensor data to DB.
- Associating sensors to network. 
- Relay commands from (Network Gateway)[#NetworkGateway] to sensors. 
- Create telemetry and health endpoints.
- Create event logs.

## Managing a gateway
There is 2 possible way:
- CoAP or RESTful API.

## Gateway Interfaces
There is one virtual interface:
- Wired Interface:
  1. TCP Modbus
  2. RS-485 Modbus

# Modbus
- RTU and TCP modes will be implemented.
