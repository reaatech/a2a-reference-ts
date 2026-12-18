---

'@reaatech/a2a-reference-server': minor
'@reaatech/a2a-reference-core': minor
'@reaatech/a2a-reference-client': minor
'@reaatech/a2a-reference-mcp-bridge': minor
'@reaatech/a2a-reference-persistence': minor
'@reaatech/a2a-reference-auth': patch
'@reaatech/a2a-reference-observability': patch
'@reaatech/a2a-reference-cli': patch
---

Harden server push-notification authorization, task ownership, Host/Origin validation, request limits, and webhook delivery. Webhook responses no longer expose credentials, and delivery validates resolved addresses and pins the validated address for the connection.

Require Node.js 22.19 or later and update the supported toolchain and runtime dependencies, including Zod 4, Express 5.3, Hono 5, MCP SDK 1.32, ioredis 6, TypeScript 6, and Vitest 5.

Redact sensitive fields recursively in structured logs and remove OAuth provider response bodies and MCP tool arguments from log output. Add adapter, webhook, persistence integration, and package verification coverage.
