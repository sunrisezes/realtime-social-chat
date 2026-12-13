import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { loadConfig } from "./config/env.js";

const app = createApp({
  config: loadConfig({ NODE_ENV: "test", LOG_LEVEL: "silent" }),
  getServiceStatus: () => ({ mongodb: "not_configured", redis: "not_configured" })
});

describe("health and API routes", () => {
  it("reports process liveness independently of external services", async () => {
    const response = await request(app).get("/health/live");
    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe("ok");
  });

  it("reports missing dependencies as degraded readiness", async () => {
    const response = await request(app).get("/health/ready");
    expect(response.status).toBe(503);
    expect(response.body.data.status).toBe("degraded");
    expect(response.body.data.services.api).toBe("ok");
    expect(response.body.data.services.mongodb).toBe("not_configured");
  });

  it("publishes the API contract", async () => {
    const response = await request(app).get("/api/v1/openapi.json");
    expect(response.status).toBe(200);
    expect(response.body.openapi).toBe("3.1.0");
    expect(response.body.paths["/health/ready"]).toBeDefined();
    expect(response.body.paths["/users/{userId}/block"]).toBeDefined();
    expect(response.body.paths["/public-chat/messages"]).toBeDefined();
    expect(response.body.paths["/public-chat/online-users"]).toBeDefined();
    expect(response.body.paths["/reports"]).toBeDefined();
    expect(response.body.paths["/media/signature"]).toBeDefined();
    expect(response.body.paths["/profiles/me/avatar"]).toBeDefined();
    expect(response.body.paths["/statuses"]).toBeDefined();
  });

  it("returns a consistent error response for unknown routes", async () => {
    const response = await request(app).get("/api/v1/unknown");
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });

  it("rejects state-changing requests from untrusted origins", async () => {
    const response = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", "https://attacker.example")
      .send({});

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("ORIGIN_NOT_ALLOWED");
  });

  it("reports unavailable account dependencies instead of creating a demo session", async () => {
    const response = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", "http://localhost:5173")
      .send({
        email: "person@example.com",
        displayName: "Person",
        password: "correct horse battery staple"
      });

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(response.headers["set-cookie"]).toBeUndefined();
  });
});
