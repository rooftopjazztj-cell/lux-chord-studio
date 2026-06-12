export function Toggle({
  on,
  onChange,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 rounded-full border transition-smooth ${
        on
          ? "border-gold/60 bg-gradient-gold shadow-gold-glow"
          : "border-ink/20 bg-ink/10"
      }`}
    >
      <span
        className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-piano shadow-md transition-smooth ${
          on ? "left-[calc(100%-1.25rem)]" : "left-1"
        }`}
      />
      <span
        className={`absolute inset-0 grid place-items-center text-[9px] font-semibold tracking-widest ${
          on ? "pl-1.5 text-piano" : "pl-5 text-foreground/50"
        }`}
      >
        {on ? "ON" : "OFF"}
      </span>
    </button>
  );
}
