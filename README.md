# Hookrelay

Reliable outbound webhook delivery infrastructure with retries, event replay, tenant isolation, and delivery observability.

Hookrelay accepts events from your application, fans them out to subscribed endpoints, signs each HTTP request, retries transient failures, and records delivery attempts.

## Stack
- Node.js 22 and TypeScript
- Fastify API
- PostgreSQL with Drizzle ORM
- Redis and BullMQ for delivery jobs and distributed rate limiting
- Next.js dashboard

## Architecture
```mermaid
flowchart LR
  P[Producer] -->|POST /api/events| A[Fastify API]
  A --> DB[(PostgreSQL)]
  A --> Q[(Redis / BullMQ)]
  Q --> W[Delivery worker]
  W -->|Signed HTTPS POST| E[Subscriber]
  W --> DB
  R[Reconciler] --> DB
  R --> Q
  D[Next.js dashboard] -->|Server-side API proxy| A
  A -.->|SSE| D
```

PostgreSQL is the source of truth for events and deliveries. Redis transports jobs; a reconciler re-enqueues due deliveries and recovers abandoned worker leases.

## Delivery guarantees
Delivery is **at least once**, not exactly once. A receiver may receive a duplicate if Hookrelay crashes after the receiver accepts a request but before success is persisted. Receivers should deduplicate using the event ID.

The worker atomically claims pending delivery rows. Failed deliveries use exponential backoff and eventually enter the dead-letter queue (DLQ). Only failed and DLQ deliveries can be replayed.

Webhook requests are signed with HMAC-SHA256 using the timestamp and exact serialized request body. During secret rotation, both the current and previous secret are accepted for a 24-hour grace period.

## Security controls
- API keys are stored as SHA-256 hashes and validated against a strict format.
- Signing secrets are encrypted at rest with AES-256-GCM.
- Endpoint URLs are checked for public IP addresses, including DNS results at connection time, to mitigate SSRF and DNS rebinding.
- Redirects are not followed for webhook requests.
- Unauthenticated traffic is rate-limited by source IP; authenticated traffic is rate-limited per tenant.
- Rate limiting fails closed with HTTP 503 when Redis is unavailable.
- Webhook response bodies are capped while streaming.
- Tenant ownership is checked on resource access.

## API
All API routes require `Authorization: Bearer hrk_...`, except `GET /healthz`.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/events` | Ingest an event |
| GET | `/api/events` | List recent events |
| GET | `/api/events/:id` | Read an event |
| GET / POST | `/api/endpoints` | List or create endpoints |
| PATCH / DELETE | `/api/endpoints/:id` | Update or delete an endpoint |
| POST | `/api/endpoints/:id/test` | Send a test request |
| POST | `/api/endpoints/:id/rotate-secret` | Rotate an endpoint signing secret |
| GET | `/api/deliveries` | List deliveries |
| GET | `/api/deliveries/:id` | Read a delivery and its attempts |
| POST | `/api/deliveries/:id/replay` | Replay a failed or DLQ delivery |
| POST | `/api/deliveries/bulk-replay` | Replay multiple failed or DLQ deliveries |
| GET | `/api/stats/overview` | Tenant delivery statistics for the last 24 hours |
| GET | `/api/stream` | Server-sent event stream |

Example request:
```http
POST /api/events
Authorization: Bearer hrk_<your-api-key>
Content-Type: application/json
```
```json
{
  "type": "invoice.paid",
  "payload": { "invoice_id": "inv_482", "amount": 1250, "currency": "EUR" },
  "idempotency_key": "invoice-482"
}
```
Reusing an idempotency key with a different event type or payload returns `409 IDEMPOTENCY_CONFLICT`.

## Local development
Requirements: Node.js 22+, npm, Docker, and Docker Compose.

1. Start PostgreSQL and Redis: `docker compose up -d`
2. Install dependencies: `npm ci`
3. Copy `backend/.env.example` to `backend/.env`.
4. Generate an encryption key with `openssl rand -hex 32` and set `SECRETS_KEY`. Back it up securely; losing it makes encrypted endpoint secrets unrecoverable.
5. Copy `web/.env.example` to `web/.env.local` and set `DASHBOARD_PASSWORD`.
6. Apply migrations and create a demo tenant:
   ```bash
   npm -w backend run db:migrate
   npm run seed
   ```
   The seed command prints the API key once. Store it securely and set it as `HOOKRELAY_API_KEY` in `web/.env.local`.
7. Start the API and dashboard: `npm run dev`

API: http://localhost:3001  
Dashboard: http://localhost:3000

## Configuration
| Variable | Component | Description |
| --- | --- | --- |
| `DATABASE_URL` | Backend | PostgreSQL connection string |
| `REDIS_URL` | Backend | Redis connection string |
| `PORT` | Backend | API port (default: `3001`) |
| `SECRETS_KEY` | Backend | Random encryption key; at least 32 characters |
| `RATE_LIMIT_PER_MINUTE` | Backend | Per-tenant request limit (default: `600`) |
| `IP_RATE_LIMIT_PER_MINUTE` | Backend | Invalid/missing credential limit per IP (default: `120`) |
| `MAX_SSE_CLIENTS_PER_TENANT` | Backend | Per-process SSE connection cap (default: `50`) |
| `WORKER_CONCURRENCY` | Backend | Worker concurrency, clamped to 1–20 (default: `5`) |
| `RECONCILE_INTERVAL_MS` | Backend | Delivery reconciliation interval |
| `RUN_WORKER` | Backend | Set to `false` to run a separate worker process |
| `ALLOW_PRIVATE_URLS` | Backend | Local development only; ignored in production |
| `CORS_ORIGINS` | Backend | Comma-separated allowed browser origins |
| `API_URL` | Dashboard | Backend URL, server-side only |
| `HOOKRELAY_API_KEY` | Dashboard | Tenant API key, server-side only |
| `DASHBOARD_PASSWORD` | Dashboard | Dashboard access password |

Never expose `SECRETS_KEY`, `HOOKRELAY_API_KEY`, or `DASHBOARD_PASSWORD` through client-side environment variables.

## Tests
Backend tests require PostgreSQL and Redis:
```bash
npm -w backend run build
npm -w backend run db:migrate
npm -w backend test
npm run build
```
GitHub Actions also checks migration consistency, builds the dashboard, runs backend integration tests, and exercises an end-to-end dashboard flow.

## Deployment notes
The repository includes a Render blueprint for the API. Supply managed PostgreSQL and Redis services, then configure the dashboard host with the server-only variables listed above.

The current SSE fan-out and connection tracking are held in API-process memory. For multi-instance API deployments, replace this with a shared pub/sub or streaming layer before scaling horizontally.

## Known limitations
- Delivery is at least once; consumers must handle duplicates.
- SSE broadcasts and connection caps are process-local.
- Fixed-window rate limiting can permit bursts at window boundaries.
- Replaying a delivery restarts its attempt numbering.
- There is no automated re-encryption workflow for rotating `SECRETS_KEY`; plan secret migration before changing it.

## License
MIT. See [LICENSE](LICENSE).
