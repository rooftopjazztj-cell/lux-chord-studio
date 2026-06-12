import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  chordPitchClasses,
  chordSpansForBar,
  chordVoicingMidi,
  splitBarChords,
  tonicLabel,
  transposeChordName,
} from "@/lib/music";

export type Section = {
  name: string;
  bars: string;
  start: number;
  chords: string[];
  hideHeader?: boolean;
};

export const BASE_SECTIONS: Section[] = [
  { name: "INTRO", bars: "4 compases", start: 1, chords: ["Cm7", "F7", "BbMaj7", "EbMaj7"] },
  { name: "VERSO", bars: "16 compases", start: 5, chords: ["Aø7", "D7(b9)", "Gm7", "C7"] },
  { name: "", bars: "", start: 9, chords: ["Fm7", "Bb7", "EbMaj7", "AbMaj7"], hideHeader: true },
  { name: "CORO", bars: "8 compases", start: 13, chords: ["Dm7(b5)", "G7(b9)", "Cm7", "G7"] },
  { name: "PUENTE", bars: "4 compases", start: 17, chords: ["Dm7(b5)", "G7(b9)", "Cm7", "F7"] },
  { name: "OUTRO / FINAL", bars: "4 compases", start: 21, chords: ["EbMaj7", "Cm7", "Fm7", "Bb7"] },
];

/**
 * ARCHITECTURAL CONTRACT (engine → renderer):
 *
 * The musical engine emits ONE flat list of bars as pure data:
 *   [ "" , "" , "Cm7" , "Fm7" , "Bb7 Eb7" , ... ]
 *
 * - One section, no headers, no auto-labels (INTRO/VERSO/CORO/SECCIÓN A…
 *   are intentionally NOT generated here — they're a musical-reasoning
 *   concern, not a layout concern, and re-labeling them on every analysis
 *   pass is what caused the chart to visually reshuffle).
 * - Every bar is one slot in the chart. Empty string = silent / non-harmonic.
 * - The renderer (ChordStaff/ScoreSheet) draws a uniform 4-bars-per-system
 *   grid from this array. The visual structure is therefore IDENTICAL
 *   regardless of what the harmonic analysis decides — only the chord
 *   text inside each fixed-position bar changes.
 *
 * Result: the harmonic engine can keep improving without ever breaking
 * layout, spacing, or system rendering.
 */
function buildDynamicSections(args: {
  introEmptyBars: number;
  bodyBars: number;
  energy: number; // 0..1 — higher → more frequent harmonic changes (fallback path only)
  chordEvents?: Array<{ chord: string; durationBeats?: number }> | null;
}): Section[] {
  const { introEmptyBars, bodyBars, energy, chordEvents } = args;

  // ---- Real analysis path: flat bar list, one section, no headers. ----
  const detectedBars = chordEvents?.flatMap((event) => {
    const bars = Math.max(1, Math.round((event.durationBeats ?? 4) / 4));
    return Array(bars).fill(event.chord ?? "");
  });
  if (detectedBars?.length) {
    const leadIn = Array(Math.max(0, introEmptyBars)).fill("");
    const allBars = [...leadIn, ...detectedBars];
    return [
      {
        name: "",
        bars: "",
        start: 1,
        chords: allBars,
        hideHeader: true,
      },
    ];
  }

  // ---- Fallback (no detected chords yet): also a single flat block. ----
  const PROG = [
    ["Cm7", "F7", "BbMaj7", "EbMaj7"],
    ["Aø7", "D7(b9)", "Gm7", "C7"],
    ["Fm7", "Bb7", "EbMaj7", "AbMaj7"],
    ["Dm7(b5)", "G7(b9)", "Cm7", "G7"],
  ];
  const leadIn = Array(Math.max(0, introEmptyBars)).fill("");
  const body: string[] = [];
  const total = Math.max(8, bodyBars);
  for (let i = 0; i < total; i++) {
    const prog = PROG[Math.floor(i / 4) % PROG.length];
    const splitChance = 0.18 + energy * 0.32;
    const r = ((i * 31 + 7) % 100) / 100;
    const count = r < splitChance * 0.35 ? 4 : r < splitChance ? 2 : 1;
    const slice: string[] = [];
    for (let c = 0; c < count; c++) slice.push(prog[(i + c) % prog.length]);
    body.push(slice.join(" "));
  }
  return [
    {
      name: "",
      bars: "",
      start: 1,
      chords: [...leadIn, ...body],
      hideHeader: true,
    },
  ];
}

