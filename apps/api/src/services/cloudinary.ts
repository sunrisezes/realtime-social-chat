import { createHash, randomUUID } from "node:crypto";
import type { AppConfig } from "../config/env.js";

type UploadPurpose = "avatar" | "status-image" | "status-video" | "voice-message";

const uploadRules: Record<UploadPurpose, { resourceType: "image" | "video"; allowedFormats: string; maxFileSize: number }> = {
  avatar: { resourceType: "image", allowedFormats: "jpg,jpeg,png,webp,avif", maxFileSize: 5 * 1024 * 1024 },
  "status-image": { resourceType: "image", allowedFormats: "jpg,jpeg,png,webp,avif", maxFileSize: 10 * 1024 * 1024 },
  "status-video": { resourceType: "video", allowedFormats: "mp4,webm,mov", maxFileSize: 50 * 1024 * 1024 },
  "voice-message": { resourceType: "video", allowedFormats: "mp3,m4a,mp4,ogg,wav,webm", maxFileSize: 15 * 1024 * 1024 }
};

export function cloudinaryConfigured(config: AppConfig) {
  return Boolean(config.CLOUDINARY_CLOUD_NAME && config.CLOUDINARY_API_KEY && config.CLOUDINARY_API_SECRET);
}

export function createUploadSignature(config: AppConfig, userId: string, purpose: UploadPurpose) {
  const cloudName = config.CLOUDINARY_CLOUD_NAME;
  const apiKey = config.CLOUDINARY_API_KEY;
  const apiSecret = config.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("Cloudinary is not configured.");
  }

  const rules = uploadRules[purpose];
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `mellow/${purpose}/${userId}/${randomUUID()}`;
  const params = {
    allowed_formats: rules.allowedFormats,
    public_id: publicId,
    timestamp: String(timestamp)
  };
  const signatureBase = Object.entries(params)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  const signature = createHash("sha1").update(`${signatureBase}${apiSecret}`).digest("hex");

  return {
    cloudName,
    apiKey,
    timestamp,
    signature,
    publicId,
    resourceType: rules.resourceType,
    allowedFormats: rules.allowedFormats,
    maxFileSize: rules.maxFileSize
  };
}

export function isOwnedCloudinaryAsset(
  config: AppConfig,
  userId: string,
  purpose: UploadPurpose,
  resourceType: "image" | "video",
  publicId: string,
  secureUrl: string
) {
  const cloudName = config.CLOUDINARY_CLOUD_NAME;
  const rules = uploadRules[purpose];
  if (!cloudName || resourceType !== rules.resourceType) return false;
  if (!publicId.startsWith(`mellow/${purpose}/${userId}/`)) return false;
  if (!/^[\da-f-]{36}$/i.test(publicId.slice(publicId.lastIndexOf("/") + 1))) return false;

  let url: URL;
  try {
    url = new URL(secureUrl);
  } catch {
    return false;
  }
  if (
    url.origin !== "https://res.cloudinary.com" ||
    url.search ||
    url.hash
  ) return false;

  const uploadPath = `/${cloudName}/${resourceType}/upload/`;
  if (!url.pathname.startsWith(uploadPath)) return false;
  const assetPath = url.pathname.slice(uploadPath.length).replace(/^v\d+\//, "");
  const formats = rules.allowedFormats.split(",");
  return formats.some((format) => assetPath === `${publicId}.${format}`);
}
