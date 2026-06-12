/**
 * Stage 3 — Lightweight musical analysis.
 *
 * Real DSP, intentionally simple and fast so it runs in the browser
 * without freezing the UI. The goal is *useful approximation*, not
 * forensic accuracy. Better models can be swapped in behind the same
 * `analyzeAudio` entrypoint later.
 *
 *  - BPM: energy-based onset envelope + autocorrelation (60–180 BPM).
 *  - Key: Krumhansl–Schmuckler chroma profile correlation.
 *  - Energy: average RMS of the onset envelope, mapped to 0..1.
 */

export type AudioAnalysisResult = {
  bpm: number | null;
  key: string | null;
  energy: number | null; // 0..1 (subjective rhythmic energy)
  /** Duration returned by the backend; useful when the source is a YouTube URL. */
  durationSec?: number | null;
  /** Seconds from t=0 to the first detected strong downbeat. */
  downbeatOffset: number | null;
  /** Seconds from t=0 to the first frame with real tonal/harmonic content. */
  harmonicStart: number | null;
  /** Beat/bar-aligned harmonic events. One event usually represents one full compás. */
  chords: Array<{ time: number; chord: string; durationBeats?: number }> | null;
  status: "idle" | "pending" | "ready" | "error";
};

export const EMPTY_ANALYSIS: AudioAnalysisResult = {
  bpm: null,
  key: null,
  energy: null,
  downbeatOffset: null,
  harmonicStart: null,
  chords: null,
  status: "idle",
};

const PITCH_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

// Krumhansl–Schmuckler key profiles.
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export async function decodeAudioFile(file: File): Promise<AudioBuffer | null> {
  if (typeof window === "undefined") return null;
  const Ctx =
    (
      window as unknown as {
        AudioContext?: typeof AudioContext;
        webkitAudioContext?: typeof AudioContext;
      }
    ).AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  const ctx = new Ctx();
  try {
    const buf = await file.arrayBuffer();
    return await ctx.decodeAudioData(buf.slice(0));
  } catch {
    return null;
  } finally {
    ctx.close().catch(() => {});
  }
}

/** Downmix to mono Float32Array. */
function toMono(buffer: AudioBuffer): Float32Array {
  const n = buffer.length;
  const ch = buffer.numberOfChannels;
  if (ch === 1) return buffer.getChannelData(0);
  const out = new Float32Array(n);
  for (let c = 0; c < ch; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < n; i++) out[i] += data[i];
  }
  for (let i = 0; i < n; i++) out[i] /= ch;
  return out;
}

/**
 * Energy-based BPM detector.
 * Builds a coarse onset envelope (~86 Hz), autocorrelates over a BPM range,
 * and returns the lag with the strongest periodicity.
 */
