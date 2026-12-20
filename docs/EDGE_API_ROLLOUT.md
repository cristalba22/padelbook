# API sin suspensión: validación antes del cambio

Render Free suspende la API tras un período sin tráfico. El Worker actual sirve el frontend, pero espera esa API para consultar la agenda. La alternativa sin cargo recurrente es ejecutar la API en un Durable Object de Cloudflare y conservar MongoDB Atlas. El código de `cloudflare/edge-api.js` es una prueba aislada; **la página pública continúa usando Render**.

## Condiciones para activar la API de Cloudflare

1. Configurar en el Worker las variables `NODE_ENV=production`, `CLIENT_ORIGIN`, `PUBLIC_APP_ORIGIN` y `MONGODB_DB_NAME` del frontend y base de staging. El nombre de base en el archivo de staging es `padelbook_edge_staging` para evitar que el valor por defecto apunte a producción. Cargar como **secretos**, nunca en Git, `MONGODB_URI` (usuario limitado a la base de staging), `JWT_SECRET` y `API_PROXY_SECRET`. Configurar también `RESEND_API_KEY` y `PASSWORD_RESET_FROM` si se prueba recuperación de contraseña.
2. Confirmar que la base de staging ya tiene sus índices y migraciones. El Durable Object solo conecta; no ejecuta `seedDatabase` ni migraciones por cada reactivación.
3. En staging, comprobar disponibilidad, registro, inicio/cierre de sesión, recuperación de contraseña, reserva, cancelación, bloqueo simultáneo desde recepción y rechazo de dos reservas para la misma franja. Comprobar también que una petición directa al Worker sin `X-PadelBook-Proxy` sea rechazada.
4. Medir la primera carga tras inactividad, una carga caliente y los tiempos de lectura/escritura. Revisar errores de CPU y conexiones Atlas. La prueba de arranque sin MongoDB dio 117 ms, pero **no valida** todavía estas operaciones.
5. Solo después, agregar un service binding desde el Worker del frontend a la API y hacer el cambio con rollback a Render. No copiar credenciales de producción a staging.

El plan Workers Free tiene límites de solicitudes y CPU. Si la API o Atlas superan esos límites, no se puede prometer latencia inmediata y cero costo con esta arquitectura. No utilizar pings periódicos a Render como sustituto de una API siempre activa.

## Piloto actual

El Worker de producción propuesto es `padelbook-pilot-edge-api` (`wrangler.pilot-edge.jsonc`) y apunta exclusivamente a `padelbook_club_piloto`. El frontend usaría `wrangler.pilot-cutover.jsonc` con un binding interno `EDGE_API`; la configuración habitual `wrangler.jsonc` conserva Render. La API directa requiere `X-PadelBook-Proxy` para las rutas de negocio.

En staging **multiclub**, que tiene su propia base y su propio código, se validó el mismo patrón de Workers: conexión a Atlas, tres sedes, doble reserva concurrente con respuestas 201/409 y cancelación. Esa prueba no sustituye una verificación de lectura, inicio de sesión y agenda sobre la base del piloto. La página pública no debe cambiar de backend hasta completarla. Guardar en Cloudflare como secretos `MONGODB_URI`, `JWT_SECRET` y `API_PROXY_SECRET` **de producción** únicamente tras autorización específica; no publicarlos en Git ni en logs.
