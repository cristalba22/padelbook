# API del piloto en Cloudflare

La web pública `padelbook.crisalbavideografo.workers.dev` sirve los mismos archivos del frontend que antes del cambio. Sus rutas `/api` usan el service binding `EDGE_API` hacia `padelbook-pilot-edge-api`. La API ejecuta Express en un Durable Object y conecta a la base `padelbook_club_piloto` de MongoDB Atlas. Render Free queda disponible para una reversión.

El usuario de Atlas `padelbook_api` tiene `readWrite` solo sobre `padelbook_club_piloto`. En Cloudflare, `MONGODB_URI`, `JWT_SECRET`, `API_PROXY_SECRET`, `RESEND_API_KEY`, `PASSWORD_RESET_FROM` y `PASSWORD_RESET_REPLY_TO` son secretos del Worker de API. No se guardan en Git ni en variables `VITE_`. El Worker de frontend conserva su secreto de proxy. La API directa rechaza las rutas de negocio sin `X-PadelBook-Proxy`.

## Verificación realizada

- `/`, `/booking`, `/api/health`, `/api/courts`, `/api/availability`, `/api/teachers`, `/api/blocks`, `/api/tournaments` y `/api/settings` respondieron desde el dominio público. `/api/auth/me` rechazó correctamente la petición anónima.
- La agenda mostró tres canchas, horarios futuros entre 09:00 y 22:00, precio para 1:30 h y el paso de acceso antes de confirmar. El correo de recuperación llegó a una cuenta propia.
- Se revisaron home y reserva en un ancho móvil de 390 px, sin desborde horizontal. Torneos, Comunidad y Mis turnos cargaron sin errores de consola en el recorrido anónimo.
- Las 21 pruebas locales pasaron y `npm audit --omit=dev` informó cero vulnerabilidades conocidas. Las seis ejecuciones recientes del control de salud de GitHub terminaron correctamente al revisar el historial.

No se creó una reserva de prueba en la base del piloto: faltan credenciales de una cuenta de prueba productiva para recorrer el panel y confirmar una reserva sin tocar datos de un jugador real. El ensayo de concurrencia 201/409 y la cancelación se completaron en staging multiclub, con otra base.

## Despliegue y reversión

Desde un checkout con el frontend compilado y los secretos ya configurados:

```sh
npx wrangler deploy --config wrangler.pilot-edge.jsonc --keep-vars
npx wrangler deploy --config wrangler.pilot-cutover.jsonc --keep-vars
```

Si la API de Cloudflare falla, volver el frontend a Render con `npx wrangler deploy --config wrangler.jsonc --keep-vars`. Verificar `/api/health` y `/api/courts` después de cada cambio. No restaurar MongoDB para revertir el servidor: ambos apuntan a la misma base del piloto.

Workers y Atlas siguen en planes gratuitos con límites de uso. Eliminar el arranque de Render Free no equivale a prometer latencia constante ante fallas de red, límites de cuota o interrupciones de Atlas.
