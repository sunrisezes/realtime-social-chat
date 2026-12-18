import { z } from "zod";
import {
  mediaSignatureResponseSchema,
  publicMessageSchema,
  publicProfileEventSchema,
  publicProfileSchema,
  presenceEventSchema,
  publicStatusEventSchema,
  publicStatusSchema
} from "@chat/shared";

export const userSchema = z.object({
  id: z.string(),
  email: z.email(),
  username: z.string(),
  displayName: z.string(),
  about: z.string(),
  avatarUrl: z.url().nullable(),
  badges: z.array(z.enum(["week", "month", "hundred-day"]))
});

export const authDataSchema = z.object({
  user: userSchema,
  csrfToken: z.string().min(32)
});

export const conversationSchema = z.object({
  id: z.string(),
  updatedAt: z.string(),
  partner: z.object({ id: z.string(), username: z.string(), displayName: z.string() }).nullable()
});

export const messageSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  senderId: z.string(),
  clientMessageId: z.uuid(),
  text: z.string(),
  messageType: z.enum(["text", "voice"]),
  voiceUrl: z.url().nullable(),
  createdAt: z.string()
});

export const singleMessageResponseSchema = z.union([
  messageSchema,
  z.tuple([messageSchema]).transform(([message]) => message)
]);

export const callTokenSchema = z.object({
  url: z.string().refine((value) => {
    try {
      return ["ws:", "wss:"].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }),
  room: z.string(),
  token: z.string()
});

export const realtimeEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("message"), data: messageSchema }),
  z.object({ type: z.literal("public_message"), data: publicMessageSchema }),
  publicProfileEventSchema,
  publicStatusEventSchema,
  presenceEventSchema,
  z.object({ type: z.literal("conversation"), data: conversationSchema.extend({
    partner: z.object({ id: z.string(), username: z.string(), displayName: z.string() })
  }) }),
  z.object({
    type: z.literal("call_invite"),
    data: z.object({
      conversationId: z.string(),
      kind: z.enum(["voice", "video"]),
      from: z.object({ id: z.string(), username: z.string(), displayName: z.string() })
    })
  })
]);

export type ApiUser = z.infer<typeof userSchema>;
export type ApiConversation = z.infer<typeof conversationSchema>;
export type ApiMessage = z.infer<typeof messageSchema>;
export type ApiCallInvite = Extract<z.infer<typeof realtimeEventSchema>, { type: "call_invite" }>["data"];
export type ApiPublicMessage = z.infer<typeof publicMessageSchema>;
export type ApiPublicProfile = z.infer<typeof publicProfileSchema>;
export type ApiPublicStatus = z.infer<typeof publicStatusSchema>;
export type CallKind = "voice" | "video";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function apiRequest<T>(
  path: string,
  schema: z.ZodType<T>,
  options: { method?: string; body?: unknown; csrfToken?: string } = {}
): Promise<T> {
  const headers = new Headers();
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  if (options.csrfToken) headers.set("X-CSRF-Token", options.csrfToken);

  const response = await fetch(path, {
    method: options.method ?? "GET",
    credentials: "same-origin",
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) })
  });

  let payload: unknown = null;
  if (response.status !== 204) {
    try {
      payload = await response.json();
    } catch {
      throw new Error("The API returned an invalid response.");
    }
  }

  if (!response.ok) {
    const error = isRecord(payload) && isRecord(payload.error) ? payload.error : undefined;
    throw new ApiError(
      typeof error?.message === "string" ? error.message : "The request failed.",
      response.status,
      typeof error?.code === "string" ? error.code : "REQUEST_FAILED"
    );
  }
  if (response.status === 204) return schema.parse(null);
  if (!isRecord(payload) || payload.success !== true || !("data" in payload)) {
    throw new Error("The API returned an invalid response.");
  }
  return schema.parse(payload.data);
}

export const conversationListSchema = z.array(conversationSchema);
export const messageListSchema = z.array(messageSchema);
export const publicMessageListSchema = z.array(publicMessageSchema);
export const singlePublicMessageResponseSchema = z.union([
  publicMessageSchema,
  z.tuple([publicMessageSchema]).transform(([message]) => message)
]);
export const publicProfileListSchema = z.array(publicProfileSchema);
export const publicStatusListSchema = z.array(publicStatusSchema);
export const uploadSignatureSchema = mediaSignatureResponseSchema;
export const cloudinaryUploadResponseSchema = z.object({
  secure_url: z.url(),
  public_id: z.string(),
  resource_type: z.enum(["image", "video"])
});
export const profileDataSchema = publicProfileSchema;
export const callInviteResultSchema = z.object({ invited: z.boolean() });
export const blockResultSchema = z.object({ blocked: z.boolean() });
export const reportResultSchema = z.object({
  id: z.string(),
  status: z.enum(["pending", "reviewed", "dismissed", "actioned"]),
  createdAt: z.string()
});
export const nullResponseSchema = z.null();
