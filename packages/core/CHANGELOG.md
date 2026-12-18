# @reaatech/a2a-reference-core

## 0.3.0

### Minor Changes

- [#33](https://github.com/reaatech/a2a-reference-ts/pull/33) [`1b02ead`](https://github.com/reaatech/a2a-reference-ts/commit/1b02ead090629891d7ce6b0d3d743e9f904e74f9) Thanks [@reaatech](https://github.com/reaatech)! - Harden server push-notification authorization, task ownership, Host/Origin validation, request limits, and webhook delivery. Webhook responses no longer expose credentials, and delivery validates resolved addresses and pins the validated address for the connection.

  Require Node.js 22.19 or later and update the supported toolchain and runtime dependencies, including Zod 4, Express 5.3, Hono 5, MCP SDK 1.32, ioredis 6, TypeScript 6, and Vitest 5.

  Redact sensitive fields recursively in structured logs and remove OAuth provider response bodies and MCP tool arguments from log output. Add adapter, webhook, persistence integration, and package verification coverage.

## 0.2.0

### Minor Changes

- [#18](https://github.com/reaatech/a2a-reference-ts/pull/18) [`eb1cf6d`](https://github.com/reaatech/a2a-reference-ts/commit/eb1cf6df4c3aeffa853ee6753ba6b8d02367b6c4) Thanks [@reaatech](https://github.com/reaatech)! - Spec-compliant Agent Card signatures and security schemes.
  - **Breaking:** Agent Card signatures now use the A2A spec JWS shape (`protected`/`signature`/`header`) — a JWS over the RFC 8785 (JCS) canonicalization of the card. Verification runs on `jose` (WebCrypto, edge-compatible) and supports RS/PS/ES 256/384/512 and EdDSA/Ed25519; keys are supplied directly or resolved from the protected header `jku`.
  - **Breaking:** Security schemes now use the spec's OpenAPI-style `type` discriminator (`apiKey` | `http` | `oauth2` | `openIdConnect` | `mutualTLS`) with fully modeled OAuth `flows`, replacing the previous `scheme`/`httpScheme` shape.
  - Add `auth-required` task-state transitions.
