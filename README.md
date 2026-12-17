# tracking-notifier

Microservicio que recibe los cambios de estado de guías de envío, los guarda por cliente (*tenant*) y notifica a cada uno mediante un webhook.

**Stack:** Node.js 22, NestJS 11, TypeScript y PostgreSQL 17.

## Cómo correrlo

Solo necesitas Docker:

```bash
docker compose up --build
```

Levanta la API en `http://localhost:3000`, la base de datos y un webhook de prueba que imprime lo que recibe. La documentación interactiva (OpenAPI) está en **http://localhost:3000/docs**.

No hace falta configurar nada. Para cambiar algún valor, copia `.env.example` a `.env`.

### Ver la base de datos

Conéctate con DBeaver, pgAdmin u otro cliente SQL. Los datos son ficticios y el puerto solo es accesible desde tu máquina:

| Host | Puerto | Base de datos | Usuario | Contraseña |
|---|---|---|---|---|
| `localhost` | `5433` | `tracking` | `tracking` | `tracking` |

O sin instalar nada: `docker compose exec db psql -U tracking -d tracking`.

## Cómo probarlo

### Pruebas automáticas

```bash
npm ci
npm test
```

Requiere Node.js 22 y Docker en ejecución, porque las pruebas de integración levantan su propio PostgreSQL con Testcontainers. Para ejecutar solo las unitarias, sin Docker: `npm run test:unit`.

### Prueba manual

```bash
# 1. Configurar el webhook del tenant
curl -X PUT http://localhost:3000/v1/webhook \
  -H 'X-Tenant-Id: acme' -H 'Content-Type: application/json' \
  -d '{"url": "http://webhook-mock:4000/"}'

# 2. Registrar un evento (repetirlo devuelve 200 y no vuelve a notificar)
curl -X POST http://localhost:3000/v1/shipments/G1/events \
  -H 'X-Tenant-Id: acme' -H 'Content-Type: application/json' \
  -d '{"eventId": "3f0c1b52-8c1e-4b8e-9a52-0d6f1c8a7e11", "estado": "EN_RUTA", "fechaEvento": "2026-01-15T10:30:00-05:00"}'

# 3. Consultar el historial
curl http://localhost:3000/v1/shipments/G1 -H 'X-Tenant-Id: acme'

# 4. Ver lo que recibió el cliente
docker compose logs webhook-mock
```

Para simular un cliente caído, con reintentos más cortos (unos 90 segundos en total):

```bash
WEBHOOK_MOCK_STATUS=500 RETRY_BASE_DELAY_MS=1000 docker compose up -d
```

Después de registrar un evento, `GET /v1/notifications?status=FAILED` muestra la notificación fallida. Con `WEBHOOK_MOCK_STATUS=0` el cliente nunca responde.

## API

Todas las rutas `/v1` exigen la cabecera `X-Tenant-Id`.

| Ruta | Qué hace | Respuestas |
|---|---|---|
| `POST /v1/shipments/:trackingNumber/events` | Registra un evento | 201 nuevo, 200 repetido, 400, 409 |
| `GET /v1/shipments/:trackingNumber` | Estado actual e historial | 200, 400, 404 |
| `PUT /v1/webhook` | Configura la URL y devuelve el secreto de firma | 200, 400 |
| `GET /v1/notifications?status=FAILED` | Consulta notificaciones | 200, 400 |
| `GET /health` | Estado del servicio y la base | 200, 503 |
| `GET /metrics` | Métricas en formato Prometheus | 200 |

Todos los errores usan el mismo formato:

```json
{ "error": { "code": "INVALID_TRANSITION", "message": "...", "details": [], "requestId": "..." } }
```

### Verificar la firma

Cada notificación incluye `X-Timestamp` y `X-Signature`. El cliente calcula el HMAC-SHA256 de `<X-Timestamp>.<cuerpo sin modificar>` con su secreto, le antepone `sha256=` y lo compara con `X-Signature`. Conviene rechazar marcas de tiempo antiguas.

### Métricas

Se generan con OpenTelemetry:

- `webhook_delivery_duration_seconds`: duración y cantidad de envíos, por resultado (`success` o `failure`).
- `notifications_unsent`: notificaciones pendientes (`PENDING`) y fallidas definitivamente (`FAILED`).

