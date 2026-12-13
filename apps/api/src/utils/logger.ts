import pino from "pino";
import type { AppConfig } from "../config/env.js";

export function createLogger(config: Pick<AppConfig, "LOG_LEVEL" | "NODE_ENV">) {
  return pino({
    level: config.LOG_LEVEL,
    redact: {
      paths: [
        "password",
        "passwordHash",
        "token",
        "csrfToken",
        "apiKey",
        "apiSecret",
        "authorization",
        "cookie",
        "session",
        "email",
        "message"
      ],
      censor: "[REDACTED]"
    },
    ...(config.NODE_ENV === "development" ? { transport: { target: "pino/file", options: { destination: 1 } } } : {})
  });
}
