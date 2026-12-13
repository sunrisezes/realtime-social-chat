# Deployment

## Render free demo

The root `render.yaml` deploys the Vite frontend and Express API on the same origin, creates a private Render Key Value instance for Redis, and uses the free plans. The API serves the built web assets in production, and its port uses Render's `PORT` value.

1. In Render, select **New > Blueprint**, connect `sunrisezes/realtime-social-chat`, and deploy the `main` branch. The Blueprint defaults to Oregon. If your MongoDB cluster is in another region, set the same supported `region` on both Render services before creating them.
2. Enter `MONGODB_URI`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` when Render prompts for them. These values are marked `sync: false` and are never stored in the repository. The Blueprint wires the private Redis connection automatically.
3. In the Render web service, open **Connect > Outbound** and copy its outbound CIDR ranges into MongoDB Atlas **Network Access**. Do not use `0.0.0.0/0`. Restart the service after changing the Atlas allowlist; the API attempts its MongoDB connection during startup.
4. Open the service's `https://…onrender.com` URL and check `/health/ready`. A healthy response is HTTP 200 with MongoDB and Redis reported as connected. If it returns 503, check the service logs and verify the Atlas network allowlist and environment variables.

Render's free web instances spin down after 15 minutes without inbound traffic and can take about a minute to wake. Free Key Value has no persistence, so Redis restarts can invalidate sessions. Render explicitly recommends free instances for testing and hobby projects, not production. Upgrade the web and Key Value plans before relying on this deployment for real users.

## Current deployment shape

- Build `apps/web` and `apps/api` using the root workspace build command, `pnpm build`.
- Run the API with `pnpm --filter @chat/api start`. In production, the API serves the frontend build from `apps/web/dist`.
- For Render, the API binds to `0.0.0.0` and uses the platform-provided `PORT` unless `API_PORT` is explicitly set.
- Configure `NODE_ENV=production`, `API_PORT`, `WEB_ORIGIN`, `MONGODB_URI`, `REDIS_URL`, and `LOG_LEVEL` in the API environment.
- To enable profile photos, image/video statuses, and voice messages, configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` on the API only. Leave all three unset to keep media upload endpoints disabled.
- To enable voice/video calls, configure `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` on the API only.

Production API startup refuses to proceed if the database or Redis URL is missing. Use a TLS-enabled MongoDB deployment and private authenticated Redis service. Never expose Redis publicly.

## Enable media uploads and calls

1. In the Cloudinary console dashboard, copy the cloud name, API key, and API secret.
2. Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in the API environment (locally, the ignored root `.env` file). Never put the API secret in `apps/web` or share it in chat. These credentials enable profile photos, image/video statuses, and voice messages.
3. Create a LiveKit project and copy its WebSocket URL, API key, and API secret.
4. Set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` in the API environment. Keep the API secret server-side.
5. Restart the API. Without Cloudinary, media uploads explicitly report unavailable; without LiveKit, call-token requests report unavailable.

## Required before production

Add a deliberate CORS/CSRF policy before cross-origin browser authentication, validate TLS/proxy configuration, ensure the host supports persistent connections, configure graceful shutdown and readiness probes, set up secrets rotation, monitor dependency failures, establish MongoDB backup/restore drills, and test deployment rollback.

Google OAuth, AI, and meme-provider setup is not implemented. Credentials and provider-specific callback URLs must be registered with the relevant vendors before those integrations can be enabled.
