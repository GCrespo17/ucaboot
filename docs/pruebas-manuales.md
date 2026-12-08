# Ucaboot · Guion de pruebas manuales

Recorrido completo de la aplicación, pantalla por pantalla, con el resultado esperado de cada paso. Sirve para tres cosas: verificar antes de la entrega, ensayar la demo y tener evidencia lista para el corte.

Cada casilla es un paso verificable. Si algo no coincide con lo esperado, es un hallazgo: anotarlo con la ruta y el navegador.

---

## 1. Preparación

### Local (recomendado para probar todo, incluido el correo)

```bash
docker compose up --build -d
```

| Qué | Dónde |
| --- | --- |
| Aplicación | http://localhost:8080 |
| Correos (Mailpit) | http://localhost:8025 |
| API | http://localhost:8080/api (nginx la enruta) |

Necesitás **dos cuentas de anfitrión** distintas y **tres navegadores o ventanas incógnito** para los participantes. Las ventanas incógnito separadas importan: el token del participante se guarda en el navegador, y dos participantes en la misma ventana se pisan.

### Producción

| Qué | Dónde |
| --- | --- |
| Aplicación | https://ucaboot.vercel.app |
| API | https://ucaboot.onrender.com |
| Salud | https://ucaboot.onrender.com/api/health |

Antes de cualquier demo: abrir `/api/health` y esperar `{"ok":true,"checks":{"database":"up","redis":"up"}}`. El plan gratuito de Render duerme el servicio; el primer pedido puede tardar cerca de un minuto.

---

## 2. Mapa de pantallas

### Público

| Ruta | Pantalla | Qué se hace |
| --- | --- | --- |
| `/` | Inicio | Elegir entre unirse a una partida o entrar como anfitrión |
| `/login` | Iniciar sesión | Correo y contraseña |
| `/registro` | Crear cuenta | Correo y contraseña con política |
| `/recuperar` | Recuperar contraseña | Pedir el enlace al correo |
| `/recuperar/nueva` | Contraseña nueva | Elegir la contraseña desde el enlace |
| `/jugar` | Participante | Todo el flujo del jugador, sin cuenta |
| cualquiera inexistente | No encontrada | 404 con vuelta al inicio |

### Anfitrión (exige sesión)

| Ruta | Pantalla | Qué se hace |
| --- | --- | --- |
| `/anfitrion/cuestionarios` | Biblioteca | Crear, duplicar, eliminar y abrir cuestionarios |
| `/anfitrion/cuestionarios/:id` | Detalle | Editar título y descripción, portada, preguntas, imágenes, reordenar, vista previa, iniciar partida |
| `/anfitrion/cuestionarios/:id/vista-previa` | Vista previa | Recorrer las preguntas como se van a proyectar |
| `/anfitrion/sala/:pin` | Lobby y partida | PIN, QR, participantes, proyección, revelación y podio |
| `/anfitrion/historial` | Historial | Partidas terminadas |
| `/anfitrion/historial/:gameId` | Detalle de partida | Ranking, distribución por pregunta, exportar CSV |
| `/anfitrion/cuenta` | Mi cuenta | Nombre visible, correo y cambio de contraseña |

### Participante (sin cuenta)

| Pantalla | Cuándo aparece |
| --- | --- |
| Unirse | Al entrar a `/jugar`: PIN y apodo |
| Lobby | Después de unirse, esperando que el anfitrión comience |
| Pregunta | Con la pregunta abierta y el temporizador |
| Respondida | Después de enviar, esperando el cierre |
| Resultado de la ronda | Si acertó, cuántos puntos; si no, la respuesta correcta |
| Podio | Al terminar, con el puesto y el puntaje final |
| Expulsado | Si el anfitrión lo saca de la sala |
| Abandonó | Si salió de la sala por su cuenta |

---

## 3. Guion A · Cuenta del anfitrión

### A1 · Registro

1. Ir a `/registro`.
2. Escribir un correo nuevo y una contraseña válida (mínimo 8, con letra y número).
3. Enviar.

- [ ] La sesión se abre y lleva a la biblioteca.
- [ ] Con un correo ya registrado, el mensaje dice que ya tiene cuenta.
- [ ] Con contraseña `corta1` o `12345678`, el error nombra la política.

### A2 · Ingreso y salida

- [ ] Con contraseña incorrecta, el mensaje es "Correo o contraseña incorrectos" (no dice cuál falló).
- [ ] Al entrar, la biblioteca aparece vacía la primera vez.
- [ ] "Salir" vuelve al inicio y, al recargar, la sesión sigue cerrada.

### A3 · Mi cuenta

- [ ] Cambiar el nombre visible se refleja en la barra superior.
- [ ] Cambiar el correo pide la contraseña actual y avisa que hay que confirmar el correo nuevo.

### A4 · Cambio de contraseña

