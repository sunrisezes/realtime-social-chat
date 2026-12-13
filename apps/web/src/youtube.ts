const videoIdPattern = /^[A-Za-z0-9_-]{11}$/;
const playlistIdPattern = /^[A-Za-z0-9_-]{1,128}$/;
const allowedHosts = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
  "www.youtu.be",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com"
]);

export type YouTubeVideo = { id: string; playlistId?: string };

export function findYouTubeVideo(text: string): YouTubeVideo | null {
  const links = text.match(/https?:\/\/[^\s<>]+/gi) ?? [];
  for (const link of links) {
    const candidate = link.replace(/[.,!?;:)\]}]+$/, "");
    let url: URL;
    try {
      url = new URL(candidate);
    } catch {
      continue;
    }
    if (!allowedHosts.has(url.hostname.toLowerCase())) continue;

    const videoId =
      url.hostname.endsWith("youtu.be")
        ? url.pathname.split("/").filter(Boolean)[0]
        : url.pathname === "/watch"
          ? url.searchParams.get("v")
          : /^\/(?:embed|shorts|live)\/([^/?#]+)/.exec(url.pathname)?.[1];
    if (videoId && videoIdPattern.test(videoId)) {
      const playlistId = url.searchParams.get("list");
      return {
        id: videoId,
        ...(playlistId && playlistIdPattern.test(playlistId) ? { playlistId } : {})
      };
    }
  }
  return null;
}

export function findYouTubeVideoId(text: string) {
  return findYouTubeVideo(text)?.id ?? null;
}
