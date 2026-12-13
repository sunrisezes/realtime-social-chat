import { z } from "zod";

const optionalUrl = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === "" ? undefined : value))
  .pipe(z.url().optional());

const mongoConnectionString = z
  .string()
  .refine((value) => {
    const match = /^(mongodb(?:\+srv)?):\/\/([^/?#]+)(?:\/[^\s?#]*)?(?:\?[^\s#]*)?$/.exec(value);
    if (!match || /\s/.test(value)) return false;

    const scheme = match[1];
    const authority = match[2];
    if (!scheme || !authority) return false;
    const hosts = authority.slice(authority.lastIndexOf("@") + 1).split(",");
    if (scheme === "mongodb+srv" && hosts.length !== 1) return false;

    return hosts.every((host) => {
      const hostMatch = /^(?:\[[\da-f:.]+\]|[a-z\d](?:[a-z\d.-]*[a-z\d])?)(?::(\d+))?$/i.exec(host);
      if (!hostMatch || (scheme === "mongodb+srv" && hostMatch[1])) return false;
      const port = Number(hostMatch[1]);
      return !hostMatch[1] || (port >= 1 && port <= 65535);
    });
  }, "Expected a valid MongoDB connection string");

const optionalMongoUrl = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === "" ? undefined : value))
  .pipe(mongoConnectionString.optional());

const optionalLiveKitUrl = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === "" ? undefined : value))
  .pipe(
    z
      .url()
      .refine((value) => ["ws:", "wss:"].includes(new URL(value).protocol), "Expected a LiveKit WebSocket URL")
      .optional()
  );

const optionalCredential = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === "" ? undefined : value));

const optionalCloudName = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === "" ? undefined : value))
  .pipe(z.string().regex(/^[a-z0-9_-]+$/i).optional());

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  WEB_ORIGIN: z.url().default("http://localhost:5173"),
  MONGODB_URI: optionalMongoUrl,
  REDIS_URL: optionalUrl,
  LIVEKIT_URL: optionalLiveKitUrl,
  LIVEKIT_API_KEY: optionalCredential,
  LIVEKIT_API_SECRET: optionalCredential,
  CLOUDINARY_CLOUD_NAME: optionalCloudName,
  CLOUDINARY_API_KEY: optionalCredential,
  CLOUDINARY_API_SECRET: optionalCredential,
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info")
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse({
    ...env,
    API_PORT: env.API_PORT ?? env.PORT
  });
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${z.prettifyError(parsed.error)}`);
  }

  if (parsed.data.NODE_ENV === "production" && (!parsed.data.MONGODB_URI || !parsed.data.REDIS_URL)) {
    throw new Error("Production requires both MONGODB_URI and REDIS_URL.");
  }

  const liveKitConfig = [
    parsed.data.LIVEKIT_URL,
    parsed.data.LIVEKIT_API_KEY,
    parsed.data.LIVEKIT_API_SECRET
  ];
  const liveKitConfigCount = liveKitConfig.filter(Boolean).length;
  if (liveKitConfigCount !== 0 && liveKitConfigCount !== liveKitConfig.length) {
    throw new Error("LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET must be configured together.");
  }

  const cloudinaryConfig = [
    parsed.data.CLOUDINARY_CLOUD_NAME,
    parsed.data.CLOUDINARY_API_KEY,
    parsed.data.CLOUDINARY_API_SECRET
  ];
  const cloudinaryConfigCount = cloudinaryConfig.filter(Boolean).length;
  if (cloudinaryConfigCount !== 0 && cloudinaryConfigCount !== cloudinaryConfig.length) {
    throw new Error("CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET must be configured together.");
  }

  return parsed.data;
}
