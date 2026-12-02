# Borrador del informe · secciones de Gabriel Castellano

Borrador para el PDF del equipo. Cubre las secciones 6 (contenedores), 9 (CI/CD), 10 (configuración y seguridad) y 13 (IaC). Aporta además las filas de despliegue y secretos de la 5 y los costos de Render, Vercel y Redis de la 14, que se cierran con José. Las cifras que dependen de un panel se copian el día del PDF.

## 6. Contenedores

La aplicación se empaqueta en dos imágenes. La del backend es multi-stage: `deps` instala con `npm ci` desde el lockfile, `build` compila TypeScript y `runtime` arranca con `npm ci --omit=dev`, el `dist` compilado y las migraciones de Drizzle. La etapa `dev` reutiliza `deps` para `docker-compose.override.yml`, así el contenedor de desarrollo y el de producción comparten versiones exactas.

La razón de separar etapas es el tamaño y la superficie de ataque. La imagen final no lleva código fuente, ni TypeScript, ni las herramientas de desarrollo: solo el JavaScript compilado y las dependencias de ejecución. Eso reduce lo que hay que parchear cuando aparece un aviso de seguridad y acorta el arranque en frío, que en el plan gratuito de Render importa porque el servicio se duerme sin tráfico.

La imagen de nginx hace lo mismo con el frontend: una etapa de Node compila Vite y la etapa final copia solo `dist` sobre `nginx:alpine`. Tiene una consecuencia práctica: las variables `VITE_*` se incrustan en el build, así que cambiar `VITE_API_URL` obliga a reconstruir la imagen, no basta con reiniciar el contenedor.

`docker compose` levanta seis servicios: Postgres 17, Redis 7, Mailpit, GoTrue (Supabase Auth), el backend y nginx como única entrada en `http://localhost:8080`. Es un entorno de desarrollo completo: el correo de recuperación de contraseña cae en Mailpit en lugar de salir a Internet, y GoTrue aplica la misma política de contraseña y el mismo vencimiento de enlace de 30 minutos que la nube.

En producción solo corre el contenedor del backend, en Render. El frontend no se containeriza: Vercel compila y sirve los estáticos desde su CDN. Postgres, Auth, Storage y Redis son servicios administrados. nginx queda para local, porque en la nube cada plataforma publica su propio dominio con HTTPS.

El detalle de etapas, puertos y variables está en `docs/contenedores.md`.

## 9. CI/CD

El workflow `.github/workflows/ci.yml` corre en cada PR y en cada push a `main` y `develop`. Tiene cuatro jobs y una regla de concurrencia que cancela la corrida anterior cuando llega un push nuevo al mismo PR, para no gastar minutos en commits ya viejos.

| Job | Qué verifica |
| --- | --- |
| Backend | `npm ci`, `tsc --noEmit`, `vitest` y build: 297 pruebas |
| Frontend | `npm ci`, ESLint, `vitest run` y `tsc -b` + `vite build` |
| Dependency audit | `npm audit --omit=dev --audit-level=high` en ambos paquetes |
| Docker images | Construye la imagen `runtime` del backend y la de nginx; publica el backend en GHCR cuando el push es a `main` |

Dos decisiones de seguridad del pipeline. Primero, las acciones de terceros están fijadas por SHA de commit y no por etiqueta: una etiqueta se puede mover, un SHA no. Segundo, el token es de solo lectura (`permissions: contents: read`) y solo el job de Docker pide `packages: write`, porque publicar la imagen escribe en el registro de paquetes, no en el repositorio.

La publicación en GHCR existe para cerrar una brecha clásica: si Render reconstruye desde el repositorio, lo que corre en producción no es exactamente lo que se probó. Con la imagen publicada y etiquetada con el SHA del commit, producción puede ejecutar los mismos bytes que pasaron el CI. La imagen se publica como `ghcr.io/<owner>/ucaboot-backend:sha-<commit>` y `:latest`; en PRs y en `develop` solo se construye, para no llenar el registro de imágenes sin revisar.

La auditoría de dependencias corre en modo reporte: el paso falla y deja el resultado en el resumen de la corrida, pero el check del PR no se pone en rojo. Es deliberado. Una auditoría obligatoria con avisos abiertos deja el repositorio en rojo permanente y termina ignorada; el orden correcto es actualizar y después convertirla en puerta.

