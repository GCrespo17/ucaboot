# Evidencia de Operación y Monitoreo · Ucaboot 

## 1. Muestras de Logs Estructurados JSON (Backend) 
Las peticiones procesadas por Express quedan registradas en formato JSON sin exponer datos sensibles: 

```json 
{"timestamp":"2026-11-20T14:22:10.120Z","level":"info","method":"GET","url":"/api/health","statusCode":200,"responseTimeMs":3,"ip":"172.18.0.1"} {"timestamp":"2026-11-20T14:25:01.450Z","level":"warn","method":"POST","url":"/api/auth/login","statusCode":401,"responseTimeMs":12,"ip":"172.18.0.5"}