- [ ] Con la contraseña actual incorrecta, se vacían los tres campos.
- [ ] Con la nueva igual a la actual, lo señala.
- [ ] Con la confirmación distinta, marca los dos campos.
- [ ] Al guardar, la contraseña nueva funciona y la vieja deja de funcionar.

### A5 · Recuperación (local, con Mailpit)

1. Cerrar sesión e ir a `/recuperar`.
2. Escribir el correo de la cuenta y enviar.

- [ ] Aparece el mismo mensaje que con un correo inexistente (no revela si la cuenta existe).
- [ ] El correo llega a http://localhost:8025.
- [ ] El enlace abre `/recuperar/nueva` con el formulario de contraseña.
- [ ] Al guardar, vuelve al inicio de sesión con el aviso de contraseña actualizada.
- [ ] El mismo enlace, abierto otra vez, dice que venció o ya se usó.

### A6 · Regresión de seguridad

1. Con sesión de anfitrión abierta, entrar directo a `/recuperar/nueva`.

- [ ] La pantalla **no** ofrece el formulario: avisa que el enlace no es válido.
- [ ] Es lo que impide cambiar la contraseña sin la actual (HU-1.6).

---

## 4. Guion B · Cuestionario

### B1 · Crear

- [ ] "Nuevo cuestionario" pide título y descripción; el título vacío no se acepta.
- [ ] Al crear, se abre el detalle con cero preguntas.

### B2 · Portada

- [ ] Un PNG o WebP de menos de 2 MB se sube y aparece como miniatura en la biblioteca.
- [ ] Un PDF se rechaza sin llamar al servidor.
- [ ] Un archivo de más de 2 MB se rechaza con el mensaje del límite.
- [ ] "Quitar portada" pide confirmación y la miniatura desaparece.

### B3 · Preguntas

- [ ] "Agregar pregunta" abre el diálogo con texto, cuatro filas de opción, tiempo y puntaje.
- [ ] Con una sola opción con texto, no deja guardar.
- [ ] Sin ninguna marcada como correcta, no deja guardar.
- [ ] `Tiempo límite` sólo ofrece 5, 10, 15, 20 y 30 segundos.
- [ ] `Puntaje base` acepta entre 100 y 2000.
- [ ] Al guardar, la pregunta aparece numerada con su resumen (tiempo, puntos, cantidad de opciones).

### B4 · Imagen de la pregunta

- [ ] En una pregunta **nueva** (diálogo sin guardar) no hay forma de adjuntar imagen, y el diálogo lo explica.
- [ ] En una guardada, "Imagen" abre un diálogo propio con vista previa y "Subir imagen".
- [ ] Subir un JPEG válido muestra la miniatura en la tarjeta.
- [ ] Reemplazar la imagen cambia la miniatura.
- [ ] Un archivo inválido deja la imagen anterior intacta.
- [ ] "Quitar imagen" pide confirmación.
- [ ] Editar el texto de la pregunta **conserva** la imagen.

### B5 · Duplicar, ordenar y eliminar

- [ ] "Duplicar" crea una copia titulada «… (copia)» y abre su detalle.
- [ ] Con dos o más preguntas, "Ordenar" permite mover con ↑/↓ y guardar; cancelar restaura.
- [ ] Eliminar un cuestionario pide confirmación y desaparece de la biblioteca.

### B6 · Vista previa

- [ ] Recorre las preguntas en orden de juego, con imagen, temporizador y opciones con su color y forma.
- [ ] No crea sala ni PIN, y al cerrar no guarda nada.

---

## 5. Guion C · Partida completa

Este es el recorrido que hay que ensayar para la defensa.

### C1 · Abrir la sala

1. En el detalle del cuestionario, "Iniciar partida".

- [ ] Se abre `/anfitrion/sala/:pin` con un PIN de seis dígitos, grande.
- [ ] La pantalla muestra la dirección para unirse y un QR.
- [ ] El QR, escaneado con el celular, abre `/jugar`.

### C2 · Lobby

- [ ] Con cero participantes, "Comenzar" está deshabilitado y explica que falta alguien.
- [ ] Al entrar un participante, aparece su apodo en la lista.

### C3 · Unirse

1. En otra ventana incógnito, abrir `/jugar`.
2. Escribir un PIN inexistente.

- [ ] El error dice que el PIN no existe.

3. Escribir el PIN correcto y un apodo.

- [ ] Entra al lobby de espera.
- [ ] Un segundo participante con **el mismo apodo** es rechazado.
- [ ] Recargar la página del participante lo devuelve a la misma sala, sin volver a pedir el apodo.

### C4 · Comenzar

- [ ] Al pulsar "Comenzar", la pantalla del anfitrión pasa a la primera pregunta.
- [ ] El participante ve la pregunta con cuatro opciones de color y forma (triángulo, rombo, círculo, cuadrado), **nunca el texto** de las opciones.
- [ ] Un tercer participante que intenta entrar con el PIN ya comenzada la partida es rechazado.

### C5 · Responder

1. Que un participante responda.
2. Que intente responder otra vez la misma pregunta.

