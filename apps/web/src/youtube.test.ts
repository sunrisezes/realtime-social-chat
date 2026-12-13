import { describe, expect, it } from "vitest";
import { findYouTubeVideo, findYouTubeVideoId } from "./youtube.js";

describe("YouTube link preview detection", () => {
  it("recognizes standard, short, shorts, and embed links in message text", () => {
    expect(findYouTubeVideoId("Watch https://www.youtube.com/watch?v=dQw4w9WgXcQ now")).toBe("dQw4w9WgXcQ");
    expect(
      findYouTubeVideoId("https://www.youtube.com/watch?v=JwsJqZzWXwA&list=RD4F2jDMgioqk&index=2")
    ).toBe("JwsJqZzWXwA");
    expect(
      findYouTubeVideo("https://www.youtube.com/watch?v=JwsJqZzWXwA&list=RD4F2jDMgioqk&index=2")
    ).toEqual({ id: "JwsJqZzWXwA", playlistId: "RD4F2jDMgioqk" });
    expect(findYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ?t=12.")).toBe("dQw4w9WgXcQ");
    expect(findYouTubeVideoId("https://youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(findYouTubeVideoId("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
  });

  it("rejects lookalike domains and malformed video IDs", () => {
    expect(findYouTubeVideoId("https://youtube.com.attacker.example/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(findYouTubeVideoId("https://www.youtube.com/watch?v=short")).toBeNull();
    expect(findYouTubeVideoId("not a video link")).toBeNull();
  });
});
