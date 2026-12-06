# Ucaboot · Caché

Qué estado vive en memoria, qué va a vivir en Redis, con qué claves y por cuánto tiempo, y qué pasa si Redis no responde. Es la justificación que pide el corte 2, escrita sobre el código que hay hoy.

---

## 1. Los dos estados del sistema

| Estado | Dónde vive | Cuánto dura | Se puede perder |
| --- | --- | --- | --- |
| Cuentas, cuestionarios, preguntas, imágenes (URL) e historial | Postgres | Para siempre | No |
| Sala en juego: PIN, participantes, ronda actual, respuestas y puntaje parcial | Memoria del proceso | Mientras dura la partida | Sí, como máximo se pierde la partida en curso |

La regla que ordena todo lo demás: **Redis nunca es la fuente de verdad**. Si se cae, se pierde la partida en curso y nada más. El historial se escribe en Postgres al llegar a la pantalla final, así que una sala perdida no deja datos a medias.

## 2. Hoy: la sala vive en la memoria del proceso

`InMemoryRoomStateStore` mantiene dos mapas:

- `pin → Room`: el estado completo de la sala.
- `token del participante → { pin, playerId }`: para reconocer a quien vuelve a conectarse.

`get` y `save` copian con `structuredClone` en los dos sentidos, así el servicio nunca muta el estado guardado por accidente.

Tres consecuencias, todas reales hoy:

1. **Un reinicio del backend pierde las salas abiertas.** El participante recibe `PIN_NOT_FOUND` y tiene que volver a entrar.
2. **Con más de una instancia, el sistema se rompe.** Un participante puede caer en un proceso que no conoce su sala.
3. **Los contadores de los límites también son por instancia**, y un reinicio los pone en cero (ver `docs/seguridad.md` §3).

Además, la corrección del juego no depende del almacenamiento sino del **lock por PIN** (`InMemoryRoomLock`), que serializa empezar, responder y avanzar para la misma sala. Que una respuesta cuente una sola vez sale de ahí, no de una operación atómica del almacén.

## 3. Destino: Redis

El servicio `redis:7` ya está en `docker-compose.yml` y `REDIS_URL` ya es obligatoria en `env.ts`, pero el contenedor todavía instancia `InMemoryRoomStateStore`. Cambiar el cableado en `container.ts` es el trabajo pendiente.

### Claves

| Clave | Valor | Operación que la crea |
| --- | --- | --- |
| `room:<pin>` | JSON de la `Room` | `SET NX` al crear la sala |
| `player:<token>` | `{ pin, playerId }` | dentro de la misma escritura de la sala |
| `host:<hostId>` | PIN de la sala abierta | al crear la sala; se borra al terminar |
| `lock:<pin>` | token del dueño del lock | `SET NX PX 5000` |

`insertIfAbsent` se traduce directo a `SET NX`: si el PIN ya existe, la creación falla y se genera otro. Esa es la misma garantía que hoy da el `Map`, pero válida entre instancias.

`host:<hostId>` existe para que `findOpenByHost` no tenga que recorrer todas las salas. Hoy el `Map` se recorre entero, lo cual es aceptable con pocas salas y no lo es con muchas.

### Vencimiento e invalidación

- **TTL de 2 horas** sobre `room:<pin>` y `player:<token>`, renovado en cada `save`. Una partida nunca dura eso, y una sala olvidada no queda para siempre.
- **Al cerrar la sala** (`final` o cierre por ausencia del anfitrión) se borra `host:<hostId>`, para que el anfitrión pueda abrir otra. La sala se deja vencer por TTL: el podio y la tabla final todavía la leen.
- **Al borrar un cuestionario** no hay nada que invalidar: la sala guarda una copia propia del cuestionario desde que empieza, y el historial otra copia desde que termina.

### Lo que no se cachea

Los cuestionarios y las preguntas se leen siempre de Postgres. Son filas chicas, se editan mientras el anfitrión trabaja y una lectura vieja mostraría un cuestionario que ya cambió. El único "cacheo" intencional es la copia del cuestionario dentro de la sala al comenzar: eso no es una optimización, es la regla del juego —editar el cuestionario no cambia una partida en curso.

## 4. Si Redis deja de responder

| Operación | Qué ve el usuario | Qué se conserva |
| --- | --- | --- |
| Crear o unirse a una sala | Error explícito; se puede reintentar | Cuentas y cuestionarios |
| Responder o avanzar | Error explícito; la partida queda donde estaba | Lo ya guardado en Postgres |
| Historial y detalle de partidas | Funciona igual | Todo: sale de Postgres |

La regla de diseño es que **Redis caído degrada, no corrompe**: ninguna escritura durable depende de Redis.

Los límites de abuso merecen una decisión aparte, porque el instinto de "si Redis falla, bloqueo todo" convierte una caída de Redis en una caída total del servicio:

- El límite general por IP y el de creación de salas **fallan abiertos**: sin Redis no se limita, se registra en el log y se sigue atendiendo.
- El límite de PIN fallidos **cae al contador en memoria** de la instancia. Se pierde precisión entre instancias, pero no se abre la puerta a adivinar PINs ni se bloquea a un salón entero.

## 5. Qué cambia al escalar

Con una sola instancia no hace falta nada más. Con varias:

1. El estado de las salas va a Redis (esta sección).
2. El lock por PIN pasa a ser distribuido: `SET lock:<pin> <token> NX PX 5000`, y al liberar se compara el token antes de borrar, para no soltar el lock de otro.
3. Socket.IO necesita `@socket.io/redis-adapter` y afinidad de sesión, o forzar el transporte `websocket`. Sin eso, un evento emitido en una instancia no llega a los clientes conectados a otra.
4. Los contadores de los límites pasan a `INCR` + `EXPIRE`.

El costo es una ida y vuelta a Redis por evento de juego, del orden de un milisegundo en la misma región. Es barato comparado con la alternativa, que es no poder escalar.

## 6. Estado actual

| Pieza | Estado |
| --- | --- |
| Servicio Redis en `docker-compose.yml` | Hecho |
| `REDIS_URL` obligatoria en la configuración | Hecho |
| Interfaz `RoomStateStore` desacoplada del almacén | Hecho |
| `InMemoryRoomStateStore` | Hecho, es lo que corre hoy |
| `RedisRoomStateStore` y cableado en `container.ts` | **Pendiente** |
| Lock distribuido por PIN | **Pendiente** |
| Adaptador de Socket.IO y afinidad de sesión | **Pendiente**, solo hace falta al escalar |

Mientras el punto 5 siga pendiente, la respuesta honesta en la defensa es que la caché está **justificada y preparada, no implementada**: la interfaz, la configuración y el servicio existen, y el cambio está acotado a un archivo de infraestructura y una línea del contenedor.
