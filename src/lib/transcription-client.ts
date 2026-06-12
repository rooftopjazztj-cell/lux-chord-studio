/**
 * Thin client for the Railway music-analysis backend (FastAPI).
 *
 * Hardwired to the Railway backend. There is intentionally no in-browser
 * fallback: if Railway is unavailable, the UI must show a visible error.
 *
 * The returned `notes` shape is intentionally identical to what
 * `detectChordsFromNotes` in `src/lib/audio-analysis.ts` already expects,
 * so the existing rendering pipeline consumes it without changes.
 *
 * This module is the *single* point of contact with the backend. Any new
 * endpoint (chord detection, structure analysis, etc.) should be added here
 * so the frontend never talks to `fetch()` directly for transcription.
 */

export type BackendNote = {
  startTimeSeconds: number;
  durationSeconds: number;
  pitchMidi: number;
  amplitude: number;
};

export type BackendChord = {
  time: number;
  chord: string;
  durationBeats: number;
};

export type BackendBarSlot = {
  chord: string;
  start: number;
  duration: number;
  beatStart: number;
};

export type BackendBar = {
  index: number;
  start: number;
  end: number;
  chords: BackendBarSlot[];
};

export type BackendChordEvent = {
  time: number;
  duration: number;
  chord: string;
};

export type BackendFullAnalysis = {
  key: string | null;
  bpm: number | null;
  timeSignature: number;
  beats: number[];
  downbeats: number[];
  bars: BackendBar[];
  chords: BackendChordEvent[];
  duration: number;
  source: "audio" | "spotify-validated";
  spotify: {
    track_id?: string;
    name?: string;
    artists?: string;
    key?: string;
    mode?: string;
    tempo?: number;
  } | null;
};

export type AnalyzeFullOptions = {
  separate?: boolean;
  validateWithSpotify?: boolean;
  spotifyQuery?: string;
  maxChordsPerBar?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
};

export type BackendHealth = {
  ok: boolean;
  service?: string;
  version?: string;
  latencyMs: number;
  error?: string;
};

const HEALTH_TIMEOUT_MS = 6_000;

/**
 * Hardcoded Railway backend URL. Lovable secrets don't allow `VITE_*` names,
 * so we pin the deployment URL here. If we ever need to switch environments,
 * update this constant.
 */
const BACKEND_URL = "https://auron-chart-studioai-production.up.railway.app";

export function getBackendUrl(): string | null {
  return BACKEND_URL.replace(/\/+$/, "");
}

export function getAnalyzeFullUrl(options: AnalyzeFullOptions = {}): string {
  const base = getBackendUrl();
  if (!base) throw new Error("Backend URL is not configured");
  const params = new URLSearchParams();
  params.set("separate", String(options.separate ?? false));
  params.set("validate_with_spotify", String(options.validateWithSpotify ?? false));
  if (options.spotifyQuery) params.set("spotify_query", options.spotifyQuery);
  params.set("max_chords_per_bar", String(options.maxChordsPerBar ?? 3));
  return `${base}/analyze/full?${params.toString()}`;
}

export function isBackendConfigured(): boolean {
  return getBackendUrl() !== null;
}

/** Merge an external signal with our own timeout-driven AbortController. */
function withTimeout(
  external: AbortSignal | undefined,
  timeoutMs: number,
): { signal: AbortSignal; cancel: () => void } {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error("timeout")), timeoutMs);
  if (external) {
    if (external.aborted) ctrl.abort(external.reason);
    else external.addEventListener("abort", () => ctrl.abort(external.reason), { once: true });
  }
  return { signal: ctrl.signal, cancel: () => clearTimeout(timer) };
}

/**
 * Ping `/health` with a short timeout so the UI can show a clear "backend
 * unavailable" state instead of hanging on a 2-minute upload that will fail.
 */
export async function checkBackendHealth(): Promise<BackendHealth> {
  const base = getBackendUrl();
  if (!base) return { ok: false, latencyMs: 0, error: "not_configured" };
  const { signal, cancel } = withTimeout(undefined, HEALTH_TIMEOUT_MS);
  const t0 = performance.now();
  try {
    const res = await fetch(`${base}/health`, { method: "GET", signal });
    const latencyMs = Math.round(performance.now() - t0);
    if (!res.ok) return { ok: false, latencyMs, error: `http_${res.status}` };
    const body = (await res.json().catch(() => ({}))) as Partial<BackendHealth>;
    return { ok: true, latencyMs, service: body.service, version: body.version };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - t0);
    const message = err instanceof Error ? err.message : "network_error";
    return { ok: false, latencyMs, error: message };
  } finally {
    cancel();
  }
}

/**
 * Full pipeline: beats + downbeats + key + chords already aligned to bars.
 *
 * Accepts either an uploaded audio File or a YouTube URL (the backend
 * downloads it via yt-dlp). When the backend is reachable, the frontend
 * should prefer this over the local chroma/Basic-Pitch path — the result
 * already contains chords slotted into bars (1, 2 or 3 per bar) so the
 * existing renderer can consume it directly.
 */
export async function analyzeFull(
  source: { file?: File; youtubeUrl?: string },
  options: AnalyzeFullOptions = {},
): Promise<BackendFullAnalysis> {
  const base = getBackendUrl();
  if (!base) throw new Error("Backend URL is not configured");
  if (!source.file && !source.youtubeUrl)
    throw new Error("analyzeFull requires a file or youtubeUrl");

  const url = getAnalyzeFullUrl(options);

  const form = new FormData();
  if (source.file) form.append("file", source.file);
  if (source.youtubeUrl) form.append("youtube_url", source.youtubeUrl);

  const { signal, cancel } = withTimeout(
    options.signal,
    options.timeoutMs ?? 300_000, // full pipeline can take several minutes
  );
  try {
    console.info("[Auron Analyze] 4. URL completa", url);
    console.info("[Auron Analyze] 5. Enviando petición a Railway", {
      hasFile: Boolean(source.file),
      hasYoutubeUrl: Boolean(source.youtubeUrl),
      fileName: source.file?.name,
    });
    const res = await fetch(url, {
      method: "POST",
      body: form,
      signal,
    });
    console.info("[Auron Analyze] 5. Respuesta de Railway", {
      status: res.status,
      ok: res.ok,
      url,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      if (res.status === 404) {
        throw new Error(
          `Endpoint /analyze/full no existe en el backend desplegado. URL: ${url}. Respuesta: ${text || res.statusText}`,
        );
      }
      throw new Error(`backend ${res.status}: ${text || res.statusText}`);
    }
    return (await res.json()) as BackendFullAnalysis;
  } finally {
    cancel();
  }
}