- [ ] La primera respuesta se acepta y pasa a "respuesta enviada".
- [ ] La segunda no se permite.
- [ ] El anfitrión ve crecer el contador de respuestas.
- [ ] Si todos responden antes del tiempo, la pregunta se cierra sola.

### C6 · Revelación

- [ ] Al cerrarse, el anfitrión ve la distribución por opción, la correcta marcada y cuántos no respondieron.
- [ ] El participante ve si acertó y cuántos puntos sumó (los puntos bajan cuanto más tarde se responde).
- [ ] El temporizador queda detenido.

### C7 · Avanzar

- [ ] "Siguiente" abre la pregunta 2 y la numeración avanza.
- [ ] El puntaje acumulado se conserva.
- [ ] Un doble clic en "Siguiente" no salta preguntas.

### C8 · Final

- [ ] En la última pregunta, "Siguiente" lleva al podio.
- [ ] El podio ordena por puntaje y aplica el desempate.
- [ ] La tabla final incluye a todos, también a quien quedó con 0 puntos.
- [ ] El participante ve su puesto y su puntaje.
- [ ] El cuestionario queda libre: se puede volver a editar.
- [ ] Ese PIN ya no acepta jugadores nuevos.

---

## 6. Guion D · Historial

- [ ] La partida recién terminada aparece en `/anfitrion/historial`, con fecha, participantes, preguntas proyectadas y motivo de cierre.
- [ ] El detalle muestra el ranking con puesto, puntaje, aciertos y tiempo promedio.
- [ ] Cada pregunta proyectada muestra su distribución; una no presentada se marca como tal y **no** muestra ceros inventados.
- [ ] "Exportar CSV" descarga `ucaboot-AAAA-MM-DD.csv`, abre bien en Excel (con acentos) y un apodo con coma queda entre comillas.
- [ ] Con otra cuenta, la misma partida responde 404 y vuelve a la lista con un aviso.
- [ ] Una partida recién cerrada no aparece si la persistencia falló: revisar `/api/health` si pasa.

---

## 7. Guion E · Resiliencia

- [ ] **Recarga del anfitrión** en medio de la partida: vuelve a la fase en curso, no al lobby.
- [ ] **Recarga del participante**: se reconecta solo y sigue en la pregunta actual.
- [ ] **Caída de red del participante** (DevTools → Network → Offline): aparece "Reconectando…" y, al volver, se reanuda la partida.
- [ ] **Participante que abandona**: los demás siguen, el anfitrión ve el conteo correcto.
- [ ] **Sala cerrada por ausencia del anfitrión**: al cerrar la pestaña del anfitrión, pasado el plazo del servidor, la sala termina y el participante ve el aviso.
- [ ] **Reinicio del backend con una sala abierta**: la sala sobrevive en Redis, pero el temporizador de la pregunta vive en el proceso. Si estaba en curso, el cierre automático de esa pregunta no ocurre. Es una limitación conocida y conviene tenerla presente en la defensa.

---

## 8. Guion F · Evidencia para el corte

Estos pasos no prueban la app: producen las capturas que el profe va a pedir.

- [ ] `/api/health` con `database: up` y `redis: up`.
- [ ] Un `401` en `/api/quizzes` sin token, y la cabecera `Access-Control-Allow-Origin` con el dominio de Vercel al pedir con `Origin`.
- [ ] Una partida jugada en producción, con su fila en el historial y el CSV descargado.
- [ ] Un run verde del workflow en `main`, y la imagen del backend publicada en GHCR.
- [ ] Una captura de los logs del backend en Render (JSON por petición, sin datos personales).
- [ ] El `.gitignore` con `.env` y el panel de variables de Render con los nombres, sin los valores.

---

## 9. Lo que hoy no se puede probar desde la interfaz

No es un defecto del guion: son huecos reales del producto a esta fecha.

| Función | Estado |
| --- | --- |
| Expulsar a un participante desde el anfitrión | Existe `host:kick` en el backend; **no hay botón** en la pantalla del anfitrión |
| Cerrar la sala desde el anfitrión | Existe `host:close`; **no hay botón** |
| Monitoreo de errores (Sentry) y uptime | No implementado; sólo logs y health |
| Kick y abandono del lado del participante | Sí: pantallas de expulsado y de abandono |

Si el profe pide demostrar la expulsión, por ahora se puede hacer desde la consola del navegador emitiendo `host:kick`, pero conviene decirlo como limitación conocida en lugar de improvisar.

---

## 10. Checklist corta para el día de la demo

- [ ] Despertar Render y confirmar `/api/health`.
- [ ] Tener dos cuentas de anfitrión listas y una partida de prueba jugada.
- [ ] Tres celulares o ventanas incógnito cargando `/jugar`.
- [ ] Un cuestionario con al menos tres preguntas, una con imagen.
- [ ] Historial con al menos una partida para mostrar el detalle y el CSV.
- [ ] Este guion abierto, con las casillas de los guiones C y D ya marcadas de la prueba anterior.
