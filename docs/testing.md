# Testing

The test suite covers environment validation, shared request contracts (including password, profile, report, media, status, and public-message validation), Cloudinary signature/path validation, engagement badge thresholds, API liveness/readiness semantics, OpenAPI discovery, and not-found responses.

```powershell
pnpm typecheck
pnpm test
pnpm build
pnpm lint
```

Most tests run without MongoDB, Redis, or external provider credentials. Health tests inject service status explicitly and do not claim a live service integration. Cloudinary tests verify signatures and ownership rules without uploading to a provider. The live MongoDB/Redis connections have been checked locally, but profile, block/report, public-chat, status-expiry, and daily-engagement routes still need isolated database/Redis integration tests, at least two-user real-time tests, browser end-to-end flows, reconnect/idempotency checks, authorization-negative tests, and dependency/provider failure coverage.
