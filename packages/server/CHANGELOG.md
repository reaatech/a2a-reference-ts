# @reaatech/a2a-reference-server

## 0.3.1

### Patch Changes

- [#39](https://github.com/reaatech/a2a-reference-ts/pull/39) [`476fc11`](https://github.com/reaatech/a2a-reference-ts/commit/476fc11d16f4c903d47640925e444ce5af187343) Thanks [@reaatech](https://github.com/reaatech)! - Rate-limit all Express routes by default before authentication, with support for an additional custom rate limiter.

## 0.3.0

### Minor Changes

- [#33](https://github.com/reaatech/a2a-reference-ts/pull/33) [`1b02ead`](https://github.com/reaatech/a2a-reference-ts/commit/1b02ead090629891d7ce6b0d3d743e9f904e74f9) Thanks [@reaatech](https://github.com/reaatech)! - Harden server push-notification authorization, task ownership, Host/Origin validation, request limits, and webhook delivery. Webhook responses no longer expose credentials, and delivery validates resolved addresses and pins the validated address for the connection.

  Require Node.js 22.19 or later and update the supported toolchain and runtime dependencies, including Zod 4, Express 5.3, Hono 5, MCP SDK 1.32, ioredis 6, TypeScript 6, and Vitest 5.

  Redact sensitive fields recursively in structured logs and remove OAuth provider response bodies and MCP tool arguments from log output. Add adapter, webhook, persistence integration, and package verification coverage.

### Patch Changes

- Updated dependencies [[`1b02ead`](https://github.com/reaatech/a2a-reference-ts/commit/1b02ead090629891d7ce6b0d3d743e9f904e74f9)]:
  - @reaatech/a2a-reference-core@0.3.0
  - @reaatech/a2a-reference-persistence@0.3.0
  - @reaatech/a2a-reference-auth@0.2.1
  - @reaatech/a2a-reference-observability@0.2.1

## 0.2.0

### Minor Changes

- [#18](https://github.com/reaatech/a2a-reference-ts/pull/18) [`eb1cf6d`](https://github.com/reaatech/a2a-reference-ts/commit/eb1cf6df4c3aeffa853ee6753ba6b8d02367b6c4) Thanks [@reaatech](https://github.com/reaatech)! - Add health checks (`/healthz`, `/readyz`), an in-memory rate limiter, push-notification delivery wired into the event bus, a Redis SSE coordinator, extended Agent Card serving, and `tasks/sendSubscribe` over JSON-RPC. Add the `trustProxyHeaders` option controlling whether the rate-limit client IP is read from `X-Forwarded-For` (default off). `Retry-After` and the `retryAfter` body field are reported in seconds.

### Patch Changes

- [#16](https://github.com/reaatech/a2a-reference-ts/pull/16) [`336fc6e`](https://github.com/reaatech/a2a-reference-ts/commit/336fc6e142d8b62ab7bc84e76552818c24f0104b) Thanks [@reaatech](https://github.com/reaatech)! - Fix: CI failing on main: All Checks Passed, Code Format, Lint (+2)

  Closes [#15](https://github.com/reaatech/a2a-reference-ts/issues/15)

- Updated dependencies [[`336fc6e`](https://github.com/reaatech/a2a-reference-ts/commit/336fc6e142d8b62ab7bc84e76552818c24f0104b), [`eb1cf6d`](https://github.com/reaatech/a2a-reference-ts/commit/eb1cf6df4c3aeffa853ee6753ba6b8d02367b6c4), [`eb1cf6d`](https://github.com/reaatech/a2a-reference-ts/commit/eb1cf6df4c3aeffa853ee6753ba6b8d02367b6c4), [`eb1cf6d`](https://github.com/reaatech/a2a-reference-ts/commit/eb1cf6df4c3aeffa853ee6753ba6b8d02367b6c4), [`eb1cf6d`](https://github.com/reaatech/a2a-reference-ts/commit/eb1cf6df4c3aeffa853ee6753ba6b8d02367b6c4)]:
  - @reaatech/a2a-reference-observability@0.2.0
  - @reaatech/a2a-reference-auth@0.2.0
  - @reaatech/a2a-reference-core@0.2.0
  - @reaatech/a2a-reference-persistence@0.2.0

## 0.1.1

### Patch Changes

- [#3](https://github.com/reaatech/a2a-reference-ts/pull/3) [`ddb8318`](https://github.com/reaatech/a2a-reference-ts/commit/ddb83183e0e950b9c20a5a560bc7005b9a1d775e) Thanks [@reaatech](https://github.com/reaatech)! - Fix: CI failing on main: All Checks Passed, Security Audit

  Closes [#2](https://github.com/reaatech/a2a-reference-ts/issues/2)

- Updated dependencies [[`0f715bf`](https://github.com/reaatech/a2a-reference-ts/commit/0f715bf607c1334d92b935f5b0404f3744b893e3)]:
  - @reaatech/a2a-reference-observability@0.1.1