export function detectBpm(buffer: AudioBuffer): number | null {
  const sr = buffer.sampleRate;
  if (!sr) return null;
  const mono = toMono(buffer);
  // Limit to first 60 s — plenty for stable tempo, keeps runtime bounded.
  const maxSamples = Math.min(mono.length, sr * 60);
  const winSize = Math.max(256, Math.floor(sr / 86)); // ~11.6 ms windows
  const frames = Math.floor(maxSamples / winSize);
  if (frames < 32) return null;
  const fullEnv = new Float32Array(frames);
  const lowEnv = new Float32Array(frames);
  const lowpassCutoff = 150;
  const alpha = (2 * Math.PI * lowpassCutoff) / (sr + 2 * Math.PI * lowpassCutoff);
  let lowState = 0;
  for (let f = 0; f < frames; f++) {
    let fullSum = 0;
    let lowSum = 0;
    const off = f * winSize;
    for (let i = 0; i < winSize; i++) {
      const v = mono[off + i];
      lowState += alpha * (v - lowState);
      fullSum += v * v;
      lowSum += lowState * lowState;
    }
    fullEnv[f] = Math.sqrt(fullSum / winSize);
    lowEnv[f] = Math.sqrt(lowSum / winSize);
  }

  const onsetFrom = (env: Float32Array, smoothFrames: number, gate = 0.35) => {
    const raw = new Float32Array(frames);
    for (let i = 1; i < frames; i++) raw[i] = Math.max(0, env[i] - env[i - 1]);
    const smooth = new Float32Array(frames);
    for (let i = 0; i < frames; i++) {
      let sum = 0;
      let count = 0;
      for (let d = -smoothFrames; d <= smoothFrames; d++) {
        const idx = i + d;
        if (idx < 0 || idx >= frames) continue;
        sum += raw[idx];
        count++;
      }
      smooth[i] = count ? sum / count : raw[i];
    }
    let mean = 0;
    for (let i = 0; i < frames; i++) mean += smooth[i];
    mean /= frames;
    let variance = 0;
    for (let i = 0; i < frames; i++) variance += (smooth[i] - mean) ** 2;
    const std = Math.sqrt(variance / frames) || 1;
    for (let i = 0; i < frames; i++) smooth[i] = Math.max(0, (smooth[i] - mean) / std - gate);
    return smooth;
  };

  // Stronger smoothing/gating on the full band prevents hi-hats and small
  // consonants from becoming the tempo. Low-end onsets carry the main groove.
  const lowOnset = onsetFrom(lowEnv, 3, 0.18);
  const fullOnset = onsetFrom(fullEnv, 5, 0.55);
  const onset = new Float32Array(frames);
  for (let i = 0; i < frames; i++) onset[i] = lowOnset[i] * 1.65 + fullOnset[i] * 0.45;

  const framesPerSec = sr / winSize;
  // Search a wide lag window, then pick the best *musical* tempo octave.
  const minBpm = 50;
  const maxBpm = 220;
  const minLag = Math.floor((60 / maxBpm) * framesPerSec);
  const maxLag = Math.floor((60 / minBpm) * framesPerSec);

  // Collect autocorrelation scores per lag for octave-aware selection.
  const scores: number[] = new Array(maxLag + 1).fill(0);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    const end = frames - lag;
    for (let i = 0; i < end; i++) s += onset[i] * onset[i + lag];
    scores[lag] = s;
  }

  // Bias toward the musical pulse band rather than subdivisions. A pure
  // autocorrelation peak often lands on hi-hats or 8th/16th-note motion; this
  // narrower prior intentionally favors the stable body groove around 80–110.
  const idealBpm = 96;
  const logSigma = Math.log(2) / 3.2;
  let bestLag = -1;
  let bestScore = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const candidate = (60 * framesPerSec) / lag;
    const harmonicScore =
      scores[lag] +
      (lag * 2 <= maxLag ? scores[lag * 2] * 0.55 : 0) +
      (lag * 4 <= maxLag ? scores[lag * 4] * 0.18 : 0) -
      (lag > minLag * 2 ? scores[Math.round(lag / 2)] * 0.28 : 0);
    const weight = Math.exp(-0.5 * Math.pow(Math.log(candidate / idealBpm) / logSigma, 2));
    const subdivisionPenalty = candidate > 118 ? 0.72 : candidate > 108 ? 0.9 : 1;
    const weighted = harmonicScore * weight * subdivisionPenalty;
    if (weighted > bestScore) {
      bestScore = weighted;
      bestLag = lag;
    }
  }
  if (bestLag < 1) return null;
  let bpm = (60 * framesPerSec) / bestLag;
  // Common failure mode in bolero/balada/pop: the detector locks to a 4:3
  // subdivision layer (e.g. 128) while the readable harmonic pulse is ~96.
  // If that slower pulse has real support, prefer it for charting.
  const slowerPulseLag = Math.round((bestLag * 4) / 3);
  if (
    bpm >= 118 &&
    bpm <= 138 &&
    slowerPulseLag <= maxLag &&
    scores[slowerPulseLag] > scores[bestLag] * 0.18
  ) {
    bpm *= 0.75;
  }
  // Final musical snap — keep tempo in the comfortable performance range.
  while (bpm < 70) bpm *= 2;
  while (bpm > 140) bpm /= 2;
  return Math.round(bpm);
}

/** Build a 12-bin chroma vector via a tiny Goertzel bank across octaves A2..A6. */
function chromaVector(buffer: AudioBuffer): Float32Array {
  const sr = buffer.sampleRate;
  const mono = toMono(buffer);
  // Use the middle ~30 s to skip intros/outros.
  const total = mono.length;
  const start = Math.floor(total * 0.15);
  const end = Math.min(total, start + sr * 30);
  const N = end - start;
  if (N < sr) return new Float32Array(12);

  const chroma = new Float32Array(12);
  // 5 octaves covering common harmonic content.
  const octaves = [2, 3, 4, 5, 6];
  for (let pc = 0; pc < 12; pc++) {
    let energy = 0;
    for (const oct of octaves) {
      // freq of pitch pc in octave `oct`. MIDI: C0=12 → pc + 12*(oct+1)
      const midi = pc + 12 * (oct + 1);
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      if (freq >= sr / 2) continue;
      // Goertzel
      const omega = (2 * Math.PI * freq) / sr;
      const coeff = 2 * Math.cos(omega);
      let s0 = 0;
      let s1 = 0;
      let s2 = 0;
      // Subsample to keep this O(N/4) — still musically representative.
      for (let i = start; i < end; i += 4) {
        s0 = mono[i] + coeff * s1 - s2;
        s2 = s1;
        s1 = s0;
      }
      energy += s1 * s1 + s2 * s2 - coeff * s1 * s2;
    }
    chroma[pc] = energy;
  }
  // Normalize.
  let max = 0;
  for (let i = 0; i < 12; i++) if (chroma[i] > max) max = chroma[i];
  if (max > 0) for (let i = 0; i < 12; i++) chroma[i] /= max;
  return chroma;
}

function correlate(a: number[] | Float32Array, b: number[] | Float32Array): number {
  let mA = 0;
  let mB = 0;
  for (let i = 0; i < 12; i++) {
    mA += a[i];
    mB += b[i];
  }
  mA /= 12;
  mB /= 12;
  let num = 0;
  let dA = 0;
  let dB = 0;
  for (let i = 0; i < 12; i++) {
    const da = a[i] - mA;
    const db = b[i] - mB;
    num += da * db;
    dA += da * da;
    dB += db * db;
  }
  const den = Math.sqrt(dA * dB);
  return den === 0 ? 0 : num / den;
}

