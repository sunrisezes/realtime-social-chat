import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../config/env.js";
import { connectServices } from "./connections.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("connectServices", () => {
  it("keeps the API available when MongoDB cannot be reached at startup", async () => {
    vi.spyOn(mongoose, "connect").mockRejectedValue(new Error("connection refused"));

    const services = await connectServices(
      loadConfig({
        NODE_ENV: "test",
        LOG_LEVEL: "silent",
        MONGODB_URI: "mongodb://127.0.0.1:27017/chat"
      })
    );

    expect(services.getStatus()).toEqual({ mongodb: "disconnected", redis: "not_configured" });
    await services.close();
  });
});
