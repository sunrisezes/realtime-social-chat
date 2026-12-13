# Realtime Social Chat

An actively developed TypeScript monorepo for a real-time social messaging platform. The React/Vite web app uses the API for email/password accounts, public profiles and people discovery, MongoDB-backed direct and public chat, Redis-backed sessions and realtime events, and LiveKit call invitations and tokens.

## Live demo

The app is deployed on Render: [Open Mellow Social Chat](https://mellow-social-chat.onrender.com/). The [readiness endpoint](https://mellow-social-chat.onrender.com/health/ready) returns JSON showing API, MongoDB, and Redis status.

This is a free-tier demo. The service can sleep after inactivity, and free Redis may lose sessions when it restarts. See [Deployment](#deployment) for details.

## Architecture

- `apps/web`: React 19 + Vite 8 + Tailwind CSS 4; responsive account, messaging, contacts, settings, and call interfaces.
- `apps/api`: Express 5 API, Mongoose persistence, Redis sessions and events, LiveKit token issuance, and Pino logging.
- `packages/shared`: shared request/response validation and TypeScript contracts.
- `docs/`: architecture, database, API, security, deployment, testing, and operations notes.

The web development server proxies `/api` and `/health` to the API. The API remains available for liveness and degraded-readiness checks when a configured dependency cannot be reached; protected features remain unavailable until their required services connect. Production configuration requires both database and session-store URLs.

## Prerequisites

- Node.js 22.12 or newer (Node 24 recommended).
- pnpm 12.16.1.
- MongoDB and Redis for a ready API. Local web/API development can start without them.

## Install and run

```powershell
corepack enable
pnpm install
Copy-Item .env.example .env
pnpm dev
```

Web: http://localhost:5173  
API liveness: http://localhost:3001/health/live  
API readiness: http://localhost:3001/health/ready  
OpenAPI JSON: http://localhost:3001/api/v1/openapi.json

## Environment

- `NODE_ENV`: `development`, `test`, or `production`; defaults to `development`.
- `API_PORT`: API listen port; defaults to `3001` and uses the hosting platform's `PORT` when unset.
- `WEB_ORIGIN`: Configured web origin; defaults to `http://localhost:5173`.
- `MONGODB_URI`: MongoDB connection URL; required in production.
- `REDIS_URL`: Redis connection URL; required in production.
- `LIVEKIT_URL`: LiveKit WebSocket URL (`wss://` in production); required for calls.
- `LIVEKIT_API_KEY`: LiveKit project API key; keep server-side.
- `LIVEKIT_API_SECRET`: LiveKit project API secret; keep server-side and never commit it.
- `CLOUDINARY_CLOUD_NAME`: Cloudinary cloud name.
- `CLOUDINARY_API_KEY`: Cloudinary API key; keep server-side.
- `CLOUDINARY_API_SECRET`: Cloudinary API secret; keep server-side and never commit it.
- `LOG_LEVEL`: Pino level; defaults to `info`.

The API loads the workspace-root `.env` file when started with the provided scripts. To connect local services:

1. Copy `.env.example` to `.env`.
2. In MongoDB Atlas, create a database user and cluster, allow your development machine's IP in Network Access, and copy the driver's connection string into `MONGODB_URI`. If the runtime cannot resolve Atlas SRV records, use Atlas's standard `mongodb://` seed-list string instead; preserve its TLS, replica-set, and authentication options. Replace the username, password, and database name as needed, and URL-encode special characters in credentials.
3. Create a Redis instance with a TLS connection URL (`rediss://` where supported) and put it in `REDIS_URL`.
4. For voice/video calling, create a LiveKit Cloud project and put its WebSocket URL, API key, and API secret in the corresponding `.env` variables. Keep the API secret on the server and never paste it into chat or commit it. Configure all three variables together.
5. Run `pnpm dev` and check `http://localhost:3001/health/ready`. A `200` with both services `connected` confirms connectivity; `503` means a service is missing or unreachable.

Never paste service URLs or credentials into chat or commit `.env` files. Production will refuse to start unless both service URLs are supplied. For production, allow only the API host's network access instead of opening database ingress broadly.

## Development and verification

```powershell
pnpm dev
pnpm typecheck
pnpm test
pnpm build
pnpm lint
```

## Database and service configuration

Set `MONGODB_URI` to a MongoDB deployment dedicated to this app, with TLS and least-privilege credentials. Include `/chat` as the database path when using a database user scoped to `chat`; without a database path, MongoDB uses the default `test` database. Set `REDIS_URL` to a private Redis deployment with authentication and TLS. Restrict network ingress to the API host. Mongoose models persist accounts, conversations, and messages; there is not yet a separate migration workflow.

## Deployment

### Render free demo

The repository includes a Render Blueprint in `render.yaml`. It builds the web app and API into one same-origin service and creates a private, free Redis-compatible Key Value instance.

1. Confirm that your MongoDB Atlas cluster and database user are ready. Keep the connection string private.
2. In Render, choose **New → Blueprint**, connect `sunrisezes/realtime-social-chat`, and select the `main` branch. Choose the free plans. The Blueprint defaults to Oregon; if you need another region, set the same supported `region` on both services in `render.yaml` before creating them.
3. During Blueprint setup, enter `MONGODB_URI` and the existing LiveKit and Cloudinary values when Render prompts for them. Enter secrets only in Render, never in GitHub or chat. `REDIS_URL` is connected to the private Key Value service by the Blueprint.
4. In the new web service, open **Connect → Outbound** and add the listed CIDR ranges to MongoDB Atlas **Network Access**. Do not allow `0.0.0.0/0`. Restart the service after changing the Atlas allowlist.
5. Open the Render service URL. Check `/health/ready`; it should return HTTP 200 with MongoDB and Redis connected.

Free Render services are for demos, not production: the web service can sleep after 15 minutes without inbound traffic, and free Redis data is in-memory, so restarts can end sessions. See [docs/deployment.md](docs/deployment.md) for details and troubleshooting.

## Security and integration limitations

The API validates environment configuration, hashes passwords with scrypt, stores opaque expiring sessions in Redis, enforces same-origin and CSRF checks on mutations, rate-limits account attempts, authorizes conversation membership, and keeps LiveKit credentials server-side. The web interface uses these authenticated endpoints. Voice and video media require all three LiveKit settings; without them, call setup is unavailable.

## Troubleshooting

- `pnpm` unavailable: run `corepack enable` with a supported Node installation.
- Readiness returns HTTP 503: check MongoDB/Redis URLs and service reachability. If a dependency was unreachable when the API started, restart `pnpm dev` after correcting its network access or configuration.
- Production startup rejects configuration: provide valid `MONGODB_URI` and `REDIS_URL` values.
- API port in use: set `API_PORT` to an available port and align proxy/deployment routing.
- See [docs/operations.md](docs/operations.md) for operational guidance.

## Project status

Backend authentication, direct and public messaging, SSE delivery, editable public profiles, profile-image upload, user blocking/report submission, image/video statuses with 24-hour expiry, daily engagement badges, and LiveKit token issuance are implemented, and the web UI is integrated with those flows. Media features require `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in the API environment; until configured, uploads return an explicit unavailable response. Badges count consecutive UTC days with a successfully created direct/public message or status post. Google OAuth, guest accounts, group chat, moderator tooling, and live multi-user end-to-end coverage remain incomplete.
