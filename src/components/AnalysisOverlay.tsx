import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { useI18n } from "@/i18n";

export function AnalysisOverlay({ open }: { open: boolean }) {
  const { t } = useI18n();
  const phrases = [t("analyzing"), t("detecting"), t("building")];
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (!open) return;
    setIdx(0);
    const t1 = window.setTimeout(() => setIdx(1), 900);
    const t2 = window.setTimeout(() => setIdx(2), 1800);
    const t3 = window.setTimeout(() => setIdx(0), 2700);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-piano/80 backdrop-blur-md animate-in fade-in duration-300">
      <div className="relative flex flex-col items-center gap-6 px-8 py-10 text-center">
        {/* Rotating gold ring */}
        <div className="relative h-28 w-28">
          <div className="absolute inset-0 rounded-full border border-gold/30" />
          <div
            className="absolute inset-0 rounded-full border-2 border-transparent border-t-gold border-r-gold/60"
            style={{ animation: "spin 1.4s linear infinite" }}
          />
          <div className="absolute inset-3 rounded-full bg-gradient-to-br from-gold/30 to-transparent blur-xl" />
          <div className="absolute inset-0 grid place-items-center">
            <Sparkles className="h-8 w-8 text-gold animate-pulse" />
          </div>
        </div>
        {/* Phrase */}
        <div className="min-h-[2.5rem]">
          <p
            key={idx}
            className="font-display text-2xl italic text-cream animate-in fade-in slide-in-from-bottom-2 duration-500"
          >
            {phrases[idx]}
          </p>
        </div>
        {/* Bar */}
        <div className="h-0.5 w-64 overflow-hidden rounded-full bg-cream/10">
          <div
            className="h-full bg-gradient-gold"
            style={{ animation: "analysis-bar 2.7s cubic-bezier(0.4,0,0.2,1) forwards" }}
          />
        </div>
      </div>
      <style>{`
        @keyframes analysis-bar { from { width: 0% } to { width: 100% } }
      `}</style>
    </div>
  );
}
