# Deployment Guide

## Docker Compose

Set a strong Grafana administrator password before starting the stack. `GRAFANA_ADMIN_PASSWORD` is required and has no default.

```bash
cd docker
export GRAFANA_ADMIN_PASSWORD='replace-with-a-strong-password'
docker compose up --build
```

All published ports are bound to `127.0.0.1` on the host:

- `hello-agent` — Example A2A agent at `http://127.0.0.1:3000`
- `redis` — Task store backend on port 6379
- `prometheus` — Metrics scraping at `http://127.0.0.1:9090`
- `grafana` — Metrics dashboards at `http://127.0.0.1:3001`

The Compose configuration binds the agent to `0.0.0.0` inside its container, sets `ALLOW_REMOTE_ACCESS=true`, and explicitly allows the `localhost`, `127.0.0.1`, and `[::1]` Host headers. The host-side port mapping keeps the service on loopback.

## Environment Variables

| Variable                 | Default                     | Description                                                                                |
| ------------------------ | --------------------------- | ------------------------------------------------------------------------------------------ |
| `NODE_ENV`               | `development`               | Runtime environment                                                                        |
| `PORT`                   | `3000`                      | HTTP server port                                                                           |
| `HOST`                   | `127.0.0.1`                 | Hello-agent listen address                                                                 |
| `ALLOW_REMOTE_ACCESS`    | `false`                     | Required as `true` for a non-loopback hello-agent `HOST`                                   |
| `ALLOWED_HOSTS`          | `localhost,127.0.0.1,[::1]` | Comma-separated adapter Host allowlist; required explicitly for wildcard hello-agent hosts |
| `ALLOWED_ORIGINS`        | empty                       | Comma-separated exact browser origins allowed by the adapter                               |
| `LOG_LEVEL`              | `info`                      | Pino log level                                                                             |
| `REDIS_URL`              | —                           | Redis connection string                                                                    |
| `DATABASE_URL`           | —                           | PostgreSQL connection string                                                               |
| `JWKS_URI`               | —                           | JWKS endpoint for JWT validation                                                           |
| `API_KEYS`               | —                           | Comma-separated API keys                                                                   |
| `GRAFANA_ADMIN_PASSWORD` | required by Compose         | Grafana administrator password; no default                                                 |

## Server Options

### Adapter Request Security

Express and Hono apply the same request protections:

- `allowedHosts` is an exact Host allowlist. Its default entries are `localhost`, `127.0.0.1`, and `[::1]`. Hostnames are matched case-insensitively; an entry without a port accepts that hostname on any port, while an entry with a port requires that port. Malformed or unlisted Host headers receive `403 Forbidden`. Setting `allowedHosts` replaces the defaults.
- `allowedOrigins` is a deny-by-default allowlist for requests with an `Origin` header. Each entry must match the complete normalized HTTP(S) origin, including scheme, hostname, and port. The default empty list rejects every request that supplies an `Origin` header; requests without one remain allowed.
- Request bodies are limited to 1 MiB (1,048,576 bytes). Oversized bodies receive `413 Request Entity Too Large` with a JSON error.

```ts
const app = createA2AExpressApp({
  agentCard,
  executor,
  allowedHosts: ['agent.example.com'],
  allowedOrigins: ['https://app.example.com'],
});
```

The hello-agent example passes `ALLOWED_HOSTS` and `ALLOWED_ORIGINS` to these options. It listens on `127.0.0.1` by default; non-loopback listening requires `ALLOW_REMOTE_ACCESS=true`, and wildcard listening additionally requires a non-empty `ALLOWED_HOSTS`.

### Health Checks

Both Express and Hono adapters expose `/healthz` and `/readyz` endpoints:

```ts
const app = createA2AExpressApp({
  agentCard,
  executor,
  healthChecks: [
    {
      name: 'external-api',
      check: async () => {
        const ok = await pingExternalService();
        return { status: ok ? 'ok' : 'degraded' };
      },
    },
  ],
});
```

- `/healthz` — Returns overall health status: `ok` (200), `degraded` (200), or `unhealthy` (503)
- `/readyz` — Returns `ok` (200) or `unhealthy` (503) for readiness probes

### Rate Limiting

