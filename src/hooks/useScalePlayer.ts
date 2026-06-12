import { useCallback, useEffect, useRef, useState } from "react";
import { scaleMidiNotes, type ScaleDef } from "@/lib/scales";

const STEP_MS = 480; // ~125 BPM eighths feel; gentle and educational

export function useScalePlayer() {
  const [activeScale, setActiveScale] = useState<ScaleDef | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const timerRef = useRef<number | null>(null);
  const indexRef = useRef(0);
  const scaleRef = useRef<ScaleDef | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const stop = useCallback(() => {
    clearTimer();
    scaleRef.current = null;
    indexRef.current = 0;
    setActiveScale(null);
    setActiveIndex(0);
    setIsPaused(false);
  }, []);

  const startInterval = useCallback(() => {
    clearTimer();
    timerRef.current = window.setInterval(() => {
      const scale = scaleRef.current;
      if (!scale) return;
      const notes = scaleMidiNotes(scale);
      const next = indexRef.current + 1;
      if (next >= notes.length) {
        clearTimer();
        // Hold final note briefly, then auto-return to main view.
        window.setTimeout(() => {
          if (scaleRef.current?.id === scale.id) {
            scaleRef.current = null;
            indexRef.current = 0;
            setActiveScale(null);
            setActiveIndex(0);
            setIsPaused(false);
          }
        }, STEP_MS);
        return;
      }
      indexRef.current = next;
      setActiveIndex(next);
    }, STEP_MS);
  }, []);

  const playScale = useCallback((scale: ScaleDef) => {
    clearTimer();
    scaleRef.current = scale;
    indexRef.current = 0;
    setActiveScale(scale);
    setActiveIndex(0);
    setIsPaused(false);
    startInterval();
  }, [startInterval]);

  const pause = useCallback(() => {
    clearTimer();
    setIsPaused(true);
  }, []);

  const resume = useCallback(() => {
    if (!scaleRef.current) return;
    const notes = scaleMidiNotes(scaleRef.current);
    // If we paused on the final note, auto-close the scale view.
    if (indexRef.current >= notes.length - 1) {
      stop();
      return;
    }
    setIsPaused(false);
    startInterval();
  }, [startInterval, stop]);

  const toggle = useCallback(() => {
    if (isPaused) resume();
    else pause();
  }, [isPaused, pause, resume]);

  useEffect(() => () => clearTimer(), []);

  const notes = activeScale ? scaleMidiNotes(activeScale) : [];
  const currentMidi = activeScale ? notes[activeIndex] : null;

  return {
    activeScale,
    activeIndex,
    currentMidi,
    notes,
    isActive: activeScale !== null,
    isPaused,
    playScale,
    pause,
    resume,
    toggle,
    stop,
  };
}
