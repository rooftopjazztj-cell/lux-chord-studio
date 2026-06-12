import { Globe, Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n, type Lang } from "@/i18n";

const OPTIONS: { code: Lang; label: string; flag: string }[] = [
  { code: "es", label: "Español", flag: "🇲🇽" },
  { code: "en", label: "English", flag: "🇺🇸" },
];

export function LanguageSwitcher() {
  const { lang, setLang } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const current = OPTIONS.find((o) => o.code === lang)!;

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 rounded-full border border-gold/25 bg-piano/50 px-2.5 py-1 text-[11px] font-medium text-cream/90 backdrop-blur transition-smooth hover:border-gold/60 hover:text-cream hover:shadow-gold-glow"
        aria-label="Language"
      >
        <Globe className="h-3 w-3 text-gold/80" />
        <span className="uppercase tracking-[0.18em]">{current.code}</span>
        <span aria-hidden className="text-[9px] text-cream/50">▾</span>
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-36 overflow-hidden rounded-xl border border-gold/20 bg-piano/95 shadow-piano backdrop-blur-md animate-in fade-in slide-in-from-top-1">
          {OPTIONS.map((o) => {
            const active = o.code === lang;
            return (
              <button
                key={o.code}
                onClick={() => {
                  setLang(o.code);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12px] transition-smooth hover:bg-gold/10 ${
                  active ? "text-gold" : "text-cream/85"
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="text-base leading-none">{o.flag}</span>
                  <span>{o.label}</span>
                </span>
                {active && <Check className="h-3 w-3" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
