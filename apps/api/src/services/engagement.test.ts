import { describe, expect, it } from "vitest";
import { getEngagementBadges } from "./engagement.js";

describe("daily engagement badges", () => {
  it("awards badges only after the required consecutive active days", () => {
    expect(getEngagementBadges(6)).toEqual([]);
    expect(getEngagementBadges(7)).toEqual(["week"]);
    expect(getEngagementBadges(30)).toEqual(["week", "month"]);
    expect(getEngagementBadges(100)).toEqual(["week", "month", "hundred-day"]);
  });
});
