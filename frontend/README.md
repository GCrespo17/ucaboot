# Ucaboot · Frontend

Aplicación React + Vite en TypeScript. Las decisiones de arquitectura están en [`docs/arquitectura_inicial.md`](../docs/arquitectura_inicial.md) (sección 5) y la estructura de carpetas en el [README](../README.md#frontend).

## Arquitectura: MVVM con hooks

| Capa | En el código |
| --- | --- |
| View | `features/<área>/XView.tsx`: solo presentación |
| ViewModel | `features/<área>/useXViewModel.ts`: estado derivado y acciones de la pantalla |
| Model | `model/`: clientes de API, Socket.IO y Supabase, stores y tipos |

Una View importa su ViewModel y componentes de `ui/`. Un ViewModel importa de `model/`. `model/` nunca importa componentes. Una pantalla sin estado ni acciones (como el inicio) no necesita ViewModel.

`app/` contiene lo que une la aplicación: router, providers y layouts.

## Rutas

| Ruta | Pantalla | Sesión |
| --- | --- | --- |
| `/` | Inicio: unirse a una partida o entrar como anfitrión | Pública |
| `/login`, `/registro` | Inicio de sesión y registro del anfitrión | Pública |
| `/recuperar` | Pedir el enlace para restablecer la contraseña | Pública |
| `/recuperar/nueva` | Elegir la contraseña nueva desde el enlace del correo | Pública (sesión de recuperación) |
| `/jugar` | Unirse a una partida con PIN y apodo | Pública |
| `/anfitrion/cuestionarios` | Biblioteca de cuestionarios | Anfitrión |
| `/anfitrion/cuestionarios/:quizId` | Editor de un cuestionario | Anfitrión |
| `/anfitrion/cuestionarios/:quizId/vista-previa` | Vista previa del cuestionario | Anfitrión |
| `/anfitrion/sala/:pin` | Lobby y partida proyectada | Anfitrión |
| `/anfitrion/historial` | Partidas terminadas | Anfitrión |
| `/anfitrion/historial/:gameId` | Detalle de una partida terminada | Anfitrión |
| `/anfitrion/cuenta` | Mi cuenta: nombre visible y correo | Anfitrión |

## Autenticación del anfitrión

El anfitrión se registra e inicia sesión con Supabase Auth desde el navegador (HU-1.1 a HU-1.3). El backend no maneja contraseñas: solo verifica el token que el frontend le envía en `Authorization: Bearer …` y en el handshake del socket.

| Pieza | Dónde | Qué hace |
| --- | --- | --- |
| Cliente | `model/auth/supabase.ts` | Cliente de Supabase y `getAccessToken()`. Es `null` si falta `VITE_SUPABASE_ANON_KEY` |
| Sesión | `model/auth/session.ts` | `useSession()`: `cargando`, `activa` o `cerrada`. Se entera de cambios en otras pestañas |
| Operaciones | `model/auth/authService.ts` | `signIn`, `signUp` y `signOut`, con errores traducidos (`authErrors.ts`) |
| Reglas | `model/auth/credentials.ts` | Esquemas zod con la política de correo y contraseña de las specs |
| Guardias | `app/guards.tsx` | `RequireHost` protege `/anfitrion/*` y `RedirectIfHost` saca de `/login` y `/registro` a quien ya tiene sesión |

Sin sesión, `/anfitrion/*` lleva al login y, al entrar, vuelve a la pantalla pedida. Si la sesión se cierra estando adentro (botón Salir, otra pestaña o sesión vencida), lleva al inicio público.

El Auth local de Docker Compose crea la cuenta sin confirmar el correo. En el proyecto de Supabase en la nube hay que desactivar **Confirm email** (Authentication → Sign In / Providers → Email) para que el registro entre directo, como pide la HU-1.1. Si queda activo, el registro avisa que se envió un correo de confirmación.

### Mi cuenta

En `/anfitrion/cuenta` (el nombre en el encabezado lleva ahí) el anfitrión edita su nombre visible y su correo (HU-1.5) y cambia su contraseña (HU-1.6). Las reglas están en `model/auth/profile.ts`:

- El nombre visible se guarda en `user_metadata.display_name` de Supabase y tiene de 2 a 40 caracteres. Si nunca se definió, es la parte local del correo. No es el apodo de un participante.
- Cambiar el correo pide la contraseña actual: se comprueba iniciando sesión otra vez antes de guardar. Si el correo es de otra cuenta, Supabase lo rechaza y se marca el campo.
- Sin cambios no se llama a Supabase.

Supabase no cambia el correo al instante: envía un enlace de confirmación (en local llega a Mailpit, http://localhost:8025) y hasta abrirlo se sigue entrando con el correo anterior. Con **Secure email change** activo en la nube, el enlace llega al correo actual y al nuevo, y hay que abrir los dos. El enlace vuelve a Mi cuenta, así que `/anfitrion/cuenta` debe estar en las **Redirect URLs** del proyecto (Authentication → URL Configuration).

Cambiar la contraseña (`model/auth/password.ts` y `changePassword()` en `authService.ts`):

- Pide la actual, la nueva y su confirmación. La nueva sigue la misma política que el registro y debe ser distinta de la actual. Si la actual es incorrecta, se vacían los tres campos.
- La actual se comprueba iniciando sesión otra vez; después se guarda la nueva con `updateUser({ password })` y se cierran las demás sesiones con `signOut({ scope: "others" })`. Esta sesión sigue abierta.
- Si el guardado falla, no se cierra ninguna sesión. Si la contraseña cambió pero no se pudieron cerrar las otras sesiones, la pantalla ofrece reintentar solo ese paso.
- Como el paso de comprobación deja una sesión recién iniciada, el cambio funciona aunque en la nube esté activo **Secure password change** (que pide reautenticarse cuando la sesión es vieja).

## Recuperar contraseña

`ResetPasswordRequestView` (`/recuperar`) pide el correo y `ResetPasswordView` (`/recuperar/nueva`) elige la contraseña nueva desde el enlace del correo (HU-1.4). Las reglas están en `model/auth/credentials.ts` (`resetRequestSchema`) y `model/auth/password.ts` (`recoveryPasswordSchema`).

- El mensaje posterior al envío es el mismo exista o no la cuenta, así que la pantalla nunca confirma qué correos están registrados. Solo se avisa un fallo cuando el envío se limita por ritmo o la red falla.
- Un correo vacío o con formato inválido se señala antes de llamar a Supabase.
- Solo el evento `PASSWORD_RECOVERY` de Supabase habilita el cambio: una sesión normal no alcanza, porque permitiría cambiar la contraseña sin la actual y se saltaría HU-1.6. Si el enlace venció o ya se usó, no hay evento y la pantalla avisa y ofrece pedir otro.
- Al guardar, la contraseña anterior deja de valer y se cierran todas las sesiones de la cuenta, incluida la de la recuperación (`signOut({ scope: "global" })`). Se vuelve al inicio de sesión con un aviso.
- La contraseña nueva sigue la misma política que el registro.

En la nube, en Supabase → **Authentication**, hace falta:

| Ajuste | Valor |
| --- | --- |
| Site URL | `https://ucaboot.vercel.app` |
| Redirect URLs | `https://ucaboot.vercel.app/recuperar/nueva` y la URL local (`http://localhost:5173/recuperar/nueva` con `npm run dev`, `http://localhost:8080/recuperar/nueva` con Docker) |
| SMTP | servidor propio (o el de prueba); sin SMTP propio Supabase limita mucho los envíos |
| Email OTP Expiration | `1800` segundos, para que el enlace venza a los 30 minutos de la historia |
| Plantilla *Reset password* | debe incluir `{{ .ConfirmationURL }}` |

Sin esos ajustes el código funciona igual, pero el correo no sale o el enlace vuelve a otra pantalla.

## Acceso al API

Toda llamada al backend pasa por `apiFetch()` (`model/api/http.ts`): agrega `VITE_API_URL` y el token del anfitrión, y convierte el cuerpo de error del contrato (`{ error, message, fields }`) en un `ApiError` con `status`, `code` y `fields`. Un fallo de red llega como `status: 0`. La portada (HU-2.6) y la imagen de pregunta (HU-3.5) usan `apiUpload()`: envían el archivo en crudo (JPEG/PNG/WebP), sin FormData ni JSON. La exportación del historial (HU-9.3) usa `apiDownload()`: mismo token y errores, pero devuelve el archivo binario y su nombre.

| Capa | Dónde | Qué hace |
| --- | --- | --- |
| Tipos | `model/types/quiz.ts` | Formas de [`docs/contrato-api.md`](../docs/contrato-api.md), copiadas del contrato |
| Rutas | `model/api/quizzes.ts` | Una función por ruta: cuestionarios, preguntas, portada e imagen de pregunta (`putQuestionImage`, `deleteQuestionImage`) |
| Historial | `model/api/history.ts` | `listGames`, `getGame` y `exportGameCsv` según el contrato |
| Caché | `model/quizzes/quizQueries.ts` y `model/history/gameQueries.ts` | Hooks de TanStack Query para cuestionarios y partidas |
| Medios | `model/api/mediaUrl.ts` | Resuelve `coverUrl` / `imageUrl` relativas (`/api/files/…`) con `VITE_API_URL` |

Reglas comunes, en `app/AppProviders.tsx`:

- Un **401** cierra la sesión local y `RequireHost` saca al anfitrión de sus pantallas.
- Un error **4xx** no se reintenta; la red caída o un **5xx** se reintenta una vez.
- Al cerrar sesión se vacía la caché, así otra cuenta en el mismo navegador no ve datos de la anterior.

## Biblioteca de cuestionarios

`features/library/` cubre HU-2.1 a HU-2.5 (y HU-2.7, 2.9 y 3.4, más abajo): la lista en `/anfitrion/cuestionarios` (crear y eliminar) y el detalle en `/anfitrion/cuestionarios/:quizId` (ver preguntas, editar título y descripción, eliminar). Un cuestionario inexistente o de otra cuenta vuelve a la lista con un aviso.

La portada (HU-2.6) se sube o quita en el detalle (`useCoverViewModel`): JPEG/PNG/WebP de hasta 2 MB. Si el archivo no sirve, no se llama al API y la portada anterior se conserva. La lista muestra una miniatura cuando hay `coverUrl`; el lobby también.

## Editor de preguntas

En el detalle del cuestionario se agregan, editan y eliminan preguntas (HU-3.1 a HU-3.3). El formulario es un diálogo con el texto, cuatro filas de opción (rojo, azul, amarillo y verde), el tiempo y el puntaje base. Las reglas están en `model/quizzes/questionForm.ts`:

- Las filas vacías no cuentan como opción y no se envían. Hacen falta de 2 a 4 con texto y al menos una correcta.
- Una fila marcada como correcta pero sin texto se señala como error.
- El tiempo empieza en 20 segundos y el puntaje en 1000.
- Al editar, si nada cambió, el diálogo se cierra sin llamar al API.

Las opciones se envían en el orden del formulario, sin las filas vacías, y el servidor les asigna la posición que fija el color. Si se deja vacía la fila 3 y se llena la 4, esa opción queda en tercer lugar (amarillo).

### Imagen de la pregunta (HU-3.5)

Cada pregunta guardada tiene un botón **Imagen** que abre un diálogo propio, separado del formulario de texto y opciones. Allí se puede subir, reemplazar o quitar un JPEG, PNG o WebP de hasta 2 MB; la validación compartida con la portada está en `model/quizzes/imageFile.ts`. Si el archivo no sirve, no se llama al API y la imagen anterior se conserva.

- Adjuntar o quitar usa `PUT/DELETE /api/quizzes/:quizId/questions/:questionId/image` y devuelve solo esa `Question`; la caché reemplaza la pregunta dentro del detalle sin tocar su posición.
- Una pregunta nueva no permite adjuntar imagen antes de guardarse; el formulario indica que primero debe guardarse.
- Editar el texto u opciones conserva la imagen. Reordenar mueve la pregunta con su archivo.
- El detalle muestra una miniatura; la vista previa y la proyección del anfitrión muestran la imagen. El participante sigue viendo solo colores y formas.
- Con una partida activa, subir, reemplazar o quitar responde `QUIZ_IN_GAME` y la imagen anterior queda intacta.

## Duplicar, ordenar y partida activa

- **Duplicar (HU-2.7):** botón en cada tarjeta de la biblioteca y en el detalle. El servidor copia todo en una transacción y arma el título «… (copia)» recortado a 80 caracteres; al terminar se abre el detalle de la copia con un aviso. Se permite aunque el original esté en una partida. El detalle se monta con `key={quizId}`, así al pasar de un cuestionario a otro por la misma ruta no arrastra diálogos ni avisos.
- **Ordenar preguntas (HU-3.4):** "Ordenar preguntas" (solo con dos o más) abre un modo con ↑/↓ y un selector de puesto por pregunta; funciona con teclado y en el celular. Se trabaja sobre una copia de los ids y solo "Guardar orden" llama a `PUT /questions/order`. Cancelar restaura el orden guardado y guardar sin cambios no llama al API. Si otra sesión agregó o borró preguntas (`QUESTION_SET_CHANGED`), se recarga la lista y se pide ordenar de nuevo. Las reglas están en `model/quizzes/reorder.ts`.
- **Partida activa (HU-2.9):** con una sala abierta de ese cuestionario el servidor responde `409 QUIZ_IN_GAME` al editar, borrar, reordenar o cambiar imágenes. `apiErrorMessage` lo traduce en un solo lugar, así todos los formularios explican que el cuestionario está en una partida.

## Vista previa

"Vista previa", en el detalle, muestra el cuestionario pregunta por pregunta en orden de juego (HU-2.8). Solo lee el detalle guardado: no crea sala ni PIN, no da puntos y al cerrar no guarda nada.

- **Vista del anfitrión:** texto, imagen, temporizador y opciones con su color y forma, con las correctas marcadas.
- **Vista del participante:** solo los botones de color y forma, deshabilitados, sin textos ni correctas.
- El temporizador muestra la duración configurada y no corre. Se avanza con los botones o con las flechas; Escape cierra.
- Sin preguntas completas el botón queda deshabilitado. Si una imagen no carga, se muestra un aviso y la pregunta sigue.

Las reglas están en `model/quizzes/preview.ts`. La pregunta proyectada y la botonera (`ui/game/`) son solo presentación, para reutilizarlas en la partida (HU-6.1).

## Lobby del anfitrión

"Iniciar partida", en la biblioteca y en el detalle, llama a `POST /api/rooms` y abre `/anfitrion/sala/:pin` (HU-4.1). Si ya había una sala de ese cuestionario, reutiliza su PIN. Si el cuestionario no tiene preguntas, o hay una sala abierta de otro cuestionario, un diálogo lo explica; en el segundo caso ofrece ir a esa sala.

El lobby muestra el PIN grande, la dirección para unirse, la portada del cuestionario si existe y los apodos en orden de entrada (HU-4.2 y HU-4.4). Junto al PIN hay un QR de `/jugar?pin=<PIN>` (HU-4.3): `/jugar` abre con el PIN escrito y el participante solo elige su apodo. El QR se genera en el navegador con `qrcode`, así el PIN no pasa por ningún servicio externo, y solo se muestra mientras la sala está en lobby. `model/rooms/useHostRoom.ts` lo mantiene al día por Socket.IO:

- Al conectar y en cada reconexión emite `host:watch` y toma la sala del *ack*. Después aplica cada `lobby:updated`.
- El socket es el mismo de `/jugar`. Al entrar al lobby se reconecta para que el *handshake* lleve el token del anfitrión, y al salir se desconecta.
- Cada apodo tiene un botón **Expulsar** (HU-4.5). Pide confirmación, emite `host:kick` con `{ pin, playerId }` y aplica el lobby devuelto por el *ack*; el participante ve la pantalla de expulsado y puede volver a unirse mientras el lobby siga abierto. No se permite expulsar con la partida ya comenzada.
- Si la sala ya no existe, es de otra cuenta o la sesión venció, vuelve a la biblioteca con el motivo. Las salas viven en la memoria del backend: si el backend se reinicia, se pierden.

## Partida del anfitrión

"Comenzar" (HU-4.6) emite `host:start` y la misma ruta `/anfitrion/sala/:pin` pasa a la partida: la pantalla depende de la fase de la sala (`lobby`, `question`, `reveal`, `final`), así una recarga vuelve a la fase en curso.

- Sin participantes el botón queda deshabilitado. Si el servidor rechaza el comienzo (`NO_PLAYERS`, `NO_VALID_QUESTIONS`) o no responde en 10 s, la sala sigue en el lobby y se puede reintentar. Si el comienzo sí llegó al servidor, `question:opened` actualiza la pantalla igual.
- La pregunta se proyecta con `ui/game/QuestionProjection` (la misma de la vista previa) sin marcar correctas, con el conteo "n de m respondieron" de `question:answerCount` (HU-6.1).
- El temporizador cuenta hasta `closesAt` con la hora del servidor: `useHostRoom` guarda la diferencia entre `serverNow` y el reloj local (`model/rooms/game.ts`), así todos ven el mismo tiempo y una recarga no lo reinicia (HU-6.3).
- La recepción la cierra el servidor (por tiempo o porque respondieron todos) con `question:revealed`.
- **Revelación (HU-7.1):** la misma `QuestionProjection`, sin temporizador y con las correctas marcadas, más `ui/game/RevealChart`: una barra por opción con cuántos la eligieron (el alto es relativo a la más elegida) y cuántos no respondieron.
- **Siguiente (HU-7.4):** emite `host:next` con el índice de la pregunta revelada, así un doble clic no salta preguntas. En la última dice "Ver resultados". Si el servidor no responde en 10 s, la revelación sigue y se puede reintentar.
- **Final (HU-8.1 y 8.2):** con `game:finished`, `ui/game/Podium` muestra a las tres primeras personas en escalones animados (sin animación si el sistema pide reducir movimiento). "Ver tabla completa" lista a todos con puesto, puntaje, aciertos y tiempo promedio ("—" si no respondió nada). El orden, los puestos (los empates los comparten) y los totales los calcula el servidor.

`start` y `next` comparten `hostCommand` en `useHostRoom`: si los eventos ya llevaron la sala más adelante, una respuesta atrasada no la hace retroceder.

## Historial del anfitrión

`features/history/` cubre HU-9.1, 9.2 y 9.3. La lista muestra solo las partidas guardadas de la cuenta, con fecha de cierre, participantes, preguntas proyectadas y motivo de cierre. El detalle presenta la tabla final y la distribución por pregunta tal como quedó guardada: no recalcula puestos, puntajes, promedios ni porcentaje de acierto.

- Una pregunta presentada muestra el gráfico compacto y el conteo con el texto de cada opción.
- Una pregunta no presentada se marca como tal y no convierte sus `null` en cero ni muestra una distribución inventada.
- Una partida inexistente o ajena vuelve a la lista con un aviso; un fallo de red o del servidor permite reintentar.
- "Exportar CSV" descarga el archivo que arma el backend, conserva su nombre `ucaboot-AAAA-MM-DD.csv`, no reconstruye el CSV en el navegador y no modifica la partida.
- "Historial" está en la navegación del anfitrión.

Las transformaciones de presentación están en `model/history/gamePresentation.ts` y la descarga en `model/history/exportCsv.ts`.

## Scripts

```bash
npm ci          # instala dependencias exactas del lock
npm run dev     # servidor de Vite (lo levanta docker compose; necesita FRONTEND_PORT)
npm run lint    # ESLint
npm run build   # tsc -b (chequeo de tipos) + build de producción en dist/
npm test        # Vitest
```

En local lo normal es levantar todo con `docker compose up --build -d` desde la raíz y abrir http://localhost:8080.

## Variables de entorno

Vite **incrusta** las variables `VITE_*` en el build: son públicas y nunca deben contener secretos. Cambiarlas exige volver a construir.

| Variable | Qué es | Si no se define |
| --- | --- | --- |
| `VITE_API_URL` | URL pública del backend (REST y Socket.IO) | Mismo origen (`/api`, `/socket.io` vía nginx) |
| `VITE_SUPABASE_URL` | URL del proyecto de Supabase | Mismo origen (`/auth/v1` vía nginx) |
| `VITE_SUPABASE_ANON_KEY` | Clave pública (*anon*) del proyecto de Supabase | La app carga, pero el inicio de sesión queda deshabilitado |

En local las pasa Docker Compose desde el `.env` de la raíz. Para un despliegue fuera de Compose, la plantilla es [`.env.example`](.env.example).

## Despliegue en Vercel

El frontend compilado son archivos estáticos, así que se publica en Vercel (hosting estático + CDN, modelo PaaS) y el backend va aparte, en Render. Con dominios distintos, el frontend apunta al backend con `VITE_API_URL` y el backend permite ese origen con `CORS_ORIGINS`. nginx queda para el entorno local.

Configuración del proyecto en Vercel:

| Opción | Valor |
| --- | --- |
| Root Directory | `frontend` |
| Framework | Vite (lo fija `vercel.json`) |
| Install / Build | `npm ci` / `npm run build` |
| Output | `dist` |
| Variables | `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (Production y Preview) |

`vercel.json` reescribe toda ruta a `index.html`: el router corre en el navegador, y sin esa regla recargar `/anfitrion/cuestionarios` daría 404. Los archivos que sí existen en `dist/` (JS, CSS, imágenes) se sirven antes de aplicar la regla.

Con el repositorio conectado, Vercel construye cada push: la rama de producción publica en el dominio principal y cada PR recibe una URL de vista previa.