No se separan por tenant para no multiplicar las series. En producción, `/metrics` no debería publicarse a través del API Gateway.

## Arquitectura

```
src/
  domain/          Reglas de negocio, sin dependencias externas
  application/
    ports/         Interfaces que la aplicación necesita
    use-cases/     Un caso de uso por clase
  infrastructure/  Adaptadores: HTTP, PostgreSQL, webhook, worker, métricas y configuración
  app.module.ts    Único lugar que conecta puertos con adaptadores
```

Las dependencias apuntan hacia el dominio. ESLint lo hace cumplir: `domain` y `application` no pueden importar NestJS, `pg` ni la capa de infraestructura.

## Decisiones

- **Outbox transaccional en PostgreSQL.** Es la decisión más importante: [ADR 001](docs/adr-001.md).
- **SQL explícito en lugar de un ORM.** Los bloqueos (`FOR UPDATE`, `SKIP LOCKED`) son el centro de la solución y conviene que se vean.
- **La idempotencia se comprueba antes que la transición.** Así, reenviar el evento que cerró la guía responde 200 y no 409.
- **Reintentos con espera de 5, 20, 80 y 320 segundos**, más hasta un 20 % aleatorio para no golpear al cliente con todos a la vez. Solo una respuesta 2xx cuenta como éxito, y no se siguen redirecciones.
- **Un secreto de firma por tenant, derivado de una clave maestra.** No se guardan secretos en la base. A cambio, rotar la clave afecta a todos los tenants.
- **Protección contra SSRF.** El webhook no puede apuntar a redes privadas, salvo que se habilite para desarrollo.
- **Logs con una lista cerrada de campos.** Nunca incluyen cuerpos, cabeceras, la observación ni la URL del webhook.
- **Código en inglés.** Solo quedan en español los nombres que fija el enunciado: `estado`, `fechaEvento`, `observacion` y los estados.

## Supuestos

- Los estados son los cuatro del enunciado. El primer evento crea la guía y no tiene que ser `CREADA`.
- Solo se prohíbe salir de `ENTREGADA` o `DEVUELTA`. Las demás transiciones son válidas, incluso repetir un estado.
- Un evento atrasado, según `fechaEvento`, entra al historial y se notifica, pero no hace retroceder el estado actual. Un estado final siempre se aplica.
- `fechaEvento` exige zona horaria y admite hasta 5 minutos en el futuro, por posibles desfases de reloj.
- Un `eventId` repetido con datos distintos es un error (409), no un duplicado.
- El `eventId` es único por tenant, y dos tenants pueden usar el mismo número de guía.
- Si el tenant no tiene webhook, la notificación espera sin gastar intentos y sale cuando lo configura.
- La URL se lee al enviar, así que corregirla beneficia a los reintentos pendientes.
- La observación sí se guarda y se envía al cliente, porque forma parte del evento.

## Limitaciones conocidas

- La entrega es al menos una vez y sin orden garantizado. El cliente debe descartar repetidos por `eventId` y ordenar por `fechaEvento`.
- La protección contra SSRF revisa la URL, pero no a qué IP resuelve su dominio.
- Un tenant con muchos envíos lentos puede retrasar a los demás, porque comparten lote.

## Qué haría con más tiempo

1. Endpoint para reenviar una notificación fallida.
2. Trazas distribuidas, y alertas cuando crezcan las notificaciones pendientes o fallidas.
3. Límite de envíos simultáneos por tenant, y pausa automática a los que fallan de forma continua.
4. Validar la IP resuelta al enviar y exigir HTTPS en producción.
5. Rotación del secreto por tenant, con un período en que ambos sean válidos.
6. Limpieza o particionado de eventos y notificaciones antiguas.
7. Separar el worker en su propio proceso para escalarlo de forma independiente.

## Uso de IA

Usé **Claude Code** (modelo Claude Opus 5.5) como asistente durante el desarrollo. Las decisiones las fuimos tomando en conjunto: definí el stack, el alcance y los criterios de código, y contrasté con la IA las alternativas de diseño.

La utilicé para:

- Analizar el enunciado y planificar el trabajo por pasos.
- Apoyar la escritura del código y de las pruebas.
- Ayudarme a redactar este README y el ADR.

Además de las pruebas automáticas, probé la API manualmente.
