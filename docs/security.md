# Security

## Implemented baseline

- Strict Zod parsing for environment configuration.
- Production startup fails without MongoDB and Redis URLs.
- Request JSON body limit of 32 KiB.
- Pino HTTP logging with authorization, cookie, and set-cookie redaction; logger redacts common secret/private field names.
- Express signature header disabled.
- Email/password account routes use scrypt password hashes, normalized email addresses, and Redis rate limits.
- Opaque random session IDs are hashed before storage in Redis, expire after seven days, and are rotated on login.
- Session cookies are HttpOnly and SameSite; production cookies use Secure. Mutating routes require an allowed Origin and a session-bound CSRF token.
- Conversation and message routes check membership server-side. LiveKit tokens are issued only for a conversation the signed-in user belongs to.
- Realtime SSE channels are keyed per user; LiveKit API credentials remain server-only.
- Public profiles exclude email and password data. Profile edits are validated server-side; user names are unique.
- Block relationships are checked server-side for directory visibility and direct conversations. Reports are stored as pending moderation records and do not automatically suspend accounts.
- Public chat requires authentication, validates and rate-limits messages, and filters blocked accounts from history and per-user event delivery.
- Cloudinary uploads use API-generated signatures bound to a per-user asset path and explicit image/video formats; API keys and secrets are server-only. Avatar/status attachment endpoints validate the uploaded URL, asset path, and resource type.
- Status reads check their 24-hour expiry and hide users blocked in either direction. A TTL index is cleanup only, not the expiry authorization check.
- Engagement badges are computed server-side from consecutive UTC days with a newly created direct/public message or status post; client-supplied badge values are ignored.

## Not yet implemented

Cloudinary uploads are not live-tested until credentials are configured. Email verification, password recovery, MFA, account deletion, advanced abuse detection, moderator tooling, and end-to-end security tests are not implemented. The live MongoDB/Redis connection is verified locally; full multi-user behavior still needs integration testing.

## Required before public release

Deploy behind TLS, set the exact `WEB_ORIGIN`, and validate production cookie behavior. Add email verification, account recovery, MFA, stronger abuse controls, and integration tests for concurrent sessions, revocation, unauthorized conversation access, and cross-user realtime delivery before public launch. Never treat a claimed username or birth date as proof of account ownership.

Keep third-party secrets server-side. Validate every REST and event payload. Add negative authorization tests and a dedicated security review before launch.