/** Detect probable key (e.g. "C major", "F# minor") via Krumhansl–Schmuckler. */
export function detectKey(buffer: AudioBuffer): string | null {
  const chroma = chromaVector(buffer);
  let bestScore = -Infinity;
  let bestRoot = 0;
  let bestMode: "major" | "minor" = "major";
  for (let root = 0; root < 12; root++) {
    const rotated = new Float32Array(12);
    for (let i = 0; i < 12; i++) rotated[i] = chroma[(i + root) % 12];
    const sMaj = correlate(rotated, MAJOR_PROFILE);
    const sMin = correlate(rotated, MINOR_PROFILE);
    if (sMaj > bestScore) {
      bestScore = sMaj;
      bestRoot = root;
      bestMode = "major";
    }
    if (sMin > bestScore) {
      bestScore = sMin;
      bestRoot = root;
      bestMode = "minor";
    }
  }
  if (bestScore <= 0) return null;
  return `${PITCH_NAMES[bestRoot]} ${bestMode}`;
}

/** Subjective rhythmic energy 0..1, derived from onset-envelope mean. */
export function detectEnergy(buffer: AudioBuffer): number | null {
  const sr = buffer.sampleRate;
  const mono = toMono(buffer);
  const N = Math.min(mono.length, sr * 30);
  if (N < sr) return null;
  const win = Math.floor(sr / 86);
  const frames = Math.floor(N / win);
  let prev = 0;
  let sum = 0;
  let count = 0;
  for (let f = 0; f < frames; f++) {
    let s = 0;
    const off = f * win;
    for (let i = 0; i < win; i++) {
      const v = mono[off + i];
      s += v * v;
    }
    const rms = Math.sqrt(s / win);
    const d = Math.max(0, rms - prev);
    sum += d;
    count++;
    prev = rms;
  }
  if (count === 0) return null;
  const avg = sum / count;
  // Compress to 0..1 (empirical scaling — pop tracks land around 0.5–0.8).
  return Math.max(0, Math.min(1, avg * 25));
}

type ChordSample = {
  candidates: Array<{ chord: string; score: number }>;
  confidence: number;
  activePcs: number;
  rms: number;
};

function mergeChordSamples(samples: ChordSample[]): Array<{ chord: string; score: number }> {
  const map = new Map<string, number>();
  samples.forEach((sample, sampleIndex) => {
    const weight = sampleIndex === 0 ? 1.35 : 1;
    for (const c of sample.candidates) {
      map.set(
        c.chord,
        (map.get(c.chord) ?? 0) + c.score * weight * Math.max(0.25, sample.confidence),
      );
    }
  });
  return Array.from(map.entries())
    .map(([chord, score]) => ({ chord, score }))
    .sort((x, y) => y.score - x.score)
    .slice(0, 6);
}

function detectChordAt(
  buffer: AudioBuffer,
  startSec: number,
  durationSec: number,
  _key: string | null,
): ChordSample {
  const sr = buffer.sampleRate;
  const mono = toMono(buffer);
  const start = Math.max(0, Math.floor(startSec * sr));
  const end = Math.min(mono.length, start + Math.max(1024, Math.floor(durationSec * sr)));
  if (end <= start + 1024) return { candidates: [], confidence: 0, activePcs: 0, rms: 0 };

  let rms = 0;
  let rmsCount = 0;
  for (let i = start; i < end; i += 32) {
    rms += mono[i] * mono[i];
    rmsCount++;
  }
  rms = Math.sqrt(rms / Math.max(1, rmsCount));
  if (rms < 0.006) return { candidates: [], confidence: 0, activePcs: 0, rms };

  const chroma = new Float32Array(12);
  const octaves = [3, 4, 5];
  for (let pc = 0; pc < 12; pc++) {
    let energy = 0;
    for (const oct of octaves) {
      const midi = pc + 12 * (oct + 1);
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      if (freq >= sr / 2) continue;
      const omega = (2 * Math.PI * freq) / sr;
      const coeff = 2 * Math.cos(omega);
      let s1 = 0,
        s2 = 0;
      for (let i = start; i < end; i += 8) {
        const s0 = mono[i] + coeff * s1 - s2;
        s2 = s1;
        s1 = s0;
      }
      energy += s1 * s1 + s2 * s2 - coeff * s1 * s2;
    }
    chroma[pc] = energy;
  }

  let total = 0;
  let maxPc = 0;
  for (let i = 0; i < 12; i++) {
    total += chroma[i];
    if (chroma[i] > maxPc) maxPc = chroma[i];
  }
  if (total <= 0 || maxPc <= 0) return { candidates: [], confidence: 0, activePcs: 0, rms };
  const activePcs = Array.from(chroma).filter((v) => v > maxPc * 0.45).length;

  const qualities: Array<{ suffix: string; intervals: number[] }> = [
    { suffix: "", intervals: [0, 4, 7] },
    { suffix: "m", intervals: [0, 3, 7] },
    { suffix: "7", intervals: [0, 4, 7, 10] },
    { suffix: "m7", intervals: [0, 3, 7, 10] },
    { suffix: "Maj7", intervals: [0, 4, 7, 11] },
  ];
  const scored: Array<{ chord: string; score: number }> = [];
  let bestInside = 0;
  let bestScore = -Infinity;
  for (let root = 0; root < 12; root++) {
    for (const quality of qualities) {
      let inside = 0;
      let outside = 0;
      let triadHits = 0;
      for (let pc = 0; pc < 12; pc++) {
        const inChord = quality.intervals.some((interval) => (root + interval) % 12 === pc);
        if (inChord) {
          inside += chroma[pc];
          if (chroma[pc] > maxPc * 0.35) triadHits++;
        } else outside += chroma[pc] * 0.22;
      }
      const triadBonus = triadHits >= 3 ? 1.18 : triadHits >= 2 ? 1 : 0.55;
      const score = (inside - outside) * triadBonus;
      scored.push({ chord: `${PITCH_NAMES[root]}${quality.suffix}`, score });
      if (score > bestScore) {
        bestScore = score;
        bestInside = inside;
      }
    }
  }
  // Normalize scores to ~0..1 range relative to the strongest candidate so
  // the reasoning layer can combine them with bounded transition bonuses.
  const norm = Math.max(1e-6, bestScore);
  scored.sort((a, b) => b.score - a.score);
  const topK = scored.slice(0, 6).map((c) => ({ chord: c.chord, score: c.score / norm }));
  const confidence = bestInside / Math.max(1e-6, total);
  return { candidates: topK, confidence, activePcs, rms };
}