Express routes allow 100 requests per client IP per minute by default, before authentication. A custom `RateLimiter` adds another limit:

```ts
import { RateLimiter } from '@reaatech/a2a-reference-server';

const app = createA2AExpressApp({
  agentCard,
  executor,
  rateLimiter: new RateLimiter({
    windowMs: 60_000, // 1 minute window
    maxRequests: 100, // 100 requests per window
  }),
});
```

Rate-limited requests receive a `429 Too Many Requests` response with a `Retry-After` header (seconds) and an `X-RateLimit-Remaining` header.

By default the client IP is taken from the socket peer address. When running behind a trusted load balancer or reverse proxy, set `trustProxyHeaders: true` so the limiter keys off `X-Forwarded-For` instead:

```ts
const app = createA2AExpressApp({
  agentCard,
  executor,
  rateLimiter: new RateLimiter({ windowMs: 60_000, maxRequests: 100 }),
  trustProxyHeaders: true, // only enable behind a proxy that overwrites X-Forwarded-For
});
```

Do not enable this when the server is directly reachable — clients could spoof the header to evade or poison rate limits.

### Push Notifications

Enable push notification webhooks by setting `capabilities.pushNotifications: true` in your Agent Card:

```ts
const agentCard = {
  capabilities: { pushNotifications: true },
  // ...
};
```

Clients can register webhook URLs via `tasks/pushNotification/set` to receive task status and artifact updates as HTTP POST requests. Every `set`, `get`, `list`, and `delete` operation requires an authenticated principal and ownership of the target task. Enabling the Agent Card capability alone is insufficient: configure an `authStrategy` that returns `authenticated: true` and a non-empty `principal`.

`get` and `list` responses contain only `id`, `taskId`, and `url`. They omit bearer tokens, API-key credentials, and other authentication settings.

Webhook URLs must use HTTP(S) and cannot contain URL credentials. Delivery is restricted to public IP addresses by default. Each attempt performs a fresh DNS resolution, checks every resolved address, and pins the connection to a validated address so the connection uses the address that passed validation. Redirects are rejected. Private-network delivery requires an explicit opt-in:

```ts
const pushNotificationManager = new PushNotificationManager({
  allowPrivateNetwork: true,
});
```

Use this option only for an intentional private-network integration; it disables the public-address restriction.

### Credential-Safe Logging

Loggers created with `createLogger` recursively redact sensitive structured fields, including passwords, authorization values, tokens, API keys, credentials, and client secrets. Keep secrets out of log message strings and custom serializers. Push notification delivery logs also remove URL credentials, query strings, and fragments, and omit response bodies.

### Extended Agent Card

Serve additional agent metadata at `/.well-known/agent-card/extended`:

```ts
const app = createA2AExpressApp({
  agentCard,
  executor,
  extendedAgentCard: {
    description: 'Extended capabilities for this agent',
    supportedFeatures: ['batch-processing', 'custom-schemas'],
  },
});
```

Can also be queried via the `tasks/extendedAgentCard` JSON-RPC method.

## Task Stores

The server supports multiple persistence backends:

| Store                 | Use Case                                      |
| --------------------- | --------------------------------------------- |
| `InMemoryTaskStore`   | Development and testing                       |
| `FileSystemTaskStore` | Single-instance production (persists to JSON) |
| `RedisTaskStore`      | Multi-instance production with Redis          |
| `PostgresTaskStore`   | Audit-heavy deployments with SQL              |

```ts
import { PostgresTaskStore } from '@reaatech/a2a-reference-persistence';
import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const taskStore = new PostgresTaskStore({ pool });
await taskStore.initialize();
```

## SSE with Redis Pub/Sub

For horizontal scaling with SSE streaming, use `RedisSseCoordinator` to broadcast events across instances:

```ts
import { RedisSseCoordinator } from '@reaatech/a2a-reference-server';
import { Redis } from 'ioredis';

const redis = new Redis(process.env.REDIS_URL);
const coordinator = new RedisSseCoordinator({ redis });
await coordinator.connect();
```

## Kubernetes

> **Coming soon.**
>
> A Helm chart and sample K8s manifests will be added in a future release.

## Edge Deployment

See [edge-deployment.md](./edge-deployment.md) for deployment guides for Cloudflare Workers, Deno Deploy, and Bun.
