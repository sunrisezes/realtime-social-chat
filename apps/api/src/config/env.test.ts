import { describe, expect, it } from "vitest";
import { loadConfig } from "./env.js";

describe("loadConfig", () => {
  it("uses safe local-development defaults", () => {
    const config = loadConfig({});
    expect(config.NODE_ENV).toBe("development");
    expect(config.API_PORT).toBe(3001);
    expect(config.MONGODB_URI).toBeUndefined();
  });

  it("uses the hosting platform port when API_PORT is not set", () => {
    expect(loadConfig({ PORT: "10000" }).API_PORT).toBe(10000);
    expect(loadConfig({ API_PORT: "3002", PORT: "10000" }).API_PORT).toBe(3002);
  });

  it("rejects missing production service configuration", () => {
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow(
      "Production requires both MONGODB_URI and REDIS_URL."
    );
  });

  it("rejects malformed configuration instead of silently defaulting", () => {
    expect(() => loadConfig({ API_PORT: "not-a-port" })).toThrow("Invalid environment configuration");
  });

  it("accepts MongoDB Atlas and TLS Redis connection URLs", () => {
    const config = loadConfig({
      MONGODB_URI: "mongodb+srv://app:example@cluster.example.mongodb.net/chat",
      REDIS_URL: "rediss://default:example@cache.example.com:6379"
    });

    expect(config.MONGODB_URI).toBe("mongodb+srv://app:example@cluster.example.mongodb.net/chat");
    expect(config.REDIS_URL).toBe("rediss://default:example@cache.example.com:6379");
  });

  it("accepts Atlas standard connection strings with multiple seed hosts", () => {
    const uri =
      "mongodb://app:example@node-00.example.mongodb.net:27017,node-01.example.mongodb.net:27017/chat?authSource=admin&replicaSet=atlas-test&tls=true";

    expect(loadConfig({ MONGODB_URI: uri }).MONGODB_URI).toBe(uri);
  });

  it("accepts a complete LiveKit Cloud configuration", () => {
    const config = loadConfig({
      LIVEKIT_URL: "wss://mellow-chat.livekit.cloud",
      LIVEKIT_API_KEY: "APIexample123",
      LIVEKIT_API_SECRET: "example-secret-value"
    });

    expect(config.LIVEKIT_URL).toBe("wss://mellow-chat.livekit.cloud");
    expect(config.LIVEKIT_API_KEY).toBe("APIexample123");
    expect(config.LIVEKIT_API_SECRET).toBe("example-secret-value");
  });

  it("accepts complete Cloudinary upload credentials and rejects partial configuration", () => {
    const config = loadConfig({
      CLOUDINARY_CLOUD_NAME: "mellow-chat",
      CLOUDINARY_API_KEY: "123456789",
      CLOUDINARY_API_SECRET: "example-secret-value"
    });

    expect(config.CLOUDINARY_CLOUD_NAME).toBe("mellow-chat");
    expect(() => loadConfig({ CLOUDINARY_CLOUD_NAME: "mellow-chat" })).toThrow(
      "CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET must be configured together."
    );
    expect(() => loadConfig({ CLOUDINARY_CLOUD_NAME: "not a cloud" })).toThrow(
      "Invalid environment configuration"
    );
  });

  it("rejects non-WebSocket LiveKit URLs and partial credentials", () => {
    expect(() => loadConfig({ LIVEKIT_URL: "https://mellow-chat.livekit.cloud" })).toThrow(
      "Invalid environment configuration"
    );
    expect(() => loadConfig({ LIVEKIT_URL: "wss://mellow-chat.livekit.cloud", LIVEKIT_API_KEY: "APIexample123" })).toThrow(
      "must be configured together"
    );
  });

  it("rejects malformed MongoDB seed lists and ports", () => {
    expect(() => loadConfig({ MONGODB_URI: "mongodb://one:27017,,two:27017/chat" })).toThrow(
      "Invalid environment configuration"
    );
    expect(() => loadConfig({ MONGODB_URI: "mongodb://one:70000/chat" })).toThrow(
      "Invalid environment configuration"
    );
  });
});
