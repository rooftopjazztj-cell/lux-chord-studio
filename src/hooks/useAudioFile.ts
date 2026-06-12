import { useCallback, useEffect, useRef, useState } from "react";
import { analyzeAudio, EMPTY_ANALYSIS, type AudioAnalysisResult } from "@/lib/audio-analysis";

/**
 * Modular audio-file hook — Stage 3 foundation for real MP3 playback.
 *
 * Responsibilities (kept intentionally small + stable):
 *  - load a user-picked File (MP3/audio)
 *  - play / pause / stop / seek
 *  - expose currentTime, duration, isPlaying, name
 *  - emit a decoded AudioBuffer hook-point for future analysis
 *    (BPM / key / chord detection pipelines plug in here later)
 */
export type LoadedAudio = {
  file: File;
  name: string;
  url: string;
  duration: number;
};

export function useAudioFile() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const [loaded, setLoaded] = useState<LoadedAudio | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [analysis, setAnalysis] = useState<AudioAnalysisResult>(EMPTY_ANALYSIS);
  const analysisReqRef = useRef(0);

  // Ensure a single <audio> element instance.
  useEffect(() => {
    const a = new Audio();
    a.preload = "metadata";
    audioRef.current = a;
    const onTime = () => setCurrentTime(a.currentTime);
    const onMeta = () => setDuration(a.duration || 0);
    const onEnd = () => setIsPlaying(false);
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("loadedmetadata", onMeta);
    a.addEventListener("ended", onEnd);
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onPause);
    return () => {
      a.pause();
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("loadedmetadata", onMeta);
      a.removeEventListener("ended", onEnd);
      a.removeEventListener("play", onPlay);
      a.removeEventListener("pause", onPause);
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  const load = useCallback(async (file: File) => {
    const a = audioRef.current;
    if (!a) return;
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    const url = URL.createObjectURL(file);
    urlRef.current = url;
    a.src = url;
    a.currentTime = 0;
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
    setLoaded({ file, name: file.name, url, duration: 0 });
    analysisReqRef.current++;
    setAnalysis(EMPTY_ANALYSIS);
  }, []);

  const analyze = useCallback(async (externalSource?: { youtubeUrl?: string; label?: string }) => {
    const file = loaded?.file;
    const youtubeUrl = externalSource?.youtubeUrl?.trim();
    console.info("[Auron Analyze] 2. useAudioFile.analyze() ejecutado", {
      hasFile: Boolean(file),
      fileName: file?.name,
      youtubeUrl,
    });
    if (!file && !youtubeUrl) return null;
    const req = ++analysisReqRef.current;
    setAnalysis({ ...EMPTY_ANALYSIS, status: "pending" });
    try {
      const result = await analyzeAudio(file ?? { youtubeUrl, label: externalSource?.label });
      console.info("[Auron Analyze] 7. Resultado recibido; actualizando estado visible", {
        status: result.status,
        bpm: result.bpm,
        key: result.key,
        chords: result.chords?.length ?? 0,
      });
      if (req === analysisReqRef.current) setAnalysis(result);
      return result;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Error desconocido al analizar el audio.";
      console.error("[Auron Analyze] 7. Error guardado en estado de análisis", message);
      const errorResult: AudioAnalysisResult = { ...EMPTY_ANALYSIS, status: "error" };
      if (req === analysisReqRef.current) setAnalysis(errorResult);
      // Re-throw so the caller can display a toast — the in-state status
      // also stays "error" for components that read it directly.
      throw new Error(message);
    }
  }, [loaded?.file]);

  const play = useCallback(async () => {
    const a = audioRef.current;
    if (!a || !a.src) return;
    try {
      await a.play();
    } catch {
      /* user gesture required — ignore */
    }
  }, []);

  const pause = useCallback(() => {
    audioRef.current?.pause();
  }, []);

  const toggle = useCallback(() => {
    const a = audioRef.current;
    if (!a || !a.src) return;
    if (a.paused) a.play().catch(() => {});
    else a.pause();
  }, []);

  const stop = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    a.pause();
    a.currentTime = 0;
    setCurrentTime(0);
  }, []);

  const seek = useCallback((t: number) => {
    const a = audioRef.current;
    if (!a) return;
    a.currentTime = Math.max(0, Math.min(t, a.duration || 0));
    setCurrentTime(a.currentTime);
  }, []);

  const getCurrentTime = useCallback(() => audioRef.current?.currentTime ?? 0, []);

  const clear = useCallback(() => {
    const a = audioRef.current;
    if (a) {
      a.pause();
      a.removeAttribute("src");
      a.load();
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    analysisReqRef.current++;
    setLoaded(null);
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
    setAnalysis(EMPTY_ANALYSIS);
  }, []);

  return {
    loaded,
    isPlaying,
    currentTime,
    duration,
    analysis,
    load,
    analyze,
    play,
    pause,
    toggle,
    stop,
    seek,
    getCurrentTime,
    clear,
  };
}
