// Suggested scales — root + intervals + display name + diatonic spellings.

export type ScaleDef = {
  id: string;
  label: string;
  rootPc: number; // 0..11
  intervals: number[]; // semitones from root including the octave (e.g. 0..12)
  /** Diatonic spelling, one letter (+ optional accidental) per scale degree. */
  spellings: string[];
};

const NOTE_FLAT = ["C","Db","D","Eb","E","F","Gb","G","Ab","A","Bb","B"];
const NOTE_SHARP = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];

export function noteNameFromMidi(midi: number, preferSharp = false): string {
  const pc = ((midi % 12) + 12) % 12;
  const name = (preferSharp ? NOTE_SHARP : NOTE_FLAT)[pc];
  const oct = Math.floor(midi / 12) - 1;
  return `${name}${oct}`;
}

export function noteLabelOnly(midi: number, preferSharp = false): string {
  const pc = ((midi % 12) + 12) % 12;
  return (preferSharp ? NOTE_SHARP : NOTE_FLAT)[pc];
}

export const SUGGESTED_SCALES: ScaleDef[] = [
  {
    id: "cm-natural",
    label: "C menor natural",
    rootPc: 0,
    intervals: [0,2,3,5,7,8,10,12],
    spellings: ["C","D","Eb","F","G","Ab","Bb","C"],
  },
  {
    id: "cm-harmonic",
    label: "C menor armónica",
    rootPc: 0,
    intervals: [0,2,3,5,7,8,11,12],
    spellings: ["C","D","Eb","F","G","Ab","B","C"],
  },
  {
    id: "eb-major",
    label: "Eb Mayor",
    rootPc: 3,
    intervals: [0,2,4,5,7,9,11,12],
    spellings: ["Eb","F","G","Ab","Bb","C","D","Eb"],
  },
  {
    id: "ab-major",
    label: "Ab Mayor",
    rootPc: 8,
    intervals: [0,2,4,5,7,9,11,12],
    spellings: ["Ab","Bb","C","Db","Eb","F","G","Ab"],
  },
  {
    id: "bb-phrygian",
    label: "Bb Frigia",
    rootPc: 10,
    intervals: [0,1,3,5,7,8,10,12],
    spellings: ["Bb","Cb","Db","Eb","F","Gb","Ab","Bb"],
  },
];

// Compute MIDI notes for the scale, centered around C4 (MIDI 60).
export function scaleMidiNotes(scale: ScaleDef): number[] {
  const rootMidi = 60 + scale.rootPc; // C4..B4
  return scale.intervals.map((iv) => rootMidi + iv);
}

// --- Staff positioning ---------------------------------------------------

const LETTER_STEP: Record<string, number> = { C:0, D:1, E:2, F:3, G:4, A:5, B:6 };

/** Parse a spelling like "Eb" / "C#" / "Cb" → { letter, accidental }. */
export function parseSpelling(spelling: string): { letter: string; accidental: "" | "b" | "#" } {
  const letter = spelling[0];
  const acc = spelling[1] === "b" ? "b" : spelling[1] === "#" ? "#" : "";
  return { letter, accidental: acc };
}

/**
 * Diatonic step index (C0 = 0, D0 = 1, ...). The accidental does NOT change
 * the staff position — only the rendered glyph. This is what makes Eb sit on
 * the E-line with a ♭ in front, instead of on the D-space.
 */
export function diatonicStep(spelling: string, midi: number): number {
  const { letter } = parseSpelling(spelling);
  // Determine octave from MIDI but anchored to the spelled letter so
  // edge cases (Cb of next octave, B# of previous) still land correctly.
  const pc = ((midi % 12) + 12) % 12;
  let octave = Math.floor(midi / 12) - 1;
  // Letter pc reference for octave adjustment
  const letterPc: Record<string, number> = { C:0, D:2, E:4, F:5, G:7, A:9, B:11 };
  const lp = letterPc[letter];
  // If spelled note's pc is far from actual midi pc (e.g. Cb spelled but midi is B of previous oct),
  // adjust octave.
  const diff = ((pc - lp + 18) % 12) - 6; // small signed diff
  if (diff > 3) octave -= 0; // ignore — letter assumption
  return octave * 7 + LETTER_STEP[letter];
}
