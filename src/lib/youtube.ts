/**
 * Lightweight YouTube link helpers — Stage 3.
 *
 * We don't download or stream the video. The link is used purely as a
 * musical reference: parse the ID, validate, and fetch public metadata
 * (title, thumbnail, duration-ish via oEmbed). All work happens in the
 * browser via noembed.com (a CORS-friendly oEmbed proxy that supports
 * YouTube) — no API key required.
 */

export type YouTubeMeta = {
  videoId: string;
  url: string;
  title: string;
  author: string;
  thumbnail: string;
};

const YT_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
]);

/** Extract a YouTube videoId from any common URL shape. Returns null when invalid. */
export function parseYouTubeId(input: string): string | null {
  if (!input) return null;
  const raw = input.trim();
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (!YT_HOSTS.has(u.hostname)) return null;
  // youtu.be/<id>
  if (u.hostname === "youtu.be") {
    const id = u.pathname.replace(/^\//, "").split("/")[0];
    return /^[\w-]{11}$/.test(id) ? id : null;
  }
  // /watch?v=<id>
  const v = u.searchParams.get("v");
  if (v && /^[\w-]{11}$/.test(v)) return v;
  // /shorts/<id> or /embed/<id> or /live/<id>
  const m = u.pathname.match(/\/(?:shorts|embed|live)\/([\w-]{11})/);
  if (m) return m[1];
  return null;
}

export function isYouTubeUrl(input: string): boolean {
  return parseYouTubeId(input) !== null;
}

export function youTubeThumb(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

/**
 * Fetch public metadata via noembed (no API key, CORS-friendly).
 * Falls back to a minimal record if the network call fails.
 */
export async function fetchYouTubeMeta(input: string): Promise<YouTubeMeta | null> {
  const id = parseYouTubeId(input);
  if (!id) return null;
  const canonical = `https://www.youtube.com/watch?v=${id}`;
  try {
    const res = await fetch(
      `https://noembed.com/embed?url=${encodeURIComponent(canonical)}`,
    );
    if (res.ok) {
      const j = (await res.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
        error?: string;
      };
      if (!j.error) {
        return {
          videoId: id,
          url: canonical,
          title: j.title ?? "YouTube video",
          author: j.author_name ?? "",
          thumbnail: j.thumbnail_url ?? youTubeThumb(id),
        };
      }
    }
  } catch {
    /* fall through to minimal */
  }
  return {
    videoId: id,
    url: canonical,
    title: "YouTube video",
    author: "",
    thumbnail: youTubeThumb(id),
  };
}
