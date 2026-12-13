import { describe, expect, it } from "vitest";
import {
  healthResponseSchema,
  loginRequestSchema,
  createStatusRequestSchema,
  mediaSignatureRequestSchema,
  profileUpdateRequestSchema,
  registerRequestSchema,
  reportUserRequestSchema,
  sendPublicMessageRequestSchema,
  sendMessageRequestSchema
} from "./index.js";

describe("healthResponseSchema", () => {
  it("accepts an explicitly degraded health response", () => {
    expect(
      healthResponseSchema.parse({
        success: true,
        data: {
          status: "degraded",
          services: {
            api: "ok",
            mongodb: "not_configured",
            redis: "not_configured"
          }
        }
      }).data.status
    ).toBe("degraded");
  });

  describe("chat request schemas", () => {
    it("accepts eight-character registration passwords and rejects shorter ones", () => {
      expect(
        registerRequestSchema.parse({
          email: "  User@Example.com ",
          displayName: " Morgan ",
          password: "12345678"
        })
      ).toEqual({
        email: "user@example.com",
        displayName: "Morgan",
        password: "12345678"
      });

      expect(() =>
        registerRequestSchema.parse({
          email: "user@example.com",
          displayName: "Morgan",
          password: "1234567"
        })
      ).toThrow();
    });

    it("requires a UUID idempotency key and accepts text or a voice attachment", () => {
      expect(() =>
        sendMessageRequestSchema.parse({ clientMessageId: "not-a-uuid", text: "hello" })
      ).toThrow();
      expect(() =>
        sendMessageRequestSchema.parse({
          clientMessageId: "d7fbf864-3560-4df6-9a7f-9f920f6fa2d5",
          text: "   "
        })
      ).toThrow();

      expect(
        sendMessageRequestSchema.parse({
          clientMessageId: "d7fbf864-3560-4df6-9a7f-9f920f6fa2d5",
          voice: {
            publicId: "mellow/voice-message/507f1f77bcf86cd799439011/123e4567-e89b-12d3-a456-426614174000",
            resourceType: "video",
            secureUrl: "https://res.cloudinary.com/mellowchat/video/upload/voice-message.webm"
          }
        }).voice?.resourceType
      ).toBe("video");
    });

    it("accepts valid login input", () => {
      expect(loginRequestSchema.parse({ email: "USER@example.com", password: "secret" }).email).toBe(
        "user@example.com"
      );
    });

    describe("social request schemas", () => {
      it("normalizes usernames and validates profile fields", () => {
        expect(
          profileUpdateRequestSchema.parse({
            username: "Mellow.User_1",
            displayName: "  Mellow User ",
            about: "  Hello there  "
          })
        ).toEqual({
          username: "mellow.user_1",
          displayName: "Mellow User",
          about: "Hello there"
        });

        expect(() =>
          profileUpdateRequestSchema.parse({
            username: "ab",
            displayName: "Mellow User",
            about: ""
          })
        ).toThrow();
      });

      it("requires a real target ID and a supported user-report reason", () => {
        expect(() =>
          reportUserRequestSchema.parse({ targetUserId: "not-an-id", reason: "spam" })
        ).toThrow();
        expect(() =>
          reportUserRequestSchema.parse({
            targetUserId: "507f1f77bcf86cd799439011",
            reason: "unknown"
          })
        ).toThrow();
      });

      it("validates public chat messages and trims user text", () => {
        expect(
          sendPublicMessageRequestSchema.parse({
            clientMessageId: "d7fbf864-3560-4df6-9a7f-9f920f6fa2d5",
            text: "  Hello, everyone!  "
          }).text
        ).toBe("Hello, everyone!");
        expect(() =>
          sendPublicMessageRequestSchema.parse({
            clientMessageId: "d7fbf864-3560-4df6-9a7f-9f920f6fa2d5",
            text: "   "
          })
        ).toThrow();
      });

      it("validates media upload purpose and status captions", () => {
        expect(mediaSignatureRequestSchema.parse({ purpose: "status-video" }).purpose).toBe("status-video");
        expect(() => mediaSignatureRequestSchema.parse({ purpose: "other" })).toThrow();
        expect(
          createStatusRequestSchema.parse({
            publicId: "mellow/status-image/507f1f77bcf86cd799439011/123e4567-e89b-12d3-a456-426614174000",
            resourceType: "image",
            secureUrl: "https://res.cloudinary.com/mellowchat/image/upload/status-image.jpg",
            caption: "  A moment  "
          }).caption
        ).toBe("A moment");
        expect(() =>
          createStatusRequestSchema.parse({
            publicId: "asset",
            resourceType: "image",
            secureUrl: "https://res.cloudinary.com/mellowchat/image/upload/status-image.jpg",
            caption: "x".repeat(281)
          })
        ).toThrow();
      });
    });
  });

  it("rejects unknown service states", () => {
    expect(() =>
      healthResponseSchema.parse({
        success: true,
        data: {
          status: "ok",
          services: {
            api: "ok",
            mongodb: "pretending",
            redis: "connected"
          }
        }
      })
    ).toThrow();
  });
});