/**
 * Bar-level chord estimation with a musical reasoning post-pass.
 *
 *   1. For each bar we sample two halves and gather top-K chord candidates
 *      from the chroma analyzer.
 *   2. A bar is marked empty when there's no agreement / not enough active
 *      pitch classes (intro, FX, bass-only).
 *   3. The candidate lattice is fed into the reasoning layer (Viterbi over
 *      diatonic priors + functional transitions) so the FINAL chord per
 *      bar respects key, cadences, and progression context — not just the
 *      loudest frequencies in that window.
 */
export async function detectChords(
  buffer: AudioBuffer,
  bpm: number | null,
  downbeatOffset: number | null,
  harmonicStart: number | null,
  key: string | null,
): Promise<Array<{ time: number; chord: string; durationBeats: number }> | null> {
  if (!bpm || bpm <= 0) return null;
  const { reasonProgression, smoothShortDeviations, stabilizeHarmonicDurations } =
    await import("./harmonic-reasoning");
  type BarCand = import("./harmonic-reasoning").BarCandidates;

  const beatSec = 60 / bpm;
  const barSec = beatSec * 4;
  const offset = Math.max(0, downbeatOffset ?? 0);
  const harmonic = Math.max(offset, harmonicStart ?? offset);
  const firstBar = Math.max(0, Math.floor((harmonic - offset) / barSec));
  const totalBars = Math.max(0, Math.floor((buffer.duration - offset) / barSec));

  const MIN_CONFIDENCE = 0.46;
  const MIN_ACTIVE_PCS = 3;
  const MIN_RMS = 0.007;

  type BarInfo = { time: number; bar: BarCand };
  const bars: BarInfo[] = [];
  let harmonyStarted = false;
  let pendingEntrance: BarInfo | null = null;

  for (let bar = firstBar; bar < Math.min(totalBars, firstBar + 64); bar++) {
    const time = offset + bar * barSec;
    const whole = detectChordAt(buffer, time + barSec * 0.12, barSec * 0.76, key);
    const early = detectChordAt(buffer, time + barSec * 0.08, barSec * 0.38, key);
    const late = detectChordAt(buffer, time + barSec * 0.52, barSec * 0.38, key);
    const samples = [whole, early, late];
    const merged = mergeChordSamples(samples);
    const topChord = merged[0]?.chord;
    const confidence = whole.confidence * 0.5 + early.confidence * 0.25 + late.confidence * 0.25;
    const activePcs = Math.max(whole.activePcs, Math.min(early.activePcs, late.activePcs));
    const rms = whole.rms * 0.5 + early.rms * 0.25 + late.rms * 0.25;
    const support = samples.filter((sample) =>
      sample.candidates.slice(0, 3).some((c) => c.chord === topChord && c.score >= 0.72),
    ).length;
    const isHarmonic =
      !!topChord &&
      confidence >= MIN_CONFIDENCE &&
      activePcs >= MIN_ACTIVE_PCS &&
      rms >= MIN_RMS &&
      support >= 2;

    const barInfo: BarInfo = isHarmonic
      ? { time, bar: { empty: false, candidates: merged, confidence } }
      : { time, bar: { empty: true, candidates: [], confidence: 0 } };

    if (!harmonyStarted) {
      if (!isHarmonic) {
        pendingEntrance = null;
        continue;
      }
      const strongEntrance = confidence >= 0.58 && activePcs >= 4 && support >= 3;
      if (strongEntrance) {
        harmonyStarted = true;
        bars.push(barInfo);
        pendingEntrance = null;
        continue;
      }
      if (pendingEntrance) {
        harmonyStarted = true;
        bars.push(pendingEntrance, barInfo);
        pendingEntrance = null;
        continue;
      }
      pendingEntrance = barInfo;
      continue;
    }

    if (!isHarmonic) {
      bars.push(barInfo);
      continue;
    }
    bars.push(barInfo);
  }

  if (!bars.length) return null;

  // Musical reasoning pass — Viterbi over diatonic priors + functional
  // transitions, then a short-deviation smoother to drop 1-bar outliers
  // that aren't acting as dominants or diatonic neighbors.
  const reasoned = reasonProgression(
    bars.map((b) => b.bar),
    { key, stayBonus: 0.9, changePenalty: 0.68 },
  );
  const smoothed = stabilizeHarmonicDurations(smoothShortDeviations(reasoned));

  // Convert back to the event stream the engine consumes. Consecutive bars
  // with the same chord merge into a single event with longer duration.
  const events: Array<{ time: number; chord: string; durationBeats: number }> = [];
  let lastChord: string | null = null;
  for (let i = 0; i < bars.length; i++) {
    const chord = smoothed[i].chord;
    if (chord === lastChord && events.length) {
      events[events.length - 1].durationBeats += 4;
    } else {
      events.push({ time: bars[i].time, chord, durationBeats: 4 });
      lastChord = chord;
    }
  }
  while (events.length && !events[events.length - 1].chord) events.pop();
  return events.length ? events : null;
}

