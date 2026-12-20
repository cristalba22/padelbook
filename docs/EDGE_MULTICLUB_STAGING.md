# API multiclub en Cloudflare: ensayo de staging

El frontend `padelbook-staging` llama por *service binding* a `padelbook-multiclub-edge-staging`. La API corre en un Durable Object y utiliza exclusivamente `padelbook_multiclub_staging` en Atlas. `padelbook-api` y la página pública continúan en Render.

Las credenciales de staging (`MONGODB_URI`, `JWT_SECRET`, `API_PROXY_SECRET`) están en Cloudflare como secretos, no en Git. `MONGODB_DB_NAME` y `PADELBOOK_OPERATING_MODE` están fijados en `wrangler.multiclub-edge-staging.jsonc`. El frontend conserva Render staging como origen de respaldo de configuración si se elimina el binding; no reintenta operaciones fallidas sobre otra API.

## Verificación del 20/12/2026

- Worker de API: despliegue correcto; arranque informado por Cloudflare de 110–168 ms.
- Primer `/api/health` tras el despliegue inicial: 6,7 s; tres llamadas siguientes: 171–293 ms.
- Se retiró la auditoría completa de datos del camino de reconexión del Durable Object y se verifican los índices en paralelo. Primera medición tras ese cambio: 737 ms.
- Una medición posterior, tras más de tres minutos sin solicitudes, respondió en 354 ms. Aún no es una garantía de latencia para todas las reactivaciones o regiones.
- Frontend staging con binding interno: `/api/health` 200, MongoDB conectado, 284–288 ms en llamadas calientes.
- Canchas y disponibilidad: 200 en Centro, Norte y Villa Allende, 500–670 ms por sede.
- UI de agenda de Centro abrió y mostró cancha y horarios disponibles.
- Dos cuentas QA nuevas intentaron reservar simultáneamente la misma franja de Centro: respuestas 201 y 409. La reserva creada se canceló con 200. El acceso de la cuenta a sedes de la otra organización devolvió 404; la cancha pública de Villa Allende respondió 200.
- La URL directa de la API devolvió 404 al pedir canchas sin `X-PadelBook-Proxy`.
- Suite local: 32 pruebas aprobadas. `npm audit fix` dejó 0 avisos en el lockfile usado por esta rama.

## Antes de mover producción

Falta repetir la medición tras inactividad, probar inicio de sesión y permisos con las cuentas de propietario/recepción de staging, y validar notificaciones y recuperación de contraseña. Las dos cuentas QA creadas por el ensayo permanecen en la base de staging con correos `@qa.invalid`; no tienen permisos de administración. El ensayo de concurrencia canceló su reserva.

La auditoría completa de datos e índices sigue disponible en la migración y en el arranque Node de Render. El Durable Object verifica los índices al reconectarse; no escanea todas las reservas y actividades en cada reactivación. Si se cambia la estructura de la base, ejecutar la auditoría completa antes del despliegue.
