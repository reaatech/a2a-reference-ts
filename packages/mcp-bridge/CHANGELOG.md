# @reaatech/a2a-reference-mcp-bridge

## 0.2.0

### Minor Changes

- [#33](https://github.com/reaatech/a2a-reference-ts/pull/33) [`1b02ead`](https://github.com/reaatech/a2a-reference-ts/commit/1b02ead090629891d7ce6b0d3d743e9f904e74f9) Thanks [@reaatech](https://github.com/reaatech)! - Harden server push-notification authorization, task ownership, Host/Origin validation, request limits, and webhook delivery. Webhook responses no longer expose credentials, and delivery validates resolved addresses and pins the validated address for the connection.

  Require Node.js 22.19 or later and update the supported toolchain and runtime dependencies, including Zod 4, Express 5.3, Hono 5, MCP SDK 1.32, ioredis 6, TypeScript 6, and Vitest 5.

  Redact sensitive fields recursively in structured logs and remove OAuth provider response bodies and MCP tool arguments from log output. Add adapter, webhook, persistence integration, and package verification coverage.

### Patch Changes

- Updated dependencies [[`1b02ead`](https://github.com/reaatech/a2a-reference-ts/commit/1b02ead090629891d7ce6b0d3d743e9f904e74f9)]:
  - @reaatech/a2a-reference-core@0.3.0
  - @reaatech/a2a-reference-client@0.2.0
  - @reaatech/a2a-reference-observability@0.2.1

## 0.1.2

### Patch Changes

- [#16](https://github.com/reaatech/a2a-reference-ts/pull/16) [`336fc6e`](https://github.com/reaatech/a2a-reference-ts/commit/336fc6e142d8b62ab7bc84e76552818c24f0104b) Thanks [@reaatech](https://github.com/reaatech)! - Fix: CI failing on main: All Checks Passed, Code Format, Lint (+2)

  Closes [#15](https://github.com/reaatech/a2a-reference-ts/issues/15)

- Updated dependencies [[`336fc6e`](https://github.com/reaatech/a2a-reference-ts/commit/336fc6e142d8b62ab7bc84e76552818c24f0104b), [`eb1cf6d`](https://github.com/reaatech/a2a-reference-ts/commit/eb1cf6df4c3aeffa853ee6753ba6b8d02367b6c4), [`eb1cf6d`](https://github.com/reaatech/a2a-reference-ts/commit/eb1cf6df4c3aeffa853ee6753ba6b8d02367b6c4)]:
  - @reaatech/a2a-reference-client@0.1.1
  - @reaatech/a2a-reference-observability@0.2.0
  - @reaatech/a2a-reference-core@0.2.0

## 0.1.1

### Patch Changes

- Updated dependencies [[`0f715bf`](https://github.com/reaatech/a2a-reference-ts/commit/0f715bf607c1334d92b935f5b0404f3744b893e3)]:
  - @reaatech/a2a-reference-observability@0.1.1
  - @reaatech/a2a-reference-client@0.1.0
