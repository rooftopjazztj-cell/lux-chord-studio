import { chordSpansForBar, splitBarChords } from "@/lib/music";

export function ChordStaff({
  section,
  bars,
  startBar,
  chords,
  activeIndex,
  activeChordIndex,
  isCurrentSection = false,
  beatFloat = 0,
  beatsPerBar = 4,
  onSeek,
}: {
  section: string;
  bars: string;
  startBar: number;
  chords: string[];
  activeIndex?: number;
  activeChordIndex?: number;
  isCurrentSection?: boolean;
  beatFloat?: number;
  beatsPerBar?: number;
  onSeek?: (absoluteBar: number, beatOffset: number) => void;
}) {
  const barProgress = Math.max(0, Math.min(1, beatFloat / beatsPerBar));
  const barsPerSystem = 4;
  const systems = Array.from(
    { length: Math.ceil(chords.length / barsPerSystem) },
    (_, systemIdx) => ({
      startIndex: systemIdx * barsPerSystem,
      chords: chords.slice(systemIdx * barsPerSystem, systemIdx * barsPerSystem + barsPerSystem),
    }),
  );
  return (
    <div
      className="relative w-full transition-opacity duration-500"
      data-section
      data-active-section={isCurrentSection || undefined}
      style={{ opacity: isCurrentSection || activeIndex === undefined ? 1 : 0.78 }}
    >
      {section && (
        <div className="mb-1 flex items-baseline gap-2 text-ink">
          <span
            className={`font-display text-[13px] font-semibold tracking-[0.22em] transition-colors ${
              isCurrentSection ? "text-ink" : "text-ink/75"
            }`}
          >
            {section}
          </span>
          {bars && <span className="text-[10px] italic text-ink/55">({bars})</span>}
        </div>
      )}
      <div className="flex flex-col gap-3">
        {systems.map((system) => (
          <div key={system.startIndex} className="relative overflow-hidden">
            {/* clef + time signature — repeated per visual system, never global */}
            <div
              className="absolute left-0 flex -translate-y-1/2 items-center gap-1.5 font-display text-ink/80"
              style={{ top: "calc(clamp(28px, 4vh, 40px) / 2)" }}
            >
              <span className="text-3xl leading-none">𝄞</span>
              <div className="flex flex-col text-[12px] font-bold leading-none">
                <span>4</span>
                <span>4</span>
              </div>
              <span className="ml-1 text-[10px] tracking-tight text-ink/55">♭♭♭</span>
            </div>
            {/* Each visual system owns its staff row and matching chord row. */}
            <div className="ml-14 grid grid-cols-4 items-start">
              {system.chords.map((barChordText, idx) => {
                const sectionBarIndex = system.startIndex + idx;
                const isActive = activeIndex === sectionBarIndex;
                const barChords = splitBarChords(barChordText);
                const spans = chordSpansForBar(barChords, beatsPerBar);
                const absoluteBar = startBar + sectionBarIndex;
                const isLast = idx === system.chords.length - 1;
                return (
                  <div key={sectionBarIndex} className="min-w-0 overflow-hidden">
                    <div
                      data-active-bar={isActive || undefined}
                      onClick={(e) => {
                        if (!onSeek) return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const ratio = Math.max(
                          0,
                          Math.min(1, (e.clientX - rect.left) / rect.width),
                        );
                        onSeek(absoluteBar, ratio * beatsPerBar);
                      }}
                      className={`group relative cursor-pointer transition-colors duration-300 ${
                        isActive ? "bg-gold/10" : "hover:bg-ink/5"
                      }`}
                      style={{ height: "clamp(28px, 4vh, 40px)" }}
                    >
                      {/* 5 staff lines */}
                      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between py-1.5">
                        {Array.from({ length: 5 }).map((_, j) => (
                          <div key={j} className="h-px w-full bg-ink/35" />
                        ))}
                      </div>
                      {/* bar line (right) — aligned with staff lines, doesn't stick out */}
                      {!isLast && (
                        <span className="pointer-events-none absolute right-0 top-1.5 bottom-1.5 w-px bg-ink/45" />
                      )}
                      {/* bar number */}
                      <span className="absolute -top-3 left-1 text-[10px] text-ink/55">
                        {absoluteBar}
                      </span>
                      {/* beat grid and active harmonic spans */}
                      <div className="pointer-events-none absolute inset-y-0 left-0 right-0">
                        {Array.from({ length: Math.max(0, beatsPerBar - 1) }).map((_, beatIdx) => (
                          <span
                            key={beatIdx}
                            className="absolute top-1.5 bottom-1.5 w-px bg-ink/15"
                            style={{ left: `${((beatIdx + 1) / beatsPerBar) * 100}%` }}
                          />
                        ))}
                        {isActive &&
                          spans.map((span, spanIdx) => {
                            const chordActive = activeChordIndex === spanIdx;
                            return (
                              <span
                                key={`${span.chord}-${span.startBeat}`}
                                className={`absolute bottom-1.5 top-1.5 transition-colors duration-75 ${
                                  chordActive ? "bg-gold/16" : "bg-ink/5"
                                }`}
                                style={{
                                  left: `${(span.startBeat / beatsPerBar) * 100}%`,
                                  width: `${((span.endBeat - span.startBeat) / beatsPerBar) * 100}%`,
                                }}
                              />
                            );
                          })}
                      </div>
                      {isActive && (
                        <div
                          className="pointer-events-none absolute top-1 bottom-1 z-10 w-[2px] rounded-full bg-gold shadow-[0_0_10px_oklch(0.82_0.11_75/0.9)]"
                          style={{
                            left: `${barProgress * 100}%`,
                          }}
                        />
                      )}
                    </div>
                    {/* Chord labels for THIS bar only — locked below this staff segment. */}
                    <div className="relative h-[22px] overflow-hidden border-r border-ink/10 last:border-r-0">
                      {barChords.length === 0 &&
                        sectionBarIndex === 0 &&
                        /intro|instrumental|efecto|fx|bass/i.test(section) && (
                          <span className="absolute inset-y-0 left-1 flex items-start pt-1 text-[10px] italic text-ink/45">
                            {/intro/i.test(section) ? "intro / efecto" : "instrumental"}
                          </span>
                        )}
                      {barChords.map((ch, chordIdx) => {
                        if (!ch) return null;
                        const span = spans[chordIdx];
                        if (!span) return null;
                        const chordActive = isActive && activeChordIndex === chordIdx;
                        const startPct = (span.startBeat / beatsPerBar) * 100;
                        const widthPct = ((span.endBeat - span.startBeat) / beatsPerBar) * 100;
                        return (
                          <button
                            type="button"
                            key={`${ch}-${chordIdx}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onSeek) onSeek(absoluteBar, span.startBeat);
                            }}
                            className={`absolute inset-y-0 flex min-w-0 items-start justify-center px-0.5 pt-1 font-display leading-none transition-all duration-150 ${
                              chordActive
                                ? "rounded-sm bg-gold/30 text-ink shadow-gold-glow"
                                : isActive
                                  ? "text-ink/95 hover:text-ink"
                                  : "text-ink/78 hover:text-ink"
                            }`}
                            style={{
                              left: `${startPct}%`,
                              width: `${widthPct}%`,
                              fontSize: "clamp(10px, 1.45vh, 14px)",
                            }}
                          >
                            <span className="max-w-full overflow-hidden text-ellipsis whitespace-nowrap">
                              {ch}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