/**
 * Find the time (seconds) of the first strong onset — used to align the
 * click/cursor to the song's real downbeat instead of always t=0. We pick
 * the largest peak inside the first ~6 s and, if a BPM is known, snap to
 * the closest beat phase so the click locks to a musical pulse rather than
 * to a single transient.
 */
export function detectDownbeatOffset(buffer: AudioBuffer, bpm: number | null): number | null {
  const sr = buffer.sampleRate;
  if (!sr) return null;
  const mono = toMono(buffer);
  const win = Math.max(256, Math.floor(sr / 86)); // ~11.6 ms
  const analysisSamples = Math.min(mono.length, Math.floor(sr * 45));
  const frames = Math.floor(analysisSamples / win);
  if (frames < 16) return null;

  const fullEnv = new Float32Array(frames);
  const lowEnv = new Float32Array(frames);
  const lowpassCutoff = 180;
  const alpha = (2 * Math.PI * lowpassCutoff) / (sr + 2 * Math.PI * lowpassCutoff);
  let lowState = 0;
  for (let f = 0; f < frames; f++) {
    let fullSum = 0;
    let lowSum = 0;
    const off = f * win;
    for (let i = 0; i < win; i++) {
      const v = mono[off + i];
      lowState += alpha * (v - lowState);
      fullSum += v * v;
      lowSum += lowState * lowState;
    }
    fullEnv[f] = Math.sqrt(fullSum / win);
    lowEnv[f] = Math.sqrt(lowSum / win);
  }

  const normalizeOnsets = (env: Float32Array) => {
    const onset = new Float32Array(frames);
    for (let i = 1; i < frames; i++) onset[i] = Math.max(0, env[i] - env[i - 1]);
    let mean = 0;
    for (let i = 0; i < frames; i++) mean += onset[i];
    mean /= frames;
    let variance = 0;
    for (let i = 0; i < frames; i++) variance += (onset[i] - mean) ** 2;
    const std = Math.sqrt(variance / frames) || 1;
    for (let i = 0; i < frames; i++) onset[i] = Math.max(0, (onset[i] - mean) / std);
    return onset;
  };

  const fullOnset = normalizeOnsets(fullEnv);
  const lowOnset = normalizeOnsets(lowEnv);
  const grooveOnset = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    // Low-frequency transients pull the phase toward kick/downbeat, while
    // full-band onsets keep snare and strong ensemble hits in the grid.
    grooveOnset[i] = fullOnset[i] + lowOnset[i] * 1.35;
  }

  const framesPerSec = sr / win;
  const firstStrongPeak = () => {
    for (let i = 2; i < frames - 1; i++) {
      if (
        grooveOnset[i] > 1.25 &&
        grooveOnset[i] > grooveOnset[i - 1] &&
        grooveOnset[i] >= grooveOnset[i + 1]
      ) {
        return i / framesPerSec;
      }
    }
    return 0;
  };
  if (!bpm || bpm <= 0) return firstStrongPeak();

  const beatSec = 60 / bpm;
  const beatFrames = beatSec * framesPerSec;
  if (!isFinite(beatFrames) || beatFrames < 2) return firstStrongPeak();
  const radius = Math.max(2, Math.round(0.055 * framesPerSec));
  const samplePeak = (source: Float32Array, centerFrame: number) => {
    const center = Math.round(centerFrame);
    let best = 0;
    for (let d = -radius; d <= radius; d++) {
      const idx = center + d;
      if (idx < 0 || idx >= frames) continue;
      const weight = 1 - (Math.abs(d) / (radius + 1)) * 0.45;
      best = Math.max(best, source[idx] * weight);
    }
    return best;
  };

  // Beat phase: try every frame inside one beat and keep the phase whose
  // repeated grid catches the most real transients across the song intro/body.
  let bestPhase = 0;
  let bestPhaseScore = -Infinity;
  const phaseLimit = Math.max(1, Math.round(beatFrames));
  for (let phase = 0; phase < phaseLimit; phase++) {
    let score = 0;
    let count = 0;
    for (let center = phase; center < frames; center += beatFrames) {
      score += samplePeak(grooveOnset, center);
      count++;
    }
    const normalized = count > 0 ? score / Math.sqrt(count) : 0;
    if (normalized > bestPhaseScore) {
      bestPhaseScore = normalized;
      bestPhase = phase;
    }
  }

  // Bar phase: among the four beat-aligned candidates, choose the one with
  // the strongest recurring downbeat weight. This gives the metronome accent
  // and cursor bar line a DAW-like anchor instead of an arbitrary quarter note.
  let bestDownbeat = bestPhase;
  let bestDownbeatScore = -Infinity;
  const beatsPerBar = 4;
  for (let beatIndex = 0; beatIndex < beatsPerBar; beatIndex++) {
    const candidate = bestPhase + beatIndex * beatFrames;
    if (candidate >= frames) continue;
    let score = 0;
    let count = 0;
    for (let center = candidate; center < frames; center += beatFrames * beatsPerBar) {
      score += samplePeak(lowOnset, center) * 1.45 + samplePeak(fullOnset, center) * 0.8;
      count++;
    }
    const normalized = count > 0 ? score / Math.sqrt(count) - beatIndex * 0.03 : 0;
    if (normalized > bestDownbeatScore) {
      bestDownbeatScore = normalized;
      bestDownbeat = candidate;
    }
  }

  return Math.max(0, bestDownbeat / framesPerSec);
}

