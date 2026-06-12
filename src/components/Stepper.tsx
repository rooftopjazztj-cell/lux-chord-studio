import { Minus, Plus } from "lucide-react";

export function Stepper({
  label,
  value,
  onPrev,
  onNext,
}: {
  label: string;
  value: string;
  onPrev?: () => void;
  onNext?: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-[9px] uppercase tracking-[0.18em] text-ink/60">{label}</span>
      <div className="flex items-center gap-1">
        <button
          onClick={onPrev}
          aria-label={`Previous ${label}`}
          className="grid h-5 w-5 place-items-center rounded-full border border-ink/15 bg-cream/60 text-ink/70 transition-smooth hover:border-gold hover:text-ink hover:shadow-gold-glow"
        >
          <Minus className="h-2.5 w-2.5" />
        </button>
        <div className="min-w-[62px] rounded-md border border-ink/15 bg-cream/80 px-2 py-0.5 text-center font-display text-xs text-ink shadow-[inset_0_1px_2px_oklch(0_0_0/0.08)]">
          {value}
        </div>
        <button
          onClick={onNext}
          aria-label={`Next ${label}`}
          className="grid h-5 w-5 place-items-center rounded-full border border-ink/15 bg-cream/60 text-ink/70 transition-smooth hover:border-gold hover:text-ink hover:shadow-gold-glow"
        >
          <Plus className="h-2.5 w-2.5" />
        </button>
      </div>
    </div>
  );
}
