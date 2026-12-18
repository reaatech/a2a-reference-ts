# @reaatech/a2a-reference-server

A2A server framework with Express 5 and Hono adapters.

## Quick Start

```ts
import { createA2AExpressApp } from '@reaatech/a2a-reference-server';

const app = createA2AExpressApp({
  agentCard: {
    /* ... */
  },
  executor: {
    async execute(context, eventBus) {
      /* your logic */
    },
  },
});

app.listen(3000);
```

## Features

### Dual Adapters

```ts
// Express
const app = createA2AExpressApp({ agentCard, executor });

// Hono (edge-compatible)
const app = createA2AHonoApp({ agentCard, executor });
```

### Adapter Request Security

Both adapters enforce an exact Host allowlist, a deny-by-default browser Origin allowlist, and a 1 MiB request-body limit:

```ts
const app = createA2AExpressApp({
  agentCard,
  executor,
  allowedHosts: ['agent.example.com'],
  allowedOrigins: ['https://app.example.com'],
});
```

`allowedHosts` defaults to `localhost`, `127.0.0.1`, and `[::1]`. Entries without a port allow that hostname on any port; entries with a port require an exact port match. Supplying the option replaces the defaults. `allowedOrigins` defaults to an empty list and compares complete HTTP(S) origins, including scheme, hostname, and port. Requests without `Origin` are allowed. Disallowed Host or Origin values receive `403 Forbidden`; oversized bodies receive `413 Request Entity Too Large`.

### Health Checks

```ts
const app = createA2AExpressApp({
  agentCard,
  executor,
  healthChecks: [{ name: 'db', check: async () => ({ status: 'ok' }) }],
});
// GET /healthz, GET /readyz
```

### Rate Limiting

Express routes allow 100 requests per client IP per minute by default, before authentication. A custom `RateLimiter` adds another limit:

```ts
import { RateLimiter } from '@reaatech/a2a-reference-server';

const app = createA2AExpressApp({
  agentCard,
  executor,
  rateLimiter: new RateLimiter({ windowMs: 60_000, maxRequests: 100 }),
});
```

### Push Notifications

```ts
import { PushNotificationManager } from '@reaatech/a2a-reference-server';

const app = createA2AExpressApp({
  agentCard: { ...agentCard, capabilities: { pushNotifications: true } },
  executor,
  authStrategy, // must return an authenticated, non-empty principal
  pushNotificationManager: new PushNotificationManager({ maxRetries: 3 }),
});
```

Every `tasks/pushNotification/set`, `get`, `list`, and `delete` call requires an authenticated principal who owns the task. Get and list responses include only `id`, `taskId`, and `url`; tokens and authentication credentials are omitted.

Webhook URLs must use HTTP(S), must not contain credentials, and are restricted to public IP addresses by default. Every delivery attempt resolves DNS again, rejects the hostname if any resolved address is non-public, and pins the connection to a validated address. Redirects are rejected. For a deliberate private-network integration, construct the manager with `allowPrivateNetwork: true`; this explicitly disables the public-address restriction.

Delivery logs sanitize URL credentials, query strings, and fragments and do not include response bodies. Use the observability logger's field redaction for other application logs, and keep secrets out of log message strings.

### Extended Agent Card

```ts
const app = createA2AExpressApp({
  agentCard,
  executor,
  extendedAgentCard: { customData: '...' },
});
// GET /.well-known/agent-card/extended
// RPC: tasks/extendedAgentCard
```

### SSE via Redis Pub/Sub

```ts
import { RedisSseCoordinator } from '@reaatech/a2a-reference-server';
import { Redis } from 'ioredis';

const coordinator = new RedisSseCoordinator({
  redis: new Redis(),
  connectOnInit: true, // auto-connects
});
```

### Auth Integration

```ts
const app = createA2AExpressApp({
  agentCard,
  executor,
  authStrategy: new JwtStrategy({ jwksUri: 'https://auth.example.com/jwks' }),
});
```

## Server Options

| Option                    | Type                      | Default                           | Description                                                                                 |
| ------------------------- | ------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------- |
| `agentCard`               | `AgentCard`               | required                          | Agent discovery metadata                                                                    |
| `executor`                | `AgentExecutor`           | required                          | Your agent logic                                                                            |
| `taskStore`               | `TaskStore`               | `InMemoryTaskStore`               | Task persistence                                                                            |
| `authStrategy`            | `AuthStrategy`            | none                              | Authentication                                                                              |
| `rateLimiter`             | `RateLimiter`             | none                              | Additional request rate limit (100 requests/minute applies by default)                      |
| `extendedAgentCard`       | `Record<string, unknown>` | none                              | Extended metadata                                                                           |
| `pushNotificationManager` | `PushNotificationManager` | auto                              | Webhook delivery                                                                            |
| `healthChecks`            | `HealthCheck[]`           | none                              | Custom health probes                                                                        |
| `version`                 | `string`                  | agentCard.version                 | Version for health endpoint                                                                 |
| `trustProxyHeaders`       | `boolean`                 | `false`                           | Derive the rate-limit client IP from `X-Forwarded-For` (only enable behind a trusted proxy) |
| `allowedHosts`            | `string[]`                | `localhost`, `127.0.0.1`, `[::1]` | Exact Host allowlist; replaces the defaults when provided                                   |
| `allowedOrigins`          | `string[]`                | `[]`                              | Exact HTTP(S) Origin allowlist for requests that include Origin                             |

## Endpoints

| Method | Path                               | Description           |
| ------ | ---------------------------------- | --------------------- |
| GET    | `/.well-known/agent.json`          | Agent Card            |
| GET    | `/.well-known/agent-card`          | Agent Card            |
| GET    | `/.well-known/agent-card/extended` | Extended Agent Card   |
| GET    | `/healthz`                         | Health check          |
| GET    | `/readyz`                          | Readiness check       |
| POST   | `/`                                | JSON-RPC 2.0 endpoint |
| POST   | `/tasks/sendSubscribe`             | SSE streaming         |
| GET    | `/tasks/:taskId/subscribe`         | SSE subscription      |
