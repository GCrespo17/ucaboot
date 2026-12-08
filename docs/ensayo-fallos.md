# Matriz de Ensayo de Fallos y Resiliencia · Ucaboot

| Incidente Simulado | Comportamiento del Sistema | Lo que ve el Usuario | Evidencia en Logs | 
| :--- | :--- | :--- | :--- | 
| **Caída de PostgreSQL (`db`)** | El backend pierde la persistencia relacional a largo plazo, pero la partida en vivo continúa operando en memoria (Redis). | El juego en vivo no se interrumpe. Al finalizar, la persistencia del podio en DB falla de forma controlada. | Log Nivel `ERROR`: `[DB Connection Refused] Postgres unavailable`. | 
| **Caída de Redis (`redis`)** | Se pierde la caché del estado efímero de la sala activa y temporizadores. | El participante despliega la capa de reconexión `ReconnectingOverlay`. | Log Nivel `ERROR`: `[Redis Failure] Connection timeout`. | 
| **Pérdida de red móvil (Offline)** | El cliente Socket.IO detecta la interrupción del transporte WebSocket. | Aparece el `ReconnectingOverlay` de inmediato. Al volver la red, el cliente sincroniza su estado por snapshot. | Log Nivel `INFO`: `Client socket disconnected: transport close`. |