/**
 * Find the first time (seconds) where the audio contains real tonal/harmonic
 * content — used to leave the chart empty during atmospheric intros, drum
 * fills, FX, or air. We measure how "peaky" the chroma is in short windows;
 * a flat chroma means noise/percussion/air, a concentrated chroma means
 * pitched/harmonic material.
 */
export function detectHarmonicStart(buffer: AudioBuffer): number | null {
  const sr = buffer.sampleRate;
  if (!sr) return null;
  const mono = toMono(buffer);
  const windowSec = 0.75;
  const stepSec = 0.25;
  const winSamples = Math.floor(sr * windowSec);
  const stepSamples = Math.floor(sr * stepSec);
  const maxSec = Math.min(20, mono.length / sr - windowSec);
  if (maxSec <= 0) return 0;
  const octaves = [3, 4, 5];
  for (let start = 0; start < maxSec * sr; start += stepSamples) {
    const end = Math.min(mono.length, start + winSamples);
    // Quick RMS — skip frames that are essentially silence.
    let rms = 0;
    for (let i = start; i < end; i += 16) rms += mono[i] * mono[i];
    rms = Math.sqrt(rms / Math.max(1, (end - start) / 16));
    if (rms < 0.005) continue;
    // Tiny chroma for this window.
    const chroma = new Float32Array(12);
    for (let pc = 0; pc < 12; pc++) {
      let energy = 0;
      for (const oct of octaves) {
        const midi = pc + 12 * (oct + 1);
        const freq = 440 * Math.pow(2, (midi - 69) / 12);
        if (freq >= sr / 2) continue;
        const omega = (2 * Math.PI * freq) / sr;
        const coeff = 2 * Math.cos(omega);
        let s1 = 0,
          s2 = 0;
        for (let i = start; i < end; i += 8) {
          const s0 = mono[i] + coeff * s1 - s2;
          s2 = s1;
          s1 = s0;
        }
        energy += s1 * s1 + s2 * s2 - coeff * s1 * s2;
      }
      chroma[pc] = energy;
    }
    let sum = 0,
      max = 0;
    for (let i = 0; i < 12; i++) {
      sum += chroma[i];
      if (chroma[i] > max) max = chroma[i];
    }
    if (sum <= 0) continue;
    const activePitchClasses = Array.from(chroma).filter((v) => v > max * 0.34).length;
    // Peakiness plus density: a solo bass note is pitched but not yet a chordal
    // harmony entrance, so wait until at least two pitch classes speak clearly.
    const peakRatio = max / (sum / 12);
    if (peakRatio > 2.25 && activePitchClasses >= 2) {
      return start / sr;
    }
  }
  return 0;
}

/**
 * Bar-level chord inference from a Basic Pitch note stream.
 *
 * Each bar accumulates a chroma vector weighted by note duration × amplitude
 * (only notes that actually overlap the bar window contribute). We then score
 * the same triad / seventh templates the legacy detector used, plus a triad
 * support count, so the harmonic-reasoning Viterbi pass keeps working.
 *
 * Bars whose total note energy is too low (intros, FX, percussion-only) stay
 * empty and never produce phantom chords.
 */
