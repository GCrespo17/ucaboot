# Ucaboot · Caché

Qué estado es efímero, cómo se guarda en Redis, con qué claves y vencimientos, qué garantiza y qué pasa si Redis no responde. Describe lo que corre hoy en producción, no un plan.

---

## 1. Los dos estados del sistema

| Estado | Dónde vive | Cuánto dura | Se puede perder |
| --- | --- | --- | --- |
| Cuentas, cuestionarios, preguntas, imágenes (URL) e historial | Postgres | Para siempre | No |
| Sala en juego: PIN, participantes, ronda, respuestas y puntaje parcial | Redis | Mientras dura la partida | Sí, como máximo la partida en curso |

La regla que ordena todo lo demás: **Redis no es la fuente de verdad**. El historial se escribe en Postgres al llegar a la pantalla final, así que una sala perdida no deja datos a medias.

## 2. Claves y vencimientos

Todo cuelga de un prefijo `ucaboot:` para no chocar con otras aplicaciones que compartan la instancia.

| Clave | Valor | Vencimiento |
| --- | --- | --- |
| `ucaboot:room:<pin>` | La `Room` completa en JSON | 2 h con la sala abierta; 30 min con la sala terminada |
| `ucaboot:host:<hostId>:open` | PIN de la sala abierta del anfitrión | 2 h, renovado en cada escritura |
| `ucaboot:token:<token>` | `{ status, pin, playerId, roomCreatedAt }` | `active`: el de la sala; `kicked` y `roomClosed`: 30 min |
| `ucaboot:lock:pin:<pin>` / `ucaboot:lock:host:<hostId>` | Token aleatorio del dueño del lock | 5 s |

Los dos vencimientos tienen sentido distinto. **2 horas** es el techo de una partida: una sala olvidada no queda para siempre. **30 minutos** es lo que sobrevive una sala terminada, tiempo de sobra para que el podio y la tabla final la lean; el historial ya está en Postgres.

`host:<hostId>:open` evita recorrer todas las salas para responder "¿este anfitrión tiene una partida abierta?", que es lo que usa el bloqueo de edición (HU-2.9) y la comprobación de HU-4.7.

El puntero `host:` se borra cuando la sala deja de estar abierta. El borrado no es un `DEL` a secas: se hace con un script Lua que sólo borra si el valor sigue siendo ese PIN (`DELETE_IF_MATCH`). Sin esa comparación, un cierre lento podría borrar el puntero de una sala nueva del mismo anfitrión.

## 3. Qué garantiza

**Un PIN no se repite.** `insertIfAbsent` usa `SET NX EX`: si el PIN ya existe, la escritura no ocurre y el servicio genera otro. Es la misma garantía que daba el `Map` en memoria, pero válida entre instancias.

**Una respuesta cuenta una sola vez.** Esto no lo da Redis solo, lo da el **lock por PIN** (`RedisRoomLock`): `SET NX PX 5000` con un token aleatorio de dueño, reintento cada 20 ms hasta 5 s, y liberación con un script Lua que sólo borra si el token coincide. Sin esa comparación, un proceso que se demora podría liberar el lock de otro. Toda la secuencia de una sala —empezar, responder, revelar, avanzar— pasa por ahí, así que dos peticiones simultáneas se serializan.

**Las escrituras son atómicas.** `save` agrupa en un `MULTI` la sala, el puntero del anfitrión, los tokens de los participantes y el cambio de token (expulsión, abandono o cierre). Si el proceso se cae a mitad, no queda un puntero apuntando a una sala que no existe o un participante expulsado que puede volver a entrar.

**Reconectar no confunde partidas.** El token guarda `roomCreatedAt`, y el PIN puede reutilizarse en otra sala. Al reconectar, si la fecha de creación no coincide, el participante recibe `roomClosed` en lugar de entrar a una partida ajena que casualmente usa su PIN viejo.

## 4. Lo que no está en Redis

Los cuestionarios y las preguntas se leen siempre de Postgres: son filas chicas, se editan mientras el anfitrión trabaja y una lectura vieja mostraría un cuestionario que ya cambió.

La única copia intencional es la del cuestionario dentro de la sala al comenzar. Eso no es una optimización: es la regla del juego. Editar el cuestionario no cambia una partida en curso, y el historial guarda su propia copia al terminar.

## 5. Si Redis no responde

Hay que decirlo sin adornos: después del cambio, **Redis es una dependencia dura del juego**.

- **Al arrancar:** `server.ts` hace `await redis.connect()`. Si Redis no está, el proceso no levanta. No hay vuelta a memoria automática, y es deliberado: un backend que arranca en modo degradado sin avisar es peor que uno que falla fuerte.
- **Con el servidor ya arriba:** las operaciones de sala fallan con error y el participante ve que no puede continuar. La partida queda donde estaba.
- **Datos durables:** nada se corrompe. El historial, los cuestionarios y las cuentas siguen en Postgres, y `/api/health` reporta `redis: down` para que el monitoreo lo detecte.

La prueba está en producción: `GET https://ucaboot.onrender.com/api/health` responde `{"ok":true,"checks":{"database":"up","redis":"up"}}`.

Los **límites de abuso siguen en memoria** de cada instancia; no se movieron a Redis. Con una sola instancia son exactos. Con varias, el límite efectivo se multiplica por la cantidad de instancias (está anotado en `docs/seguridad.md`). Si algún día se mueven, la decisión ya está tomada: un fallo de Redis no debe convertir una caída en un bloqueo total, así que el límite general debe fallar abierto y el de PIN fallidos caer al contador en memoria.

## 6. Qué falta para escalar

Con una instancia, lo que hay alcanza. Para correr varias:

1. **`@socket.io/redis-adapter` y afinidad de sesión**, o forzar el transporte `websocket`. Sin eso, un evento emitido en una instancia no llega a los clientes conectados a otra: el juego se ve congelado para la mitad de la sala.
2. **Llevar los contadores de abuso a Redis** con `INCR` + `EXPIRE`.
3. **Revisar el TTL del lock** con más carga: 5 s alcanza para una operación de sala, pero conviene medirlo antes de subir instancias.

El costo por evento es una ida y vuelta a Redis, del orden de un milisegundo en la misma región.

## 7. Estado actual

| Pieza | Estado |
| --- | --- |
| `RedisRoomStateStore` con TTL por fase | Hecho |
| `RedisRoomLock` distribuido con liberación segura | Hecho |
| Puntero de sala abierta por anfitrión | Hecho |
| Tokens con estado (`active`, `kicked`, `roomClosed`) y `roomCreatedAt` | Hecho |
| Health check de Redis integrado en `/api/health` | Hecho |
| Adaptador de Socket.IO y afinidad de sesión | Pendiente, sólo hace falta al escalar |
| Contadores de abuso en Redis | Pendiente, sólo hace falta al escalar |

La caché está implementada y corriendo. Lo que queda no es "tener caché": es poder multiplicar instancias sin romper el juego. Los pasos concretos son el adaptador de Socket.IO con afinidad de sesión y mover los contadores de abuso a Redis.
