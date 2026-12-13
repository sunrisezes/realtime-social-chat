import { describe, expect, it } from "vitest";
import { getStatusExpiryDate } from "./statuses.js";

describe("status expiry", () => {
  it("expires exactly 24 hours after publication", () => {
    const publishedAt = new Date("2025-01-01T23:59:30.000Z");
    expect(getStatusExpiryDate(publishedAt).getTime() - publishedAt.getTime()).toBe(24 * 60 * 60 * 1000);
  });
});
