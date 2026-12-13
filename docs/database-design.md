# Database Design

## Current state

The API defines Mongoose models and indexes for users, direct conversations, direct messages, public messages, public statuses, user blocks, and user reports. Sessions and rate limits are stored in Redis with explicit expirations.

## Planned collections

- `users`: normalized unique email, username, public profile fields, scrypt password hash, engagement streak day, timestamps.
- `conversations`: two member references, a sorted direct-conversation key, last-message timestamp, timestamps.
- `messages`: conversation reference, sender, client idempotency key, validated text, timestamps.
- `publicMessages`: sender, client idempotency key, validated text, and chronology indexes.
- `publicStatuses`: author, Cloudinary asset reference/URL, caption, 24-hour expiry, and author/chronology indexes. A TTL index cleans expired documents asynchronously; reads also filter by expiry.
- `userBlocks`: blocker and blocked user references with a unique pair index.
- `userReports`: reporter, target user, reason, optional details, moderation status, and review index.
- `reports` and `auditEvents`: moderation workflow and restricted administrative records.

## Indexing and retention

Users have unique email and sparse unique username indexes; conversations have a unique direct key and a member/update index; direct messages have a conversation chronology index and a sender/conversation/idempotency unique index; public messages have chronology and sender/idempotency indexes; statuses have expiry and author/chronology indexes; blocks have a unique blocker/target pair. Redis session keys have a seven-day TTL. TTL cleanup is asynchronous, not an exact-time authorization control. Enforce expiry in queries and authorization too.

## Data protection

Keep password hashes, session identifiers, and private moderation information out of public projections. Store only necessary data, use explicit projections, TLS, least-privilege credentials, backups, and tested restoration procedures. Media bytes belong in object storage.
