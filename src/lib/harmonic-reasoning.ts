/**
 * Stage 4 — Musical reasoning layer.
 *
 * Sits on top of the raw per-bar chord candidates produced by chroma
 * analysis. Instead of choosing the locally-best chord for each bar in
 * isolation, this module performs a Viterbi-style search over the whole
 * song so the final progression is musically coherent: diatonic to the
 * detected key, smooth voice-leading, and respectful of cadences
 * (ii–V–I, V–I, deceptive V–vi, etc.).
 *
 * Inputs are intentionally generic — a list of bars where each bar holds
 * either a small set of candidate chords (with raw scores) or `null`
 * meaning "no harmony here, leave empty". The output is the same length
 * with the chord names rewritten using the best globally-consistent path.
 */

const PITCH_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const PITCH_INDEX: Record<string, number> = {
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

export type ChordCandidate = { chord: string; score: number };
export type BarCandidates = {
  /** Empty / non-harmonic bar (intro, FX, drums-only). */
  empty: boolean;
  /** Sorted descending by score; may be empty when `empty` is true. */
  candidates: ChordCandidate[];
  /** Average confidence the chroma stage had for this bar. */
  confidence: number;
};

type ParsedChord = {
  name: string;
  root: number;
  quality: "maj" | "min" | "dom7" | "min7" | "maj7" | "dim" | "halfdim" | "other";
};

function parseChord(name: string): ParsedChord | null {
  if (!name) return null;
  const m = name.match(/^([A-G])(#|b)?(.*)$/);
  if (!m) return null;
  const rootName = m[1] + (m[2] ?? "");
  const root = PITCH_INDEX[rootName];
  if (root === undefined) return null;
  const tail = m[3] ?? "";
  let quality: ParsedChord["quality"] = "maj";
  if (/maj7|Maj7/.test(tail)) quality = "maj7";
  else if (/m7b5|ø/.test(tail)) quality = "halfdim";
  else if (/dim/.test(tail)) quality = "dim";
  else if (/m7/.test(tail)) quality = "min7";
  else if (/^m(?!aj)/.test(tail)) quality = "min";
  else if (/7/.test(tail)) quality = "dom7";
  return { name, root, quality };
}

/** Diatonic chords of a major or minor key, expressed as scale degrees (0=I). */
type Roman =
  | "I"
  | "ii"
  | "iii"
  | "IV"
  | "V"
  | "vi"
  | "vii"
  | "i"
  | "iv"
  | "v"
  | "VI"
  | "VII"
  | "III";

const MAJOR_DEGREES: Array<{
  semitone: number;
  roman: Roman;
  quality: ParsedChord["quality"][];
}> = [
  { semitone: 0, roman: "I", quality: ["maj", "maj7"] },
  { semitone: 2, roman: "ii", quality: ["min", "min7"] },
  { semitone: 4, roman: "iii", quality: ["min", "min7"] },
  { semitone: 5, roman: "IV", quality: ["maj", "maj7"] },
  { semitone: 7, roman: "V", quality: ["maj", "dom7"] },
  { semitone: 9, roman: "vi", quality: ["min", "min7"] },
  { semitone: 11, roman: "vii", quality: ["dim", "halfdim"] },
];

const MINOR_DEGREES: Array<{
  semitone: number;
  roman: Roman;
  quality: ParsedChord["quality"][];
}> = [
  { semitone: 0, roman: "i", quality: ["min", "min7"] },
  { semitone: 2, roman: "ii", quality: ["halfdim", "dim", "min", "min7"] },
  { semitone: 3, roman: "III", quality: ["maj", "maj7"] },
  { semitone: 5, roman: "iv", quality: ["min", "min7"] },
  { semitone: 7, roman: "V", quality: ["maj", "dom7", "min", "min7"] },
  { semitone: 8, roman: "VI", quality: ["maj", "maj7"] },
  { semitone: 10, roman: "VII", quality: ["maj", "dom7"] },
];

function romanFor(chord: ParsedChord, tonic: number, mode: "major" | "minor"): Roman | null {
  const degrees = mode === "major" ? MAJOR_DEGREES : MINOR_DEGREES;
  const interval = (chord.root - tonic + 12) % 12;
  const match = degrees.find((d) => d.semitone === interval);
  if (!match) return null;
  return match.roman;
}

/**
 * Diatonic / functional bonus. Diatonic chords with the expected quality
 * get the largest reward; diatonic root with the wrong quality (e.g. major
 * V in a minor key) still gets a smaller reward because it's a common
 * borrowed / dominant-functional choice.
 */
function diatonicBonus(chord: ParsedChord, tonic: number, mode: "major" | "minor"): number {
  const degrees = mode === "major" ? MAJOR_DEGREES : MINOR_DEGREES;
  const interval = (chord.root - tonic + 12) % 12;
  const match = degrees.find((d) => d.semitone === interval);
  if (!match) return -0.45; // non-diatonic root → strong penalty
  if (match.quality.includes(chord.quality)) return 0.55; // expected
  return 0.1; // diatonic root, unusual quality
}

/**
 * Functional transition score. Encourages canonical motion (V→I, ii→V,
 * IV→V, vi→IV, I→vi, etc.) and discourages random hops between unrelated
 * roots. The numbers are deliberately small so the local chroma score
 * still dominates when the audio is unambiguous, but they tilt borderline
 * cases toward musically sensible progressions.
 */
function transitionBonus(
  prev: ParsedChord,
  next: ParsedChord,
  tonic: number,
  mode: "major" | "minor",
): number {
  if (prev.root === next.root && prev.quality === next.quality) return 0.25; // staying
  const prevRoman = romanFor(prev, tonic, mode);
  const nextRoman = romanFor(next, tonic, mode);
  const interval = (next.root - prev.root + 12) % 12;

  let bonus = 0;
  // Voice leading — small root motion is generally smoother than tritones.
  const semitoneDist = Math.min(interval, 12 - interval);
  bonus += semitoneDist <= 2 ? 0.08 : semitoneDist === 5 || semitoneDist === 7 ? 0.18 : -0.05;
  if (semitoneDist === 6) bonus -= 0.2; // tritone hops are rare

  if (prevRoman && nextRoman) {
    const pair = `${prevRoman}->${nextRoman}`;
    const strong = new Set([
      "V->I",
      "V->i",
      "ii->V",
      "IV->V",
      "IV->I",
      "vi->IV",
      "I->vi",
      "I->IV",
      "V->vi", // deceptive
      "ii->I",
      "iv->V",
      "VII->III",
      "III->VI",
      "VI->ii",
      "i->iv",
      "i->VI",
    ]);
    if (strong.has(pair)) bonus += 0.45;
    // Penalize moves out of and back into the key with nothing functional.
    if (!prevRoman || !nextRoman) bonus -= 0.1;
  } else {
    bonus -= 0.15;
  }

  return bonus;
}

export type ReasonOptions = {
  key: string | null; // "C major" / "F# minor"
  /** Minimum local chroma score required before a bar is even considered. */
  minBarScore?: number;
  /** Extra reward for keeping the same harmony across bars. */
  stayBonus?: number;
  /** Extra cost for changing harmony; raises the evidence needed for a new chord. */
  changePenalty?: number;
};

function parseKey(key: string | null): { tonic: number; mode: "major" | "minor" } | null {
  if (!key) return null;
  const m = key.match(/^([A-G])(#|b)?\s*(major|minor)?$/i);
  if (!m) return null;
  const root = PITCH_INDEX[m[1] + (m[2] ?? "")];
  if (root === undefined) return null;
  const mode = m[3]?.toLowerCase() === "minor" ? "minor" : "major";
  return { tonic: root, mode };
}

/**
 * Run Viterbi over the candidate lattice. Returns the same array length with
 * each bar resolved to a single chord name (or `""` for non-harmonic bars).
 */
export function reasonProgression(
  bars: BarCandidates[],
  options: ReasonOptions,
): Array<{ chord: string; roman: Roman | null }> {
  const keyInfo = parseKey(options.key);
  const tonic = keyInfo?.tonic ?? 0;
  const mode = keyInfo?.mode ?? "major";
  const stayBonus = options.stayBonus ?? 0.55;
  const changePenalty = options.changePenalty ?? 0.38;

  // Pre-parse candidates and apply diatonic prior so the lattice already
  // reflects "musical plausibility in this key" before transitions kick in.
  const lattice = bars.map((bar) => {
    if (bar.empty || bar.candidates.length === 0) return [];
    return bar.candidates
      .map((c) => {
        const parsed = parseChord(c.chord);
        if (!parsed) return null;
        const prior = keyInfo ? diatonicBonus(parsed, tonic, mode) : 0;
        return {
          parsed,
          // local emission score = chroma score + diatonic prior weighted by
          // how confident the chroma stage was for this bar
          local: c.score + prior * (0.5 + bar.confidence * 0.5),
        };
      })
      .filter((v): v is { parsed: ParsedChord; local: number } => v !== null);
  });

  // Viterbi. We allow non-harmonic bars to break the chain — when a bar is
  // empty we just reset the trellis and start fresh on the next harmonic bar.
  type Cell = { score: number; prevIndex: number };
  let prevColumn: Cell[] | null = null;
  let prevChoices: Array<{ parsed: ParsedChord; local: number }> | null = null;
  const back: Array<Cell[] | null> = lattice.map(() => null);

  for (let i = 0; i < lattice.length; i++) {
    const choices = lattice[i];
    if (choices.length === 0) {
      prevColumn = null;
      prevChoices = null;
      back[i] = null;
      continue;
    }
    const column: Cell[] = choices.map((choice, idx) => {
      if (!prevColumn || !prevChoices) {
        return { score: choice.local, prevIndex: -1 };
      }
      let bestScore = -Infinity;
      let bestPrev = 0;
      for (let p = 0; p < prevColumn.length; p++) {
        const sameHarmony =
          prevChoices[p].parsed.root === choice.parsed.root &&
          prevChoices[p].parsed.quality === choice.parsed.quality;
        const trans = keyInfo
          ? transitionBonus(prevChoices[p].parsed, choice.parsed, tonic, mode)
          : 0;
        const stability = sameHarmony ? stayBonus : -changePenalty;
        const s = prevColumn[p].score + choice.local + trans + stability;
        if (s > bestScore) {
          bestScore = s;
          bestPrev = p;
        }
      }
      void idx;
      return { score: bestScore, prevIndex: bestPrev };
    });
    back[i] = column;
    prevColumn = column;
    prevChoices = choices;
  }

  // Decode — walk backwards from the last non-empty bar of every contiguous
  // harmonic segment.
  const out: Array<{ chord: string; roman: Roman | null }> = bars.map(() => ({
    chord: "",
    roman: null,
  }));
  let i = lattice.length - 1;
  while (i >= 0) {
    if (lattice[i].length === 0) {
      i--;
      continue;
    }
    // Find the end of this segment.
    const segEnd = i;
    while (i >= 0 && lattice[i].length > 0) i--;
    const segStart = i + 1;
    // Pick best terminal cell.
    const endCol = back[segEnd];
    if (!endCol) continue;
    let bestIdx = 0;
    let bestScore = -Infinity;
    for (let k = 0; k < endCol.length; k++) {
      if (endCol[k].score > bestScore) {
        bestScore = endCol[k].score;
        bestIdx = k;
      }
    }
    // Walk back through the segment.
    let idx = bestIdx;
    for (let b = segEnd; b >= segStart; b--) {
      const col = back[b];
      const choices = lattice[b];
      if (!col || !choices[idx]) break;
      const chord = choices[idx].parsed;
      const roman = keyInfo ? romanFor(chord, tonic, mode) : null;
      out[b] = { chord: chord.name, roman };
      idx = col[idx].prevIndex >= 0 ? col[idx].prevIndex : 0;
    }
  }
  return out;
}

/**
 * Post-pass: collapse trivial 1-bar deviations that don't form a cadence.
 * e.g.  Cmaj7 | Cmaj7 | Fmaj7 | Cmaj7  → fine
 *       Cmaj7 | Cmaj7 | Eb    | Cmaj7  → flatten the Eb to Cmaj7 (likely
 *       a chroma artifact, no functional role).
 */
export function smoothShortDeviations(
  resolved: Array<{ chord: string; roman: Roman | null }>,
): Array<{ chord: string; roman: Roman | null }> {
  const out = resolved.map((r) => ({ ...r }));
  for (let i = 1; i < out.length - 1; i++) {
    const prev = out[i - 1];
    const cur = out[i];
    const next = out[i + 1];
    if (!cur.chord || !prev.chord || !next.chord) continue;
    if (prev.chord !== next.chord || prev.chord === cur.chord) continue;
    // Single-bar outlier surrounded by the same chord: keep it only if it
    // looks like a dominant approach (V of next) or a passing diatonic move.
    const curParsed = parseChord(cur.chord);
    const nextParsed = parseChord(next.chord);
    if (!curParsed || !nextParsed) {
      out[i] = { ...prev };
      continue;
    }
    const isDominantApproach =
      (curParsed.quality === "dom7" || curParsed.quality === "maj") &&
      (nextParsed.root - curParsed.root + 12) % 12 === 5;
    const isDiatonicNeighbor = cur.roman && ["ii", "IV", "V", "vi"].includes(cur.roman);
    if (!isDominantApproach && !isDiatonicNeighbor) {
      out[i] = { ...prev };
    }
  }
  return out;
}

/**
 * Temporal stabilizer: keep harmony parked unless a new chord survives for at
 * least two bars, or it is a clear dominant/cadential approach. This removes
 * chord flicker caused by anticipations, bass movement, ornaments, or pads.
 */
export function stabilizeHarmonicDurations(
  resolved: Array<{ chord: string; roman: Roman | null }>,
): Array<{ chord: string; roman: Roman | null }> {
  const out = resolved.map((r) => ({ ...r }));
  let i = 0;
  while (i < out.length) {
    const current = out[i];
    if (!current.chord) {
      i++;
      continue;
    }
    let end = i + 1;
    while (end < out.length && out[end].chord === current.chord) end++;
    const len = end - i;
    if (len === 1 && i > 0 && end < out.length && out[i - 1].chord && out[end].chord) {
      const curParsed = parseChord(current.chord);
      const nextParsed = parseChord(out[end].chord);
      const isDominantPickup =
        !!curParsed &&
        !!nextParsed &&
        (curParsed.quality === "dom7" || curParsed.quality === "maj") &&
        (nextParsed.root - curParsed.root + 12) % 12 === 5;
      if (!isDominantPickup) out[i] = { ...out[i - 1] };
    }
    i = end;
  }
  return out;
}

export const __PITCH_NAMES = PITCH_NAMES;
