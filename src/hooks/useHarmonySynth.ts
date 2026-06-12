import { useEffect, useRef } from "react";

export function useHarmonySynth({
  on,
  isPlaying,
  midiNotes,
  chordKey,
  bpm,
  durationBeats = 4,
}: {
  on: boolean;
  isPlaying: boolean;
  midiNotes: number[];
  chordKey: string;
  bpm: number;
  durationBeats?: number;
}) {
  const ctxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (!on || !isPlaying || midiNotes.length === 0) return;
    const Ctx = typeof window !== "undefined" ? window.AudioContext : undefined;
    if (!ctxRef.current && Ctx) ctxRef.current = new Ctx();
    const ctx = ctxRef.current;
    if (!ctx) return;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});

    const now = ctx.currentTime;
    const beatSec = 60 / Math.max(40, bpm);
    const hold = Math.max(0.35, Math.min(durationBeats * beatSec * 0.92, 5.5));
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.16, now + 0.018);
    master.gain.exponentialRampToValueAtTime(0.07, now + 0.22);
    master.gain.exponentialRampToValueAtTime(0.0001, now + hold);
    master.connect(ctx.destination);

    const stopAt = now + hold + 0.05;
    const oscillators = midiNotes.flatMap((midi) => {
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      return [0, 1].map((voice) => {
        const osc = ctx.createOscillator();
        osc.type = voice === 0 ? "triangle" : "sine";
        osc.frequency.setValueAtTime(freq * (voice === 0 ? 1 : 2.003), now);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(voice === 0 ? 0.42 : 0.12, now);
        osc.connect(gain).connect(master);
        osc.start(now);
        osc.stop(stopAt);
        return osc;
      });
    });

    return () => {
      oscillators.forEach((osc) => {
        try {
          osc.stop();
        } catch {
          /* already stopped */
        }
      });
      master.disconnect();
    };
  }, [bpm, chordKey, durationBeats, isPlaying, midiNotes, on]);
}