export type Meter = { top: number; bottom: number };
// Detected meter — fixed per song (mock: 4/4).
export const DETECTED_METER: Meter = { top: 4, bottom: 4 };

export function usePlaybackEngine() {
  const [bpm, setBpm] = useState(120);
  const [tonicShift, setTonicShift] = useState(0);
  const [mode, setMode] = useState<"major" | "minor">("major");
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasPlayed, setHasPlayed] = useState(false);
  const [metronomeOn, setMetronomeOn] = useState(true);
  const [pianoGuideOn, setPianoGuideOn] = useState(true);
  const [midiOn, setMidiOn] = useState(true);
  // Dynamically-built layout (intro empty bars + variable chord density).
  // Falls back to BASE_SECTIONS until an analysis arrives.
  const [dynamicSections, setDynamicSections] = useState<Section[] | null>(null);
  const [usesAbsoluteChords, setUsesAbsoluteChords] = useState(false);
  // Seconds of audio that precede beat 1 of bar 1 (intro lead-in + downbeat
  // phase). The clock is anchored so audio.currentTime ≈ beatTime + offset.
  const [audioOffsetSec, setAudioOffsetSec] = useState(0);

  const meter = DETECTED_METER;

  const sections: Section[] = useMemo(() => {
    const base = dynamicSections ?? BASE_SECTIONS;
    if (dynamicSections && usesAbsoluteChords) return base;
    return base.map((s) => ({
      ...s,
      chords: s.chords.map((bar) =>
        splitBarChords(bar)
          .map((chord) => transposeChordName(chord, tonicShift))
          .join(" "),
      ),
    }));
  }, [tonicShift, dynamicSections, usesAbsoluteChords]);

  const flatBars = useMemo(
    () =>
      sections.flatMap((section, sectionIdx) =>
        section.chords.map((bar, barInSection) => ({ sectionIdx, barInSection, bar })),
      ),
    [sections],
  );
  const totalBars = flatBars.length;
  const totalBeats = totalBars * meter.top;

  // SINGLE MUSICAL CLOCK — one performance.now() anchor drives cursor, chords,
  // piano guide and metronome scheduling. Chords can change inside the bar.
  const positionBeatRef = useRef(0);
  const timingOriginRef = useRef<number>(0);
  const [totalBeatPosition, setTotalBeatPosition] = useState(0);
  const [timingOrigin, setTimingOrigin] = useState<number>(0);
  const [barStartTime, setBarStartTime] = useState<number>(0);

  useEffect(() => {
    if (!isPlaying) return;
    const msPerBeat = 60_000 / Math.max(40, bpm);
    const origin = performance.now() - positionBeatRef.current * msPerBeat;
    timingOriginRef.current = origin;
    setTimingOrigin(origin);

    let raf = 0;
    const loop = () => {
      const rawBeat = (performance.now() - timingOriginRef.current) / msPerBeat;
      const wrapped = ((rawBeat % totalBeats) + totalBeats) % totalBeats;
      const rawBar = Math.floor(rawBeat / meter.top);
      const exactBarStart = timingOriginRef.current + rawBar * meter.top * msPerBeat;

      positionBeatRef.current = wrapped;
      setTotalBeatPosition(wrapped);
      setBarStartTime(exactBarStart);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, bpm, meter.top, totalBeats]);

  const step = Math.floor(totalBeatPosition / meter.top);
  const beatFloat = totalBeatPosition % meter.top;
  const beat = Math.floor(beatFloat);
  const barProgress = beatFloat / meter.top;
  const msPerBeat = 60_000 / Math.max(40, bpm);

  const {
    sectionIdx,
    barInSection,
    currentChord,
    currentBarAbsolute,
    activeChordIndexInBar,
    currentChordStartBeat,
    currentChordEndBeat,
  } = useMemo(() => {
    const activeBar = flatBars[step] ?? flatBars[0];
    const chordsInBar = splitBarChords(activeBar.bar);
    const spans = chordSpansForBar(chordsInBar, meter.top);
    const activeSpanIndex = Math.max(
      0,
      spans.findIndex(
        (span, index) =>
          beatFloat >= span.startBeat && (beatFloat < span.endBeat || index === spans.length - 1),
      ),
    );
    const span = spans[activeSpanIndex] ?? spans[0];

    return {
      sectionIdx: activeBar.sectionIdx,
      barInSection: activeBar.barInSection,
      currentChord: span.chord,
      currentBarAbsolute: sections[activeBar.sectionIdx].start + activeBar.barInSection,
      activeChordIndexInBar: activeSpanIndex,
      currentChordStartBeat: span.startBeat,
      currentChordEndBeat: span.endBeat,
    };
  }, [beatFloat, flatBars, meter.top, sections, step]);

  const currentChordStartTime = barStartTime + currentChordStartBeat * msPerBeat;
  const currentChordEndTime = barStartTime + currentChordEndBeat * msPerBeat;
  const currentChordKey = `${currentBarAbsolute}:${activeChordIndexInBar}:${currentChord}`;

  const highlightPitchClasses = useMemo(() => chordPitchClasses(currentChord), [currentChord]);
  const highlightMidiNotes = useMemo(() => chordVoicingMidi(currentChord), [currentChord]);
  const keyLabel = useMemo(() => {
    const base = tonicLabel("C", tonicShift, true);
    return mode === "minor" ? `${base}m` : base;
  }, [tonicShift, mode]);

  const togglePlay = useCallback(() => {
    setIsPlaying((p) => {
      if (!p) {
        const now = performance.now();
        const origin = now - positionBeatRef.current * msPerBeat;
        timingOriginRef.current = origin;
        setTimingOrigin(origin);
        setBarStartTime(now - (positionBeatRef.current % meter.top) * msPerBeat);
        setHasPlayed(true);
      }
      return !p;
    });
  }, [meter.top, msPerBeat]);
  const transposeBy = useCallback(
    (n: number) => setTonicShift((t) => (((t + n) % 12) + 12) % 12),
    [],
  );
  const nudgeBpm = useCallback(
    (n: number) => setBpm((b) => Math.max(40, Math.min(240, b + n))),
    [],
  );

  const resetDetected = useCallback(() => {
    setIsPlaying(false);
    setHasPlayed(false);
    setBpm(120);
    setTonicShift(0);
    setMode("major");
    setDynamicSections(null);
    setUsesAbsoluteChords(false);
    setAudioOffsetSec(0);
    const now = performance.now();
    positionBeatRef.current = 0;
    timingOriginRef.current = now;
    setTimingOrigin(now);
    setTotalBeatPosition(0);
    setBarStartTime(now);
  }, []);

  const seekTo = useCallback(
    (absBar: number, beatOffset = 0) => {
      let acc = 0;
      for (const s of sections) {
        if (absBar >= s.start && absBar < s.start + s.chords.length) {
          const clampedOffset = Math.max(0, Math.min(meter.top - 0.0001, beatOffset));
          const newBeat = (acc + (absBar - s.start)) * meter.top + clampedOffset;
          const now = performance.now();
          positionBeatRef.current = newBeat;
          timingOriginRef.current = now - newBeat * msPerBeat;
          setTimingOrigin(timingOriginRef.current);
          setTotalBeatPosition(newBeat);
          setBarStartTime(now - clampedOffset * msPerBeat);
          return;
        }
        acc += s.chords.length;
      }
    },
    [msPerBeat, sections, meter.top],
  );

  const setPlaying = useCallback(
    (playing: boolean) => {
      setIsPlaying((current) => {
        if (current === playing) return current;
        if (playing) {
          const now = performance.now();
          const origin = now - positionBeatRef.current * msPerBeat;
          timingOriginRef.current = origin;
          setTimingOrigin(origin);
          setBarStartTime(now - (positionBeatRef.current % meter.top) * msPerBeat);
          setHasPlayed(true);
        }
        return playing;
      });
    },
    [meter.top, msPerBeat],
  );

  const applyAnalysisMock = useCallback(() => {
    const shifts = [-2, -1, 1, 2, 3, 5];
    const bpms = [88, 96, 104, 112, 128, 140];
    setTonicShift(shifts[Math.floor(Math.random() * shifts.length)]);
    setBpm(bpms[Math.floor(Math.random() * bpms.length)]);
    const now = performance.now();
    positionBeatRef.current = 0;
    timingOriginRef.current = now;
    setTimingOrigin(now);
    setTotalBeatPosition(0);
    setBarStartTime(now);
  }, []);

  /**
   * Apply lightweight detected analysis (BPM / key / downbeat / harmonic
   * start / duration) to the live engine. Single entrypoint the audio
   * pipeline uses to make the chart, click and cursor breathe with the
   * real track.
   */
  const applyDetected = useCallback(
    (detected: {
      bpm?: number | null;
      key?: string | null;
      energy?: number | null;
      downbeatOffset?: number | null;
      harmonicStart?: number | null;
      durationSec?: number | null;
      chords?: Array<{ time: number; chord: string; durationBeats?: number }> | null;
    }) => {
      const nextBpm =
        detected.bpm && isFinite(detected.bpm)
          ? Math.max(40, Math.min(240, Math.round(detected.bpm)))
          : null;
      if (nextBpm) setBpm(nextBpm);
      if (detected.key) {
        const m = detected.key.match(/^([A-G])(#|b)?/);
        if (m) {
          const map: Record<string, number> = {
            C: 0,
            "C#": 1,
            Db: 1,
            D: 2,
            "D#": 3,
            Eb: 3,
            E: 4,
            F: 5,
            "F#": 6,
            Gb: 6,
            G: 7,
            "G#": 8,
            Ab: 8,
            A: 9,
            "A#": 10,
            Bb: 10,
            B: 11,
          };
          const root = (m[1] + (m[2] ?? "")) as keyof typeof map;
          const pc = map[root];
          if (pc !== undefined) setTonicShift(pc);
        }
        if (/minor/i.test(detected.key)) setMode("minor");
        else if (/major/i.test(detected.key)) setMode("major");
      }
      const usedBpm = nextBpm ?? bpm;
      const beatSec = 60 / Math.max(40, usedBpm);
      const barSec = beatSec * meter.top;
      const harmonicStart = Math.max(0, detected.harmonicStart ?? 0);
      const downbeatOffset = Math.max(0, detected.downbeatOffset ?? 0);
      setAudioOffsetSec(downbeatOffset);
      const introEmptyBars = Math.min(
        16,
        Math.max(0, Math.round((harmonicStart - downbeatOffset) / barSec)),
      );
      const chordEvents = detected.chords?.length
        ? detected.chords.map((event) => ({
            chord: event.chord,
            durationBeats: event.durationBeats,
          }))
        : null;
      const totalSec = detected.durationSec ?? null;
      const totalAvailableBars =
        totalSec && totalSec > 0
          ? Math.max(8, Math.floor((totalSec - downbeatOffset) / barSec))
          : 32;
      const bodyBars = Math.max(8, totalAvailableBars - introEmptyBars);
      const built = buildDynamicSections({
        introEmptyBars,
        bodyBars: Math.min(48, bodyBars),
        energy: Math.max(0, Math.min(1, detected.energy ?? 0.4)),
        chordEvents,
      });
      setUsesAbsoluteChords(!!chordEvents?.length);
      setDynamicSections(built);
    },
    [bpm, meter.top],
  );

  /**
   * Re-anchor the musical clock to the audio element's current time. Called
   * when ▶ is pressed so the first click + cursor frame lands on the same
   * instant the audio resumes — eliminates the "two clocks" feel.
   */
  const anchorToAudioTime = useCallback(
    (audioTimeSec: number) => {
      const ms = 60_000 / Math.max(40, bpm);
      const beatSec = ms / 1000;
      const beatPos = Math.max(0, (audioTimeSec - audioOffsetSec) / beatSec);
      const wrapped = totalBeats > 0 ? ((beatPos % totalBeats) + totalBeats) % totalBeats : beatPos;
      const now = performance.now();
      positionBeatRef.current = wrapped;
      timingOriginRef.current = now - wrapped * ms;
      setTimingOrigin(timingOriginRef.current);
      setTotalBeatPosition(wrapped);
      setBarStartTime(now - (wrapped % meter.top) * ms);
      setHasPlayed(true);
    },
    [bpm, audioOffsetSec, meter.top, totalBeats],
  );

  return {
    bpm,
    tonicShift,
    meter,
    isPlaying,
    hasPlayed,
    step,
    totalBeatPosition,
    beat,
    beatFloat,
    barProgress,
    barStartTime,
    timingOrigin,
    currentChordKey,
    currentChordStartBeat,
    currentChordEndBeat,
    currentChordStartTime,
    currentChordEndTime,
    activeChordIndexInBar,
    totalBars,
    sections,
    sectionIdx,
    barInSection,
    currentChord,
    currentBarAbsolute,
    highlightPitchClasses,
    highlightMidiNotes,
    keyLabel,
    metronomeOn,
    pianoGuideOn,
    midiOn,
    setMetronomeOn,
    setPianoGuideOn,
    setMidiOn,
    togglePlay,
    setPlaying,
    nudgeBpm,
    transposeBy,
    seekTo,
    resetDetected,
    applyAnalysisMock,
    applyDetected,
    anchorToAudioTime,
    audioOffsetSec,
  };
}

export type PlaybackEngine = ReturnType<typeof usePlaybackEngine>;