export async function detectChordsFromNotes(
  notes: Array<{ startTimeSeconds: number; durationSeconds: number; pitchMidi: number; amplitude: number }>,
  bpm: number | null,
  downbeatOffset: number | null,
  harmonicStart: number | null,
  key: string | null,
  totalDurationSec: number,
): Promise<Array<{ time: number; chord: string; durationBeats: number }> | null> {
  if (!bpm || bpm <= 0) return null;
  const { reasonProgression, smoothShortDeviations, stabilizeHarmonicDurations } =
    await import("./harmonic-reasoning");
  type BarCand = import("./harmonic-reasoning").BarCandidates;

  const beatSec = 60 / bpm;
  const barSec = beatSec * 4;
  const offset = Math.max(0, downbeatOffset ?? 0);
  const harmonic = Math.max(offset, harmonicStart ?? offset);
  const firstBar = Math.max(0, Math.floor((harmonic - offset) / barSec));
  const totalBars = Math.max(0, Math.floor((totalDurationSec - offset) / barSec));

  // Pre-sort notes so we can skip ahead per bar.
  const sorted = notes
    .slice()
    .sort((a, b) => a.startTimeSeconds - b.startTimeSeconds);

  const qualities: Array<{ suffix: string; intervals: number[] }> = [
    { suffix: "", intervals: [0, 4, 7] },
    { suffix: "m", intervals: [0, 3, 7] },
    { suffix: "7", intervals: [0, 4, 7, 10] },
    { suffix: "m7", intervals: [0, 3, 7, 10] },
    { suffix: "Maj7", intervals: [0, 4, 7, 11] },
  ];

  type BarInfo = { time: number; bar: BarCand };
  const barsInfo: BarInfo[] = [];
  let harmonyStarted = false;
  let pendingEntrance: BarInfo | null = null;

  const MIN_BAR_ENERGY = 0.18; // sum of duration*amplitude across the bar
  const MIN_ACTIVE_PCS = 3;
  const MIN_CONFIDENCE = 0.42;

  for (let bar = firstBar; bar < Math.min(totalBars, firstBar + 96); bar++) {
    const barStart = offset + bar * barSec;
    const barEnd = barStart + barSec;
    const chroma = new Float32Array(12);
    let energySum = 0;

    for (const note of sorted) {
      const s = note.startTimeSeconds;
      const e = s + note.durationSeconds;
      if (e <= barStart) continue;
      if (s >= barEnd) break;
      const overlap = Math.max(0, Math.min(e, barEnd) - Math.max(s, barStart));
      if (overlap <= 0) continue;
      const pc = ((note.pitchMidi % 12) + 12) % 12;
      // Bass-octave bonus — root notes are usually below MIDI 55 in pop/jazz.
      const bassWeight = note.pitchMidi < 55 ? 1.25 : note.pitchMidi < 67 ? 1.0 : 0.85;
      const w = overlap * note.amplitude * bassWeight;
      chroma[pc] += w;
      energySum += w;
    }

    let isEmpty = energySum < MIN_BAR_ENERGY;
    let maxPc = 0;
    for (let i = 0; i < 12; i++) if (chroma[i] > maxPc) maxPc = chroma[i];
    const activePcs = isEmpty
      ? 0
      : Array.from(chroma).filter((v) => v > maxPc * 0.35).length;
    if (!isEmpty && activePcs < MIN_ACTIVE_PCS) isEmpty = true;

    let barInfo: BarInfo;
    let confidence = 0;
    let support = 0;
    if (isEmpty) {
      barInfo = { time: barStart, bar: { empty: true, candidates: [], confidence: 0 } };
    } else {
      let total = 0;
      for (let i = 0; i < 12; i++) total += chroma[i];

      const scored: Array<{ chord: string; score: number }> = [];
      let bestInside = 0;
      let bestScore = -Infinity;
      let bestTriadHits = 0;
      for (let root = 0; root < 12; root++) {
        for (const quality of qualities) {
          let inside = 0;
          let outside = 0;
          let triadHits = 0;
          for (let pc = 0; pc < 12; pc++) {
            const inChord = quality.intervals.some((iv) => (root + iv) % 12 === pc);
            if (inChord) {
              inside += chroma[pc];
              if (chroma[pc] > maxPc * 0.3) triadHits++;
            } else {
              outside += chroma[pc] * 0.28;
            }
          }
          const triadBonus = triadHits >= 3 ? 1.2 : triadHits >= 2 ? 1.0 : 0.55;
          const score = (inside - outside) * triadBonus;
          scored.push({ chord: `${PITCH_NAMES[root]}${quality.suffix}`, score });
          if (score > bestScore) {
            bestScore = score;
            bestInside = inside;
            bestTriadHits = triadHits;
          }
        }
      }
      const norm = Math.max(1e-6, bestScore);
      scored.sort((a, b) => b.score - a.score);
      const topK = scored.slice(0, 6).map((c) => ({ chord: c.chord, score: c.score / norm }));
      confidence = bestInside / Math.max(1e-6, total);
      support = bestTriadHits;
      if (confidence < MIN_CONFIDENCE) {
        barInfo = { time: barStart, bar: { empty: true, candidates: [], confidence: 0 } };
        isEmpty = true;
      } else {
        barInfo = {
          time: barStart,
          bar: { empty: false, candidates: topK, confidence },
        };
      }
    }

    if (!harmonyStarted) {
      if (isEmpty) {
        pendingEntrance = null;
        continue;
      }
      const strongEntrance = confidence >= 0.55 && activePcs >= 4 && support >= 3;
      if (strongEntrance) {
        harmonyStarted = true;
        barsInfo.push(barInfo);
        pendingEntrance = null;
        continue;
      }
      if (pendingEntrance) {
        harmonyStarted = true;
        barsInfo.push(pendingEntrance, barInfo);
        pendingEntrance = null;
        continue;
      }
      pendingEntrance = barInfo;
      continue;
    }
    barsInfo.push(barInfo);
  }

  if (!barsInfo.length) return null;

  const reasoned = reasonProgression(
    barsInfo.map((b) => b.bar),
    { key, stayBonus: 0.9, changePenalty: 0.68 },
  );
  const smoothed = stabilizeHarmonicDurations(smoothShortDeviations(reasoned));

  const events: Array<{ time: number; chord: string; durationBeats: number }> = [];
  let lastChord: string | null = null;
  for (let i = 0; i < barsInfo.length; i++) {
    const chord = smoothed[i].chord;
    if (chord === lastChord && events.length) {
      events[events.length - 1].durationBeats += 4;
    } else {
      events.push({ time: barsInfo[i].time, chord, durationBeats: 4 });
      lastChord = chord;
    }
  }
  while (events.length && !events[events.length - 1].chord) events.pop();
  return events.length ? events : null;
}

