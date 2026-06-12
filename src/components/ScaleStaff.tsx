import { diatonicStep, parseSpelling, scaleMidiNotes, type ScaleDef } from "@/lib/scales";
import { Pause, Play, X } from "lucide-react";

// Treble clef: bottom line E4 = diatonic step 30, top line F5 = 38.
// 5 lines + 4 spaces span steps 30..38 (8 half-step units of vertical spacing).
const BOTTOM_STEP = 30; // E4
const TOP_STEP = 38; // F5
const STEP_SPAN = TOP_STEP - BOTTOM_STEP; // 8

export function ScaleStaff({
  scale,
  activeIndex,
  isPaused = false,
  onToggle,
  onClose,
}: {
  scale: ScaleDef;
  activeIndex: number;
  isPaused?: boolean;
  onToggle?: () => void;
  onClose: () => void;
}) {
  const midis = scaleMidiNotes(scale);
  const notes = midis.map((midi, i) => {
    const spelling = scale.spellings[i] ?? "";
    const step = diatonicStep(spelling, midi);
    const { letter, accidental } = parseSpelling(spelling);
    // y position as percentage from top of staff area.
    // step=TOP_STEP → 0%, step=BOTTOM_STEP → 100%.
    const yPct = ((TOP_STEP - step) / STEP_SPAN) * 100;
    return { midi, spelling, step, letter, accidental, yPct };
  });

  // Staff inner padding (in % of staff height) so notes above/below get room.
  const PAD_TOP = 40; // % — room for high ledger lines if any
  const PAD_BOT = 60; // % — room for middle-C ledger line

  return (
    <div className="relative mx-auto w-full max-w-3xl rounded-xl border border-gold/20 bg-cream/40 p-4 shadow-inner">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-baseline gap-2">
          <span className="text-[10px] uppercase tracking-[0.25em] text-ink/60">
            Modo escala
          </span>
          <span className="font-display text-lg italic text-ink">{scale.label}</span>
        </div>
        <div className="flex items-center gap-2">
          {onToggle && (
            <button
              onClick={onToggle}
              aria-label={isPaused ? "Reanudar escala" : "Pausar escala"}
              className="grid h-7 w-7 place-items-center rounded-full border border-gold/40 text-gold transition-smooth hover:bg-gold/10"
            >
              {isPaused ? <Play className="h-3.5 w-3.5 translate-x-[1px]" /> : <Pause className="h-3.5 w-3.5" />}
            </button>
          )}
          <button
            onClick={onClose}
            aria-label="Cerrar modo escala"
            className="grid h-7 w-7 place-items-center rounded-full border border-ink/20 text-ink/70 transition-smooth hover:bg-ink/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="relative">
        {/* clef */}
        <div className="absolute left-0 top-1/2 z-10 flex -translate-y-1/2 items-center font-display text-ink/80">
          <span className="text-[44px] leading-none">𝄞</span>
        </div>

        <div
          className="ml-12 relative"
          style={{
            height: "clamp(120px, 18vh, 170px)",
            paddingTop: `${PAD_TOP}px`,
            paddingBottom: `${PAD_BOT}px`,
          }}
        >
          {/* staff area */}
          <div className="relative h-full w-full">
            {/* 5 staff lines */}
            <div className="pointer-events-none absolute inset-0">
              {Array.from({ length: 5 }).map((_, j) => (
                <div
                  key={j}
                  className="absolute left-0 right-0 h-px bg-ink/40"
                  style={{ top: `${(j / 4) * 100}%` }}
                />
              ))}
            </div>

            {/* note columns */}
            <div
              className="relative h-full w-full"
              style={{ display: "grid", gridTemplateColumns: `repeat(${notes.length}, minmax(0,1fr))` }}
            >
              {notes.map((n, idx) => {
                const active = idx === activeIndex;
                const needsLedgerBelow = n.step < BOTTOM_STEP;
                const needsLedgerAbove = n.step > TOP_STEP;
                // For middle C (step 28), draw ledger line at the note row.
                return (
                  <div key={idx} className="relative">
                    {/* Ledger line(s) — middle C / above staff */}
                    {needsLedgerBelow && (
                      <div
                        className="absolute left-1/2 h-px w-6 -translate-x-1/2 bg-ink/45"
                        style={{ top: `${n.yPct}%` }}
                      />
                    )}
                    {needsLedgerAbove && (
                      <div
                        className="absolute left-1/2 h-px w-6 -translate-x-1/2 bg-ink/45"
                        style={{ top: `${n.yPct}%` }}
                      />
                    )}

                    {/* Notehead */}
                    <div
                      className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2"
                      style={{ top: `${n.yPct}%` }}
                    >
                      <div className="flex items-center gap-1">
                        {n.accidental && (
                          <span
                            className={`font-display text-base leading-none transition-colors ${
                              active ? "text-ink" : "text-ink/70"
                            }`}
                          >
                            {n.accidental === "b" ? "♭" : "♯"}
                          </span>
                        )}
                        <span
                          className={`block h-[14px] w-[18px] rounded-[50%] transition-all duration-200 ${
                            active
                              ? "scale-125 bg-gold shadow-[0_0_18px_oklch(0.82_0.11_75/0.9)]"
                              : "bg-ink/85"
                          }`}
                          style={{ transform: `rotate(-18deg)${active ? " scale(1.2)" : ""}` }}
                        />
                      </div>
                    </div>

                    {/* Note name strip below staff */}
                    <div
                      className="absolute left-0 right-0 text-center font-display text-[12px] transition-colors"
                      style={{ top: `calc(100% + 6px)` }}
                    >
                      <span className={active ? "text-ink" : "text-ink/55"}>{n.spelling}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
