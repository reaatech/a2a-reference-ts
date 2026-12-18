# @reaatech/a2a-reference-cli

## 0.2.1

### Patch Changes

- [#33](https://github.com/reaatech/a2a-reference-ts/pull/33) [`1b02ead`](https://github.com/reaatech/a2a-reference-ts/commit/1b02ead090629891d7ce6b0d3d743e9f904e74f9) Thanks [@reaatech](https://github.com/reaatech)! - Harden server push-notification authorization, task ownership, Host/Origin validation, request limits, and webhook delivery. Webhook responses no longer expose credentials, and delivery validates resolved addresses and pins the validated address for the connection.

  Require Node.js 22.19 or later and update the supported toolchain and runtime dependencies, including Zod 4, Express 5.3, Hono 5, MCP SDK 1.32, ioredis 6, TypeScript 6, and Vitest 5.

  Redact sensitive fields recursively in structured logs and remove OAuth provider response bodies and MCP tool arguments from log output. Add adapter, webhook, persistence integration, and package verification coverage.

## 0.2.0

### Minor Changes

- [#18](https://github.com/reaatech/a2a-reference-ts/pull/18) [`eb1cf6d`](https://github.com/reaatech/a2a-reference-ts/commit/eb1cf6df4c3aeffa853ee6753ba6b8d02367b6c4) Thanks [@reaatech](https://github.com/reaatech)! - New package: the `a2a` scaffolding CLI generates an Express or Hono A2A agent with optional API-key/JWT auth and MCP bridge integration.
