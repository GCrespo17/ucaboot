# Observabilidad y Monitoreo (Informe Técnico Ucaboot) 

## 11.1. Estrategia de Logging Estructurado 
Ucaboot implementa un esquema de observabilidad centrado en logs JSON estructurados. Cada petición procesada por el servidor backend incluye atributos estándar (`timestamp`, `level`, `method`, `url`, `statusCode`, `responseTimeMs` e `ip`), lo que permite el diagnóstico automatizado omitiendo credenciales y tokens sensibles. 

## 11.2. Monitoreo de Disponibilidad (Uptime) 
Se estableció un sondeo pasivo sobre la ruta `/api/health`. Ante cualquier falla de infraestructura en el contenedor del backend, el sistema notifica al equipo de operaciones. 

## 11.3. Diagnóstico y Manejo de Incidentes (Resiliencia) 
Mediante ensayos de fallos simulados, se demostró el aislamiento de capas entre PostgreSQL y Redis, garantizando que fallas momentáneas en la base de datos relacional no detengan las partidas interactivas en vivo.