/**
 * Full analysis. Delegated end-to-end to the Python backend
 * (`/analyze/full`: madmom beats/downbeats/key + Demucs separation +
 * Chordino chord recognition + bar alignment).
 *
 * No browser fallback: if the backend is not configured or the request
 * fails, this throws so the UI can surface a clear error to the user.
 */
export class BackendUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackendUnavailableError";
  }
}

export async function analyzeAudio(
  source: File | { file?: File; youtubeUrl?: string; label?: string },
): Promise<AudioAnalysisResult> {
  const isFileSource = typeof File !== "undefined" && source instanceof File;
  const input = isFileSource
    ? { file: source as File, youtubeUrl: undefined }
    : (source as { file?: File; youtubeUrl?: string; label?: string });
  const file = input.file;
  const youtubeUrl = input.youtubeUrl?.trim();
  console.info("[Auron Analyze] 2. analyze() llamó a analyzeAudio(); preparando analyzeFull()", {
    source: file ? "file" : youtubeUrl ? "youtube" : "none",
    fileName: file?.name,
    fileSize: file?.size,
    fileType: file?.type,
    youtubeUrl,
  });
  if (!file && !youtubeUrl) {
    throw new BackendUnavailableError("No hay archivo MP3 ni URL de YouTube para analizar.");
  }
  const { isBackendConfigured, analyzeFull, getAnalyzeFullUrl } = await import("./transcription-client");
  if (!isBackendConfigured()) {
    throw new BackendUnavailableError(
      "El servicio de análisis no está configurado.",
    );
  }

  const analyzeOptions = { separate: false, validateWithSpotify: false, maxChordsPerBar: 3 };
  console.info("[Auron Analyze] 3. Endpoint seleccionado", "/analyze/full");
  console.info("[Auron Analyze] 4. URL completa", getAnalyzeFullUrl(analyzeOptions));

  let full;
  try {
    full = await analyzeFull({ file, youtubeUrl }, analyzeOptions);
  } catch (err) {
    const detail = err instanceof Error ? err.message : "error desconocido";
    console.error("[Auron Analyze] 6. analyzeFull() falló", detail);
    throw new BackendUnavailableError(
      `No se pudo conectar con el servicio de análisis: ${detail}`,
    );
  }

  console.info("[Auron Analyze] 6. analyzeFull() respondió con datos", {
    bpm: full.bpm,
    key: full.key,
    bars: full.bars?.length ?? 0,
    chords: full.chords?.length ?? 0,
  });

  // Flatten bars → chord events for the existing renderer.
  const bpm = full.bpm ?? null;
  const secondsPerBeat = bpm && bpm > 0 ? 60 / bpm : null;
  const chords: AudioAnalysisResult["chords"] = [];
  for (const bar of full.bars) {
    for (const slot of bar.chords) {
      if (!slot.chord) continue;
      const durationBeats = secondsPerBeat
        ? Math.max(1, Math.round(slot.duration / secondsPerBeat))
        : full.timeSignature;
      const last = chords && chords[chords.length - 1];
      if (last && last.chord === slot.chord) {
        last.durationBeats = (last.durationBeats ?? 0) + durationBeats;
      } else {
        chords!.push({ time: slot.start, chord: slot.chord, durationBeats });
      }
    }
  }

  return {
    bpm,
    key: full.key,
    energy: null,
    durationSec: full.duration,
    downbeatOffset: full.downbeats[0] ?? 0,
    harmonicStart: full.bars[0]?.start ?? null,
    chords: chords && chords.length ? chords : null,
    status: "ready",
  };
}
