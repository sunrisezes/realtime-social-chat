import { z } from "zod";

const emailSchema = z.string().trim().email().max(254).transform((email) => email.toLowerCase());

export const registerRequestSchema = z.object({
  email: emailSchema,
  displayName: z.string().trim().min(1).max(64),
  password: z.string().min(8).max(128)
});

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128)
});

export const createConversationRequestSchema = z.union([
  z.object({ email: emailSchema }),
  z.object({ userId: z.string().regex(/^[a-f\d]{24}$/i) })
]);

export const sendMessageRequestSchema = z.object({
  clientMessageId: z.uuid(),
  text: z.string().trim().max(4000).optional(),
  voice: z.object({
    publicId: z.string().min(1).max(200),
    resourceType: z.literal("video"),
    secureUrl: z.url()
  }).optional()
}).refine((message) => Boolean(message.text) || Boolean(message.voice), "A text or voice message is required.");

export const callTokenRequestSchema = z.object({ conversationId: z.string().regex(/^[a-f\d]{24}$/i) });

export const callInviteRequestSchema = callTokenRequestSchema.extend({
  kind: z.enum(["voice", "video"])
});

export const profileUpdateRequestSchema = z.object({
  username: z.string().trim().min(3).max(24).regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/).transform((value) => value.toLowerCase()),
  displayName: z.string().trim().min(1).max(64),
  about: z.string().trim().max(280)
});

export const publicProfileSchema = z.object({
  id: z.string(),
  username: z.string(),
  displayName: z.string(),
  about: z.string(),
  avatarUrl: z.url().nullable(),
  badges: z.array(z.enum(["week", "month", "hundred-day"])),
  createdAt: z.string()
});

export const publicProfileListSchema = z.array(publicProfileSchema);
export const publicProfileEventSchema = z.object({
  type: z.literal("profile_updated"),
  data: publicProfileSchema
});

export const blockUserRequestSchema = z.object({
  userId: z.string().regex(/^[a-f\d]{24}$/i)
});

export const reportUserRequestSchema = z.object({
  targetUserId: z.string().regex(/^[a-f\d]{24}$/i),
  reason: z.enum(["harassment", "spam", "impersonation", "inappropriate_content", "other"]),
  details: z.string().trim().max(500).optional()
});

export const publicMessageSchema = z.object({
  id: z.string(),
  senderId: z.string(),
  username: z.string(),
  displayName: z.string(),
  text: z.string(),
  messageType: z.enum(["text", "voice"]),
  voiceUrl: z.url().nullable(),
  clientMessageId: z.uuid(),
  createdAt: z.string()
});

export const publicMessageListSchema = z.array(publicMessageSchema);
export const publicMessageEventSchema = z.object({
  type: z.literal("public_message"),
  data: publicMessageSchema
});

export const sendPublicMessageRequestSchema = z.object({
  clientMessageId: z.uuid(),
  text: z.string().trim().max(1000).optional(),
  voice: z.object({
    publicId: z.string().min(1).max(200),
    resourceType: z.literal("video"),
    secureUrl: z.url()
  }).optional()
}).refine((message) => Boolean(message.text) || Boolean(message.voice), "A text or voice message is required.");

export const mediaUploadPurposeSchema = z.enum(["avatar", "status-image", "status-video", "voice-message"]);

export const mediaSignatureRequestSchema = z.object({
  purpose: mediaUploadPurposeSchema
});

export const mediaSignatureResponseSchema = z.object({
  cloudName: z.string(),
  apiKey: z.string(),
  timestamp: z.number().int(),
  signature: z.string(),
  publicId: z.string(),
  resourceType: z.enum(["image", "video"]),
  allowedFormats: z.string(),
  maxFileSize: z.number().int()
});

export const mediaAssetRequestSchema = z.object({
  publicId: z.string().min(1).max(200),
  resourceType: z.enum(["image", "video"]),
  secureUrl: z.url()
});

export const setAvatarRequestSchema = mediaAssetRequestSchema.extend({
  resourceType: z.literal("image")
});

export const createStatusRequestSchema = mediaAssetRequestSchema.extend({
  caption: z.string().trim().max(280)
});

export const publicStatusSchema = z.object({
  id: z.string(),
  author: publicProfileSchema,
  resourceType: z.enum(["image", "video"]),
  mediaUrl: z.url(),
  caption: z.string(),
  createdAt: z.string(),
  expiresAt: z.string()
});

export const publicStatusListSchema = z.array(publicStatusSchema);
export const publicStatusEventSchema = z.object({
  type: z.literal("public_status"),
  data: publicStatusSchema
});

export const presenceEventSchema = z.object({
  type: z.literal("presence"),
  data: z.object({
    userId: z.string(),
    online: z.boolean()
  })
});

export const healthResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    status: z.enum(["ok", "degraded"]),
    services: z.object({
      api: z.literal("ok"),
      mongodb: z.enum(["connected", "not_configured", "disconnected"]),
      redis: z.enum(["connected", "not_configured", "disconnected"])
    })
  })
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
