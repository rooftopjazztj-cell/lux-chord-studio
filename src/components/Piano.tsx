import { useMemo } from "react";

// 36 white keys, starting at C2 (MIDI 36) → covers ~5 octaves and one extra C.
const WHITE_KEYS = 36;
const WHITE_SEMITONES = [0, 2, 4, 5, 7, 9, 11]; // C D E F G A B
const START_MIDI = 36; // C2

// Visual highlight window — extended to C3..C5 so chords voiced from their
// real root (Cm7 → C3, Fm7 → F3, BbMaj7 → Bb3) read naturally without
// repeating across the whole keyboard.
const HIGHLIGHT_LO = 48; // C3
const HIGHLIGHT_HI = 72; // C5

export function Piano({
  highlightPitchClasses = [],
  highlightMidiNotes,
  externalMidiNotes,
  guideOn = true,
  bpm = 120,
  chordKey = "",
  isPlaying = false,
  showHighlight,
}: {
  highlightPitchClasses?: number[];
  /** Exact MIDI notes — when provided, only these specific keys light up. */
  highlightMidiNotes?: number[];
  /** Live MIDI input notes — always shown regardless of guide/play state. */
  externalMidiNotes?: Set<number> | number[];
  guideOn?: boolean;
  bpm?: number;
  chordKey?: string;
  step?: number;
  beat?: number;
  beatsPerBar?: number;
  isPlaying?: boolean;
  /** If provided, overrides isPlaying for highlight gating (keeps last chord visible on pause). */
  showHighlight?: boolean;
}) {
  const keys = useMemo(() => {
    return Array.from({ length: WHITE_KEYS }, (_, i) => {
      const oct = Math.floor(i / 7);
      const inOct = i % 7;
      const whiteMidi = START_MIDI + oct * 12 + WHITE_SEMITONES[inOct];
      const hasBlack = inOct !== 2 && inOct !== 6 && i < WHITE_KEYS - 1;
      const blackMidi = hasBlack ? whiteMidi + 1 : null;
      return { i, whiteMidi, hasBlack, blackMidi };
    });
  }, []);

  const midiSet = useMemo(
    () => (highlightMidiNotes ? new Set(highlightMidiNotes) : null),
    [highlightMidiNotes],
  );
  const pcSet = useMemo(() => new Set(highlightPitchClasses), [highlightPitchClasses]);
  const liveSet = useMemo(() => {
    if (!externalMidiNotes) return null;
    return externalMidiNotes instanceof Set
      ? externalMidiNotes
      : new Set(externalMidiNotes);
  }, [externalMidiNotes]);

  const active = showHighlight ?? isPlaying;
  const isGuide = (midi: number) => {
    if (!guideOn || !active) return false;
    if (midiSet) return midiSet.has(midi);
    return midi >= HIGHLIGHT_LO && midi <= HIGHLIGHT_HI && pcSet.has(midi % 12);
  };
  const isLive = (midi: number) => liveSet?.has(midi) ?? false;

  // Attack snaps on; release fades within ~half a beat so previous-chord notes
  // are fully extinguished before the next chord lights up.
  const msPerBeat = 60_000 / Math.max(40, bpm);
  const attackMs = 30;
  const releaseMs = Math.max(90, Math.min(220, Math.round(msPerBeat * 0.45)));

  return (
    <div className="relative w-full select-none">
      {/* Felt strip above the keys */}
      <div
        className="h-2 w-full"
        style={{
          background:
            "linear-gradient(180deg, oklch(0.32 0.10 25), oklch(0.18 0.06 25))",
          boxShadow:
            "inset 0 2px 4px oklch(0 0 0 / 0.55), inset 0 -1px 0 oklch(0 0 0 / 0.4)",
        }}
      />
      {/* Keybed shadow under the keys */}
      <div
        className="relative flex w-full"
        style={{
          height: "clamp(64px, 11vh, 132px)",
          background:
            "linear-gradient(180deg, oklch(0.08 0.005 60), oklch(0.02 0 0))",
        }}
      >
        {keys.map((k) => {
          const guide = isGuide(k.whiteMidi);
          const live = isLive(k.whiteMidi);
          const hi = guide || live;
          const liveB = k.blackMidi !== null && isLive(k.blackMidi);
          const guideB = k.blackMidi !== null && isGuide(k.blackMidi);
          const hiB = liveB || guideB;
          return (
            <div
              key={`white-${k.i}-${chordKey}`}
              className="relative flex-1"
              style={{
                marginRight: "1px",
                transform: hi ? "translateY(1px)" : "translateY(0)",
                transition: `transform ${hi ? attackMs : releaseMs}ms ease-out`,
              }}
            >
              {/* White key body */}
              <div
                className="absolute inset-0 rounded-b-[1px] transition-[background,box-shadow] ease-out"
                style={{
                  transitionDuration: `${hi ? attackMs : releaseMs}ms`,
                  background: hi
                    ? live
                      ? "linear-gradient(180deg, oklch(0.95 0.14 155) 0%, oklch(0.82 0.16 150) 60%, oklch(0.62 0.14 145) 100%)"
                      : "linear-gradient(180deg, oklch(0.95 0.10 80) 0%, oklch(0.86 0.13 78) 55%, oklch(0.68 0.13 70) 100%)"
                    : "linear-gradient(180deg, oklch(0.985 0.005 95) 0%, oklch(0.96 0.008 90) 55%, oklch(0.88 0.012 85) 100%)",
                  boxShadow: hi
                    ? live
                      ? "inset 0 1px 0 oklch(1 0 0 / 0.55), inset 0 -10px 14px oklch(0 0 0 / 0.18), 0 0 24px oklch(0.78 0.18 150 / 0.75), 0 2px 0 oklch(0 0 0 / 0.35)"
                      : "inset 0 1px 0 oklch(1 0 0 / 0.55), inset 0 -10px 14px oklch(0 0 0 / 0.18), 0 0 22px oklch(0.82 0.13 75 / 0.7), 0 2px 0 oklch(0 0 0 / 0.35)"
                    : "inset 0 1px 0 oklch(1 0 0 / 0.95), inset 0 -8px 10px oklch(0 0 0 / 0.10), inset -1px 0 0 oklch(0 0 0 / 0.06), 0 3px 0 oklch(0 0 0 / 0.4), 0 4px 6px oklch(0 0 0 / 0.35)",
                }}
              >
                {/* Subtle vertical reflection */}
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 h-1/3 rounded-b-sm"
                  style={{
                    background:
                      "linear-gradient(180deg, oklch(1 0 0 / 0.35), transparent)",
                  }}
                />
              </div>

              {k.hasBlack && k.blackMidi !== null && (
                <div
                  key={`black-${k.blackMidi}-${chordKey}`}
                  className="absolute z-10 rounded-b-[1px] transition-[background,box-shadow,transform] ease-out"
                  style={{
                    right: "-26%",
                    top: 0,
                    width: "52%",
                    height: "60%",
                    transform: hiB ? "translateY(1.5px)" : "translateY(0)",
                    transitionDuration: `${hiB ? attackMs : releaseMs}ms`,
                    background: hiB
                      ? liveB
                        ? "linear-gradient(180deg, oklch(0.78 0.16 150) 0%, oklch(0.52 0.16 150) 70%, oklch(0.30 0.10 150) 100%)"
                        : "linear-gradient(180deg, oklch(0.78 0.13 75) 0%, oklch(0.52 0.14 65) 70%, oklch(0.32 0.10 60) 100%)"
                      : "linear-gradient(180deg, oklch(0.28 0.008 60) 0%, oklch(0.12 0.004 60) 50%, oklch(0.04 0 0) 100%)",
                    boxShadow: hiB
                      ? liveB
                        ? "0 0 20px oklch(0.78 0.18 150 / 0.9), inset 0 1px 0 oklch(1 0 0 / 0.25), 0 3px 4px oklch(0 0 0 / 0.55)"
                        : "0 0 18px oklch(0.82 0.13 75 / 0.9), inset 0 1px 0 oklch(1 0 0 / 0.25), 0 3px 4px oklch(0 0 0 / 0.55)"
                      : "inset 0 1px 0 oklch(1 0 0 / 0.12), inset 0 -5px 6px oklch(0 0 0 / 0.55), 0 4px 6px oklch(0 0 0 / 0.55), 0 1px 0 oklch(0 0 0 / 0.6)",
                  }}
                >
                  {/* Glossy top sheen */}
                  <div
                    className="pointer-events-none absolute inset-x-1 top-0.5 h-1/4 rounded-sm"
                    style={{
                      background:
                        "linear-gradient(180deg, oklch(1 0 0 / 0.18), transparent)",
                    }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
