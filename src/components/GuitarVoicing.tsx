import { useMemo } from "react";

const NOTE_INDEX: Record<string, number> = {
  C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5,
  "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11,
};

// Five mock voicing shapes — rotated by chord quality / root so the diagram
// always reacts to the current chord. Each: dots on a 6-string × 3-fret window,
// top markers per string, and a baseFret offset that's added to the root pitch.
type Shape = {
  tops: string[];
  dots: { s: number; f: number }[];
  baseFret: number;
};

const SHAPES: Shape[] = [
  // m7 / Drop-2 style
  { tops: ["x", "o", "o", "o", "", ""], dots: [{ s: 2, f: 1 }, { s: 3, f: 2 }, { s: 4, f: 3 }], baseFret: 3 },
  // maj7
  { tops: ["x", "", "o", "", "o", ""], dots: [{ s: 1, f: 2 }, { s: 3, f: 1 }, { s: 4, f: 2 }, { s: 5, f: 1 }], baseFret: 2 },
  // dom7
  { tops: ["", "o", "", "o", "", ""], dots: [{ s: 0, f: 2 }, { s: 2, f: 1 }, { s: 4, f: 2 }], baseFret: 1 },
  // m7b5 / half-dim
  { tops: ["x", "", "", "o", "", ""], dots: [{ s: 1, f: 1 }, { s: 2, f: 2 }, { s: 3, f: 1 }, { s: 4, f: 2 }], baseFret: 4 },
  // dim / aug
  { tops: ["x", "x", "", "", "", ""], dots: [{ s: 2, f: 1 }, { s: 3, f: 2 }, { s: 4, f: 1 }], baseFret: 2 },
];

function parseChord(chord: string) {
  const len = chord.length > 1 && (chord[1] === "#" || chord[1] === "b") ? 2 : 1;
  const root = NOTE_INDEX[chord.slice(0, len)] ?? 0;
  const rest = chord.slice(len);
  let shapeIdx = 0;
  if (/m7b5|ø/.test(rest)) shapeIdx = 3;
  else if (/dim|aug/.test(rest)) shapeIdx = 4;
  else if (/maj7|Maj7/.test(rest)) shapeIdx = 1;
  else if (/^m/.test(rest)) shapeIdx = 0;
  else if (/7/.test(rest)) shapeIdx = 2;
  else shapeIdx = 1;
  return { root, shapeIdx };
}

export function GuitarVoicing({ chord = "Cm7" }: { chord?: string; fret?: string }) {
  const { tops, dots, fretLabel } = useMemo(() => {
    const { root, shapeIdx } = parseChord(chord);
    const shape = SHAPES[shapeIdx];
    const fretNum = ((shape.baseFret + root - 1) % 12) + 1;
    return { tops: shape.tops, dots: shape.dots, fretLabel: `${fretNum}fr` };
  }, [chord]);

  return (
    <div className="rounded-xl border border-gold/15 bg-gradient-piano p-2.5 shadow-piano">
      <div className="text-center text-[8px] uppercase tracking-[0.2em] text-gold/80">
        Guitar Voicing
      </div>
      <div className="mt-0.5 text-center font-display text-lg text-cream transition-colors duration-200">
        {chord}
      </div>

      <div className="mx-auto mt-1.5 w-24">
        <div className="flex justify-between px-0.5 text-[8px] text-gold/70">
          {tops.map((t, i) => (
            <span key={i} className="w-2 text-center">{t}</span>
          ))}
        </div>
        <div className="relative mt-0.5 grid grid-cols-6 grid-rows-3 rounded-md border border-gold/40 bg-transparent">
          {[1, 2].map((r) => (
            <div
              key={r}
              className="pointer-events-none absolute left-0 right-0 h-px bg-gold/40"
              style={{ top: `${(r * 100) / 3}%` }}
            />
          ))}
          {[1, 2, 3, 4, 5].map((c) => (
            <div
              key={c}
              className="pointer-events-none absolute top-0 bottom-0 w-px bg-gold/40"
              style={{ left: `${(c * 100) / 6}%` }}
            />
          ))}
          {Array.from({ length: 18 }).map((_, i) => (
            <div key={i} className="aspect-square" />
          ))}
          {dots.map((d, i) => (
            <div
              key={i}
              className="absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gold shadow-gold-glow transition-all duration-200"
              style={{
                left: `${((d.s + 0.5) * 100) / 6}%`,
                top: `${((d.f - 0.5) * 100) / 3}%`,
              }}
            />
          ))}
        </div>
        <div className="mt-1 flex items-center justify-between text-[9px] text-gold/70">
          <button className="px-0.5 transition-smooth hover:text-gold">‹</button>
          <span>{fretLabel}</span>
          <button className="px-0.5 transition-smooth hover:text-gold">›</button>
        </div>
      </div>
    </div>
  );
}
