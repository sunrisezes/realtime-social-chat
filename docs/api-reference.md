# API Reference

The current machine-readable OpenAPI document is served by `GET /api/v1/openapi.json`.

## Implemented endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health/live` | Process liveness; does not assert dependencies are ready. |
| `GET` | `/health/ready` | Dependency readiness. Returns 503 unless MongoDB and Redis are connected. |
| `GET` | `/api/v1/openapi.json` | OpenAPI 3.1 document for implemented endpoints. |
| `POST` | `/api/v1/auth/register` | Create an email/password account and session. |
| `POST` | `/api/v1/auth/login` | Verify credentials and rotate the session. |
| `GET` | `/api/v1/auth/me` | Return the current user and CSRF token. |
| `POST` | `/api/v1/auth/logout` | Revoke the current Redis session. |
| `GET` | `/api/v1/users` | Search public profiles; blocked users are excluded. |
| `GET` | `/api/v1/users/blocked` | List users blocked by the current account. |
| `POST` | `/api/v1/users/{userId}/block` | Block a user. |
| `DELETE` | `/api/v1/users/{userId}/block` | Unblock a user. |
| `GET` | `/api/v1/profiles/{username}` | View a public profile without exposing email or credentials. |
| `PATCH` | `/api/v1/profiles/me` | Edit username, display name, and about text. |
| `PATCH` | `/api/v1/profiles/me/avatar` | Set a profile image from a scoped Cloudinary upload. |
| `POST` | `/api/v1/media/signature` | Request short-lived, per-user signed Cloudinary upload parameters. |
| `GET` | `/api/v1/statuses` | Read unexpired public image/video statuses, excluding blocked accounts. |
| `POST` | `/api/v1/statuses` | Publish an image/video status that expires after 24 hours. |
| `POST` | `/api/v1/reports` | Submit a private user report for moderation review. |
| `GET` | `/api/v1/conversations` | List the signed-in user's direct conversations. |
| `POST` | `/api/v1/conversations` | Create or find a direct conversation by the other user's email or user ID. |
| `GET` | `/api/v1/conversations/{conversationId}/messages` | Fetch up to 100 messages, optionally before a timestamp cursor. |
| `POST` | `/api/v1/conversations/{conversationId}/messages` | Persist and publish an idempotent text or voice message. |
| `GET` | `/api/v1/public-chat/messages` | Read the latest public chat messages, excluding blocked users. |
| `POST` | `/api/v1/public-chat/messages` | Persist and publish an idempotent text or voice message. |
| `GET` | `/api/v1/events` | Subscribe to authenticated per-user Server-Sent Events. |
| `POST` | `/api/v1/calls/invite` | Notify the other conversation member of a voice/video call. |
| `POST` | `/api/v1/calls/token` | Issue a short-lived LiveKit token scoped to a conversation. |

All authenticated endpoints use the HttpOnly `mellow_session` cookie. State-changing endpoints require the configured Origin and the `mellow_csrf` cookie value in `X-CSRF-Token`. Registration accepts `{ "email", "displayName", "password" }` with an 8-character minimum password; login accepts `{ "email", "password" }`. Message creation accepts a UUID `clientMessageId` and either non-empty `text` or a signed Cloudinary `voice` object. The web client detects valid YouTube links in text messages and opens them in a privacy-enhanced embedded player.

Unknown routes return `{ "success": false, "error": { "code": "NOT_FOUND", "message": "..." } }`.

The web client uses these account, profile, moderation, chat, event, and call endpoints. Blocks are enforced for directory visibility and direct conversations; public message delivery, status history, and per-user events hide blocked accounts. Reports create pending moderation records; a moderator dashboard is not implemented. Cloudinary upload signatures are scoped to the signed-in user's media folder and allowed formats. Configure all three `CLOUDINARY_*` variables in the API to enable avatar/status uploads and voice messages; configure all three `LIVEKIT_*` variables to enable calls. Badges are server-derived from consecutive UTC days with at least one newly created direct message, public message, or status.