El despliegue no lo dispara el workflow. Vercel y Render tienen integración con Git: cada PR genera una vista previa y cada merge a la rama configurada publica. Hoy no hay secretos de Actions ni *deploy hooks*, así que no hay credenciales de despliegue que rotar; el costo es que el despliegue no es auditable desde el pipeline, solo desde el panel de cada plataforma.

Lo que el pipeline todavía no hace: no escanea la imagen en busca de vulnerabilidades del sistema operativo, no aplica IaC y no revierte solo si el despliegue sale mal.

## 10. Configuración y seguridad

Las credenciales viven en tres lugares y ninguno es el repositorio: `.env` está en `.gitignore` para local, el panel de Render guarda lo del backend y el de Vercel las `VITE_*` del frontend. Las variables `VITE_*` son públicas por definición, porque viajan al navegador; por eso ahí solo va la clave anónima de Supabase y nunca la de servicio.

El backend valida su configuración al arrancar con zod. Si falta una variable o tiene formato inválido, el proceso no levanta: el error aparece en el despliegue y no en la primera petición de un usuario.

Los controles están enumerados con su amenaza en `docs/seguridad.md`. Los tres que más se preguntan en la defensa:

- **Identidad.** El backend nunca ve contraseñas. Verifica el JWT de Supabase y saca el `hostId` del token, jamás del cuerpo. En los eventos de socket, el mismo criterio: el `hostId` viene del handshake y el payload solo trae el PIN.
- **Aislamiento de datos.** Toda consulta filtra por `host_id`. Un recurso de otra cuenta responde 404 y no 403, para no confirmar que existe.
- **IP real detrás del proxy.** `TRUST_PROXY_HOPS` define cuántos proxies propios agregan la IP del cliente. Si el número es menor al real, todos los clientes comparten un contador y se bloquean entre sí; si es mayor, el cliente puede escribir su propia IP en `X-Forwarded-For` y saltarse los límites.

Los límites de abuso son 300 peticiones por minuto por IP en `/api`, 10 salas por minuto por anfitrión y 30 PIN fallidos cada 10 minutos por IP. Los cuerpos están acotados: 32 KB de JSON, 2 MB de imagen y 16 KB de mensaje de socket. Todo cuerpo REST y todo evento de socket pasa por zod antes de llegar al servicio.

Los límites tienen una limitación conocida y documentada: los contadores viven en la memoria de cada instancia. Con una instancia son exactos; con varias, el límite efectivo se multiplica por la cantidad de instancias, y un reinicio los pone en cero. La solución es la misma que la del estado de las salas: llevarlos a Redis con `INCR` y `EXPIRE`. Hoy Redis no está conectado, y esa es la deuda técnica más grande del corte.

En dependencias, la política es la del pipeline: `npm audit --omit=dev` en cada PR, hoy sin avisos en producción en ninguno de los dos paquetes, y actualización dentro de los rangos declarados antes de convertir la auditoría en obligatoria.

## 13. IaC

No está implementado. Es el ítem bonus y la decisión fue consciente.

Lo que hoy ya es declarativo: los dos `Dockerfile`, el `docker-compose.yml`, las migraciones de Drizzle y el workflow de CI. Reconstruir el entorno local no depende de memoria de nadie: `docker compose up --build` levanta las seis piezas.

Lo que falta para IaC completo son cuatro proveedores distintos —Render, Supabase, Vercel y Upstash— con sus *tokens* y un backend de estado remoto con bloqueo. Hacerlo a medias es peor que no hacerlo: un `terraform.tfstate` con credenciales en el repositorio es exactamente el incidente que la sección de seguridad dice evitar, y un estado local se desincroniza en cuanto alguien toca un panel.

La comparación honesta es esta: los cuatro servicios se configuraron una vez y cambian poco. El valor del bonus no está en el archivo `.tf`, está en poder explicar qué ganaría el equipo. Lo que ganaría: reproducir el entorno desde cero, revisar los cambios de infraestructura en un PR y detectar configuración manual que nadie documentó. Lo que costaría: cuatro credenciales más que custodiar y un estado que mantener.

Queda como trabajo futuro, con esa justificación escrita en lugar de un esqueleto que no se ejecutó nunca.
