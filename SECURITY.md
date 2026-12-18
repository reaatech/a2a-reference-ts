# Security Policy

## Supported Versions

Security fixes are provided for the latest published release of each `@reaatech/a2a-reference-*` package. Upgrade to the current release before requesting support.

## Reporting a Vulnerability

Do not create public issues for security vulnerabilities. Use [GitHub private vulnerability reporting](https://github.com/reaatech/a2a-reference-ts/security/advisories/new) or email security@reaatech.dev with the affected package/version, reproduction steps, impact, and available mitigations.

Maintainers will coordinate remediation, release, and advisory publication before disclosure. No bug bounty is currently offered.

## Security Model

- Authentication is pluggable for public agent methods. Push-notification configuration is sensitive and always requires an authenticated principal.
- Webhook set/get/list/delete operations verify ownership of the referenced task. Responses never include webhook tokens or credential values.
- Webhook delivery validates HTTP(S) URLs and every resolved IP address, rejects unsafe networks and redirects, and never logs response bodies or credentials.
- Express and Hono adapters validate exact Host values, deny unlisted browser Origins, and limit request bodies.
- OAuth token failures log status without provider response bodies. Shared logging redacts credential fields recursively.
- Example servers bind to loopback by default. Remote binding requires explicit opt-in and an exact Host allowlist; wildcard binding requires an explicit allowlist.

## Deployment Requirements

- Generate unique API keys/OAuth secrets per environment and configure the appropriate authentication strategy.
- Set Host and Origin allowlists explicitly for public deployments and terminate TLS at a trusted ingress.
- Use only trusted webhook destinations and enable private-network delivery only through an explicit manager option where supported.
- Run CI audit, CodeQL, Trivy, and adapter security tests before release.
