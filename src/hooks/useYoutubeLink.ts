import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchYouTubeMeta,
  parseYouTubeId,
  type YouTubeMeta,
} from "@/lib/youtube";

export type YouTubeStatus = "idle" | "loading" | "ready" | "invalid" | "error";

/**
 * Stage 3 — YouTube link state. Detects valid URLs as the user types
 * and pulls public metadata (thumbnail / title / author) without
 * downloading the video. Pure reference: feeds the analysis pipeline.
 */
export function useYouTubeLink() {
  const [input, setInput] = useState("");
  const [meta, setMeta] = useState<YouTubeMeta | null>(null);
  const [status, setStatus] = useState<YouTubeStatus>("idle");
  const reqIdRef = useRef(0);

  useEffect(() => {
    const trimmed = input.trim();
    if (!trimmed) {
      setMeta(null);
      setStatus("idle");
      return;
    }
    const id = parseYouTubeId(trimmed);
    if (!id) {
      setMeta(null);
      setStatus("invalid");
      return;
    }
    // Debounce to avoid hammering the oEmbed proxy while typing.
    const myReq = ++reqIdRef.current;
    setStatus("loading");
    const t = window.setTimeout(async () => {
      const m = await fetchYouTubeMeta(trimmed);
      if (myReq !== reqIdRef.current) return;
      if (m) {
        setMeta(m);
        setStatus("ready");
      } else {
        setMeta(null);
        setStatus("error");
      }
    }, 380);
    return () => window.clearTimeout(t);
  }, [input]);

  const clear = useCallback(() => {
    reqIdRef.current++;
    setInput("");
    setMeta(null);
    setStatus("idle");
  }, []);

  return { input, setInput, meta, status, clear };
}
