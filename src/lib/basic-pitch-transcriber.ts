/**
 * Spotify Basic Pitch TS wrapper.
 *
 * Replaces the in-house chroma chord detector as the *note-level* transcription
 * engine. Given a decoded AudioBuffer, it returns clean MIDI-style note events
 * (start time, duration, pitch, amplitude) that downstream code converts into
 * bar-aligned chord symbols.
 *
 * Design notes
 * ────────────
 *  • The model is hosted as a static asset in /public/basic-pitch-model/ so
 *    Vite serves it during dev and build.
 *  • Audio is resampled to 22050 Hz mono via OfflineAudioContext — required by
 *    Basic Pitch's CNN input rate.
 *  • The model is loaded lazily on first use and memoised for the session.
 *  • Confidence filtering (amplitude + min duration) trims the noisy tail of
 *    weak detections that the model emits for transients / breaths.
 */
import "@tensorflow/tfjs";
import {
  BasicPitch,
  addPitchBendsToNoteEvents,
  noteFramesToTime,
  outputToNotesPoly,
  type NoteEventTime,
} from "@spotify/basic-pitch";

const MODEL_URL = "/basic-pitch-model/model.json";
const TARGET_SR = 22050;

let pitchInstance: BasicPitch | null = null;

function getBasicPitch(): BasicPitch {
  if (!pitchInstance) {
    pitchInstance = new BasicPitch(MODEL_URL);
  }
  return pitchInstance;
}

/** Resample any AudioBuffer down to mono 22050 Hz Float32Array. */
async function resampleToMono22050(buffer: AudioBuffer): Promise<Float32Array> {
  const OfflineCtx =
    (window as unknown as { OfflineAudioContext?: typeof OfflineAudioContext })
      .OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!OfflineCtx) {
    // Fallback: naive average of channels at current sample rate.
    const ch = buffer.numberOfChannels;
    const out = new Float32Array(buffer.length);
    for (let c = 0; c < ch; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < data.length; i++) out[i] += data[i] / ch;
    }
    return out;
  }
  const targetLen = Math.ceil((buffer.duration * TARGET_SR) | 0);
  const offline = new OfflineCtx(1, Math.max(1, targetLen), TARGET_SR);
  const src = offline.createBufferSource();
  src.buffer = buffer;
  src.connect(offline.destination);
  src.start(0);
  const rendered = await offline.startRendering();
  return rendered.getChannelData(0).slice();
}

export type BasicPitchOptions = {
  /** Onset probability threshold (0..1). Higher = fewer false starts. */
  onsetThreshold?: number;
  /** Frame probability threshold (0..1). Higher = fewer false sustains. */
  frameThreshold?: number;
  /** Minimum note length in model frames (1 frame ≈ 11.6 ms). */
  minNoteLengthFrames?: number;
  /** Drop notes whose normalised amplitude is below this. */
  minAmplitude?: number;
  /** Drop notes shorter than this in seconds. */
  minDurationSeconds?: number;
  /** Optional progress callback (0..1). */
  onProgress?: (pct: number) => void;
};

/**
 * Run Basic Pitch over the buffer and return filtered NoteEventTime[].
 *
 * Confidence filtering removes the weakest detections — Basic Pitch tends to
 * sprinkle low-amplitude blips around real notes when audio is noisy. Trimming
 * them before chord aggregation keeps the harmonic picture stable.
 */
export async function transcribeAudio(
  buffer: AudioBuffer,
  options: BasicPitchOptions = {},
): Promise<NoteEventTime[]> {
  const {
    onsetThreshold = 0.5,
    frameThreshold = 0.3,
    minNoteLengthFrames = 11,
    minAmplitude = 0.3,
    minDurationSeconds = 0.07,
    onProgress,
  } = options;

  const pitch = getBasicPitch();
  const mono22k = await resampleToMono22050(buffer);

  const frames: number[][] = [];
  const onsets: number[][] = [];
  const contours: number[][] = [];
  await pitch.evaluateModel(
    mono22k,
    (f, o, c) => {
      frames.push(...f);
      onsets.push(...o);
      contours.push(...c);
    },
    (pct) => {
      if (onProgress) onProgress(Math.max(0, Math.min(1, pct / 100)));
    },
  );

  const polyNotes = outputToNotesPoly(
    frames,
    onsets,
    onsetThreshold,
    frameThreshold,
    minNoteLengthFrames,
    true,
    null,
    null,
    false,
  );
  const withBends = addPitchBendsToNoteEvents(contours, polyNotes);
  const notes = noteFramesToTime(withBends);

  return notes.filter(
    (n) => n.amplitude >= minAmplitude && n.durationSeconds >= minDurationSeconds,
  );
}

/**
 * Quantize a time (seconds) to the nearest sub-beat grid relative to the
 * downbeat. Used to align Basic Pitch's per-frame onsets to musical beats.
 */
export function quantizeToGrid(
  timeSec: number,
  bpm: number,
  downbeatOffset: number,
  subdivision = 4,
): number {
  if (!bpm || bpm <= 0) return timeSec;
  const beatSec = 60 / bpm;
  const stepSec = beatSec / subdivision;
  const rel = Math.max(0, timeSec - downbeatOffset);
  const snapped = Math.round(rel / stepSec) * stepSec;
  return downbeatOffset + snapped;
}

export type { NoteEventTime };
