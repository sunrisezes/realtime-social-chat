<div align="center">

# Mellow Social Chat

### A real-time space to connect, chat, and share.

An actively developed social messaging app built with React, TypeScript, and a real-time API.

[Live demo](https://mellow-social-chat.onrender.com/) · [Architecture](docs/architecture.md) · [API reference](docs/api-reference.md) · [Deployment guide](docs/deployment.md)

![Node.js](https://img.shields.io/badge/Node.js-22.12%2B-339933?logo=node.js&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-12.16.1-F69220?logo=pnpm&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-workspace-3178C6?logo=typescript&logoColor=white)
![Demo](https://img.shields.io/badge/demo-live-46A758?logo=render&logoColor=white)

</div>

> **Demo note:** The hosted app runs on Render's free tier and may take a little while to wake after inactivity. Free Redis is not persistent, so a restart can sign users out.

## What you can do

- Create an account, discover people, and manage a public profile.
- Chat one-to-one or join public conversations, with live event delivery.
- Share expiring image and video statuses, and upload profile photos.
- Block users, submit reports, and earn daily engagement badges.
- Start voice or video calls when LiveKit is configured.

Media uploads require Cloudinary credentials. Calls require LiveKit credentials. These integrations are server-configured and remain unavailable until enabled.

## Built with

| App | Technologies | Responsibility |
| --- | --- | --- |
| `apps/web` | React 19, Vite 8, Tailwind CSS 4 | Responsive chat and social experience |
| `apps/api` | Express 5, Mongoose, Redis, Pino | API, persistence, sessions, and real-time events |
| `packages/shared` | TypeScript, Zod | Shared validation and API contracts |

MongoDB stores durable application data; Redis backs sessions, rate limits, and event fanout. The web development server proxies API and health requests to the backend. In production, the API serves the built web app on the same origin.

## Get started

### Requirements

- Node.js 22.12 or newer (Node 24 recommended)
- pnpm 12.16.1 (managed with Corepack)
- MongoDB and Redis for a fully ready API; the web and API can start without them for local development

### Install and run

```powershell
corepack enable
pnpm install
Copy-Item .env.example .env
pnpm dev
```

The dev command starts the web app and API together.

| Service | URL |
| --- | --- |
| Web app | [http://localhost:5173](http://localhost:5173) |
| API liveness | [http://localhost:3001/health/live](http://localhost:3001/health/live) |
| API readiness | [http://localhost:3001/health/ready](http://localhost:3001/health/ready) |
| OpenAPI document | [http://localhost:3001/api/v1/openapi.json](http://localhost:3001/api/v1/openapi.json) |

The readiness endpoint reports whether MongoDB and Redis are connected. A `503` means a required service is missing or unreachable.

### Configure services

Set values in the workspace-root `.env` file. Never commit it, paste credentials into chat, or expose server secrets in the web app.

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | `development`, `test`, or `production`; defaults to `development` |
| `API_PORT` | API port; defaults to `3001` (the host's `PORT` is used when `API_PORT` is unset) |
| `WEB_ORIGIN` | Web app origin; defaults to `http://localhost:5173` |
| `MONGODB_URI` | MongoDB connection URL; required in production |
| `REDIS_URL` | Redis connection URL; required in production |
| `LIVEKIT_URL` | LiveKit WebSocket URL; required to enable calls |
| `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Server-side LiveKit credentials |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Server-side Cloudinary credentials |
| `LOG_LEVEL` | Pino log level; defaults to `info` |

For a complete local MongoDB, Redis, media, and calling setup, see [Deployment](docs/deployment.md). Production requires both MongoDB and Redis URLs. Use TLS and least-privilege credentials, and restrict database network access to the API host.

## Development

```powershell
pnpm typecheck
pnpm test
pnpm build
pnpm lint
```

The tests cover shared validation, API behavior, environment configuration, and selected service logic. Most run without live MongoDB, Redis, or provider credentials. See [Testing](docs/testing.md) for coverage and outstanding integration-test work.

## Deploy

The repository includes a Render Blueprint in [`render.yaml`](render.yaml). It deploys the web app and API together and provisions a private Redis-compatible Key Value service.

1. In Render, choose **New → Blueprint**, connect this repository, and deploy the `main` branch.
2. Provide `MONGODB_URI` and the optional LiveKit and Cloudinary credentials in Render's environment setup.
3. Allow the Render service's outbound IP ranges in MongoDB Atlas Network Access. Do not allow `0.0.0.0/0`.
4. Open `/health/ready` on the deployed service and confirm it returns HTTP 200 with both services connected.

Free Render services are intended for demos and hobby projects, not production. They can sleep after inactivity, and free Redis does not persist data. See the [deployment guide](docs/deployment.md) for limitations and troubleshooting.

## Project status

Implemented flows include email/password accounts, direct and public messaging, SSE event delivery, editable profiles, media uploads, blocking and reporting, expiring statuses, daily engagement badges, and LiveKit token issuance. Media and calls depend on their respective provider configuration.

Google OAuth, guest accounts, group chat, moderator tooling, and live multi-user end-to-end coverage are not yet complete.

## Documentation

- [Architecture](docs/architecture.md)
- [API reference](docs/api-reference.md)
- [Database design](docs/database-design.md)
- [Deployment](docs/deployment.md)
- [Operations](docs/operations.md)
- [Security](docs/security.md)
- [Testing](docs/testing.md)
