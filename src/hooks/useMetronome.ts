import { useEffect, useRef } from "react";

/**
 * Schedules clicks via the Web Audio clock so the accented beat 1 lands at
 * EXACTLY the same instant as the chord/bar change, regardless of React
 * render latency. The engine gives us the perf.now() timestamp at which the
 * current bar began; from there we derive each beat's absolute audio time.
 */
export function useMetronome({
  on,
  isPlaying,
  beatsPerBar,
  bpm,
  timingOrigin,
}: {
  on: boolean;
  isPlaying: boolean;
  beatsPerBar: number;
  bpm: number;
  timingOrigin: number;
}) {
  const ctxRef = useRef<AudioContext | null>(null);
  const scheduledBeatsRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    if (!isPlaying || !on || timingOrigin <= 0) {
      scheduledBeatsRef.current.clear();
      return;
    }

    const Ctx = typeof window !== "undefined" ? window.AudioContext : undefined;
    if (!ctxRef.current && Ctx) ctxRef.current = new Ctx();
    const ctx = ctxRef.current;
    if (!ctx) return;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});

    const msPerBeat = 60_000 / Math.max(40, bpm);
    const scheduleBeat = (absoluteBeat: number) => {
      if (scheduledBeatsRef.current.has(absoluteBeat)) return;

      const targetPerf = timingOrigin + absoluteBeat * msPerBeat;
      const nowPerf = performance.now();
      if (targetPerf < nowPerf - 12) return;

      scheduledBeatsRef.current.add(absoluteBeat);
      const when = ctx.currentTime + Math.max(0, (targetPerf - nowPerf) / 1000);
      const accent = absoluteBeat % beatsPerBar === 0;

      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = accent ? 1320 : 880;
        gain.gain.setValueAtTime(0.0001, when);
        gain.gain.exponentialRampToValueAtTime(accent ? 0.24 : 0.11, when + 0.002);
        gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.062);
        osc.connect(gain).connect(ctx.destination);
        osc.start(when);
        osc.stop(when + 0.072);
      } catch {
        /* noop */
      }
    };

    scheduledBeatsRef.current.clear();
    const tick = () => {
      const nowBeat = (performance.now() - timingOrigin) / msPerBeat;
      const firstBeat = Math.max(0, Math.floor(nowBeat));
      const lastBeat = Math.ceil(nowBeat + 0.16 / (msPerBeat / 1000));
      for (let absoluteBeat = firstBeat; absoluteBeat <= lastBeat; absoluteBeat++) {
        scheduleBeat(absoluteBeat);
      }
    };

    tick();
    const interval = window.setInterval(tick, 25);
    return () => window.clearInterval(interval);
  }, [on, isPlaying, beatsPerBar, bpm, timingOrigin]);
}
