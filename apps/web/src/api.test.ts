import { describe, expect, it } from "vitest";
import {
  singleMessageResponseSchema,
  singlePublicMessageResponseSchema
} from "./api.js";

const sentMessage = {
  id: "message-1",
  conversationId: "conversation-1",
  senderId: "user-1",
  clientMessageId: "00000000-0000-4000-8000-000000000001",
  text: "https://www.youtube.com/watch?v=JwsJqZzWXwA&list=RD4F2jDMgioqk&index=2",
  messageType: "text" as const,
  voiceUrl: null,
  createdAt: "2026-12-14T00:00:00.000Z"
};

const sentPublicMessage = {
  id: "public-message-1",
  senderId: "user-1",
  username: "member",
  displayName: "Member",
  text: sentMessage.text,
  messageType: "text" as const,
  voiceUrl: null,
  clientMessageId: sentMessage.clientMessageId,
  createdAt: sentMessage.createdAt
};

describe("message send response schemas", () => {
  it("accepts either a message object or a one-item response array", () => {
    expect(singleMessageResponseSchema.parse([sentMessage])).toEqual(sentMessage);
    expect(singlePublicMessageResponseSchema.parse([sentPublicMessage])).toEqual(sentPublicMessage);
    expect(singleMessageResponseSchema.parse(sentMessage)).toEqual(sentMessage);
    expect(singlePublicMessageResponseSchema.parse(sentPublicMessage)).toEqual(sentPublicMessage);
  });

  it("rejects response arrays containing multiple messages", () => {
    expect(() => singleMessageResponseSchema.parse([sentMessage, sentMessage])).toThrow();
    expect(() => singlePublicMessageResponseSchema.parse([sentPublicMessage, sentPublicMessage])).toThrow();
  });
});
