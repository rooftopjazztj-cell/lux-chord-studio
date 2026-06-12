// Mock music theory helpers — no real audio analysis, just enough to drive the UI.

export const NOTE_NAMES_FLAT = [
  "C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B",
] as const;

const NOTE_INDEX: Record<string, number> = {
  C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5,
  "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11,
};

const QUALITIES: Record<string, number[]> = {
  "": [0, 4, 7],
  maj: [0, 4, 7],
  Maj: [0, 4, 7],
  m: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  "7": [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  Maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  m7b5: [0, 3, 6, 10],
  dim7: [0, 3, 6, 9],
};

const QUAL_KEYS = ["maj7", "Maj7", "m7b5", "dim7", "m7", "7", "maj", "Maj", "m", "dim", "aug", ""];

function parseRoot(s: string): [number, string] {
  const len = s.length > 1 && (s[1] === "#" || s[1] === "b") ? 2 : 1;
  const name = s.slice(0, len);
  const idx = NOTE_INDEX[name];
  return [idx ?? 0, s.slice(len)];
}

function chordIntervals(chord: string): { root: number; intervals: number[] } {
  const [root, rest] = parseRoot(chord);
  const q = rest
    .replace(/\(b5\)/g, "b5")
    .replace(/\(.*?\)/g, "")
    .replace(/ø7?/g, "m7b5");
  const found = QUAL_KEYS.find((k) => q.startsWith(k)) ?? "";
  const intervals = QUALITIES[found] ?? [0, 4, 7];
  return { root, intervals };
}

export function chordPitchClasses(chord: string): number[] {
  if (!chord || !chord.trim()) return [];
  const { root, intervals } = chordIntervals(chord);
  return intervals.map((i) => (i + root + 12) % 12);
}

/**
 * Build an absolute MIDI voicing for a chord starting from its real root.
 * The root is placed in octave 3 (MIDI 48..59) so the whole chord reads as
 * a single clean position rising from the root — Cm7 → C3 Eb3 G3 Bb3,
 * Fm7 → F3 Ab3 C4 Eb4, BbMaj7 → Bb3 D4 F4 A4.
 */
export function chordVoicingMidi(chord: string): number[] {
  if (!chord || !chord.trim()) return [];
  const { root, intervals } = chordIntervals(chord);
  const rootMidi = 48 + root; // C3..B3
  return intervals.map((i) => rootMidi + i);
}

export type ChordSpan = {
  chord: string;
  startBeat: number;
  endBeat: number;
};

export function splitBarChords(bar: string): string[] {
  return bar.trim().split(/\s+/).filter(Boolean);
}

export function chordSpansForBar(chords: string[], beatsPerBar: number): ChordSpan[] {
  const safeBeats = Math.max(1, beatsPerBar);
  // Empty bar — no harmony. Return one transparent placeholder span so
  // beat/seek math still works, but the chord label is empty.
  if (chords.length === 0) {
    return [{ chord: "", startBeat: 0, endBeat: safeBeats }];
  }
  if (chords.length === 1) {
    return [{ chord: chords[0] ?? "", startBeat: 0, endBeat: safeBeats }];
  }

  if (safeBeats % chords.length === 0) {
    const span = safeBeats / chords.length;
    return chords.map((chord, index) => ({
      chord,
      startBeat: index * span,
      endBeat: (index + 1) * span,
    }));
  }

  if (chords.length <= safeBeats) {
    return chords.map((chord, index) => ({
      chord,
      startBeat: index,
      endBeat: index === chords.length - 1 ? safeBeats : index + 1,
    }));
  }

  const span = safeBeats / chords.length;
  return chords.map((chord, index) => ({
    chord,
    startBeat: index * span,
    endBeat: (index + 1) * span,
  }));
}

export function transposeChordName(chord: string, semis: number): string {
  const [root, rest] = parseRoot(chord);
  const newRoot = ((root + semis) % 12 + 12) % 12;
  return NOTE_NAMES_FLAT[newRoot] + rest;
}

export function transposeKeyName(key: string, semis: number): string {
  return transposeChordName(key, semis);
}

// Friendly absolute key name for the header (Cm by default at shift 0)
export function tonicLabel(baseRoot: string, semis: number, isMinor = true): string {
  const [root] = parseRoot(baseRoot);
  const newRoot = ((root + semis) % 12 + 12) % 12;
  return NOTE_NAMES_FLAT[newRoot] + (isMinor ? "m" : "");
}
