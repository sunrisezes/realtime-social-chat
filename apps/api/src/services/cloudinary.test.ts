import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../config/env.js";
import { createUploadSignature, isOwnedCloudinaryAsset } from "./cloudinary.js";

const config = loadConfig({
  CLOUDINARY_CLOUD_NAME: "mellowchat",
  CLOUDINARY_API_KEY: "123456789",
  CLOUDINARY_API_SECRET: "test-secret"
});

describe("Cloudinary upload signing", () => {
  it("signs restricted per-user upload parameters without exposing the secret", () => {
    const upload = createUploadSignature(config, "507f1f77bcf86cd799439011", "status-video");
    const signable = {
      allowed_formats: upload.allowedFormats,
      public_id: upload.publicId,
      timestamp: String(upload.timestamp)
    };
    const base = Object.entries(signable)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, value]) => `${key}=${value}`)
      .join("&");

    expect(upload.resourceType).toBe("video");
    expect(upload.publicId).toMatch(/^mellow\/status-video\/507f1f77bcf86cd799439011\/[a-f\d-]{36}$/);
    expect(upload.maxFileSize).toBe(50 * 1024 * 1024);
    expect(upload.signature).toBe(createHash("sha1").update(`${base}test-secret`).digest("hex"));
    expect(upload).not.toHaveProperty("apiSecret");
  });

  it("signs voice-message uploads as restricted audio/video assets", () => {
    const userId = "507f1f77bcf86cd799439011";
    const upload = createUploadSignature(config, userId, "voice-message");

    expect(upload.resourceType).toBe("video");
    expect(upload.allowedFormats).toBe("mp3,m4a,mp4,ogg,wav,webm");
    expect(upload.maxFileSize).toBe(15 * 1024 * 1024);
    expect(
      isOwnedCloudinaryAsset(
        config,
        userId,
        "voice-message",
        "video",
        upload.publicId,
        `https://res.cloudinary.com/mellowchat/video/upload/${upload.publicId}.webm`
      )
    ).toBe(true);
  });

  it("only accepts HTTPS assets under the authenticated user's signed folder", () => {
    const publicId = "mellow/avatar/507f1f77bcf86cd799439011/123e4567-e89b-12d3-a456-426614174000";

    expect(
      isOwnedCloudinaryAsset(
        config,
        "507f1f77bcf86cd799439011",
        "avatar",
        "image",
        publicId,
        `https://res.cloudinary.com/mellowchat/image/upload/v123/${publicId}.webp`
      )
    ).toBe(true);
    expect(
      isOwnedCloudinaryAsset(
        config,
        "507f1f77bcf86cd799439012",
        "avatar",
        "image",
        publicId,
        `https://res.cloudinary.com/mellowchat/image/upload/v123/${publicId}.webp`
      )
    ).toBe(false);
    expect(
      isOwnedCloudinaryAsset(
        config,
        "507f1f77bcf86cd799439011",
        "avatar",
        "image",
        publicId,
        `http://res.cloudinary.com/mellowchat/image/upload/${publicId}.webp`
      )
    ).toBe(false);
  });
});
