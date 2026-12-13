# Architecture

## Current foundation

This pnpm workspace separates the React/Vite web client (`apps/web`), Express API (`apps/api`), and Zod contracts (`packages/shared`). The web dev server proxies API and health paths to the backend. The backend owns configuration, structured logs, MongoDB and Redis connections, health checks, and OpenAPI output.

The API is a modular monolith. It owns email/password authentication, Redis sessions, MongoDB persistence, profile discovery, block/report records, conversation authorization, public and direct message publication, and LiveKit token issuance. The React client uses these endpoints for accounts, profiles, public and direct chat, realtime events, and call setup. Clients must never become an authority for identity, authorization, persistence, or provider credentials.

## Runtime boundaries

- Web bundle: public configuration only; never put server secrets in Vite variables.
- API: session/authentication, validation, authorization, persistence, provider access, and socket event enforcement.
- MongoDB: durable domain records and indexes.
- Redis: sessions, authentication and public-chat rate limits, and per-user/public Pub/Sub fanout for Server-Sent Events.
- Object storage: media binaries; do not store binary uploads in MongoDB.

## Planned message flow

Authenticate and authorize the sender, validate and rate-limit the command, persist an idempotent message in MongoDB, then acknowledge and publish the committed message to each member's Redis event channel. SSE delivery is not the durable store; clients synchronize missed items using cursor-based APIs after reconnect.

## Scaling and resilience

Use horizontal API instances behind TLS termination, managed Redis Pub/Sub, SSE-compatible proxy timeouts, connection draining, and explicit readiness checks. Isolate provider failures and do not claim a feature is operational until an integration test exercises it.

## Planned implementation boundaries

Authentication/profile, conversations/messages, media, calls/signaling, embeds, stories, bots, moderation/admin, and operations are separate phases. See the prompt-derived acceptance criteria and [database-design.md](database-design.md).
