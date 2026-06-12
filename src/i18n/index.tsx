import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

const DICT = {
  es: {
    title: "Auron Lips",
    tone: "Tono",
    tempo: "Tempo",
    meter: "Compás",
    metronome: "Metrónomo",
    pianoGuide: "Piano guía",
    midi: "MIDI",
    play: "Reproducir",
    pause: "Pausar",
    upload: "Sube tu MP3 o pega tu link de YouTube",
    analyze: "Analizar",
    information: "Información",
    chordMode: "Modo de acordes",
    scales: "Escalas sugeridas",
    export: "Exportar",
    pdfDesc: "Exportar PDF",
    midiDesc: "Exportar MIDI",
    fullAnalysis: "Ver análisis completo",
    moreScales: "Ver más escalas",
    analyzing: "Analizando armonía…",
    detecting: "Detectando progresiones…",
    building: "Construyendo mapa tonal…",
    voicing: "Guitar Voicing",
    footer: "Auron · Estudio de análisis musical con IA",
  },
  en: {
    title: "Auron Lips",
    tone: "Key",
    tempo: "Tempo",
    meter: "Meter",
    metronome: "Metronome",
    pianoGuide: "Piano guide",
    midi: "MIDI",
    play: "Play",
    pause: "Pause",
    upload: "Upload your MP3 or paste a YouTube link",
    analyze: "Analyze",
    information: "Information",
    chordMode: "Chord mode",
    scales: "Suggested scales",
    export: "Export",
    pdfDesc: "Export PDF",
    midiDesc: "Export MIDI",
    fullAnalysis: "View full analysis",
    moreScales: "More scales",
    analyzing: "Analyzing harmony…",
    detecting: "Detecting progressions…",
    building: "Building tonal map…",
    voicing: "Guitar Voicing",
    footer: "Auron · AI Music Analysis Studio",
  },
} as const;

export type Lang = keyof typeof DICT;
export type Key = keyof (typeof DICT)["es"];

type Ctx = {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (k: Key) => string;
};

const I18nCtx = createContext<Ctx | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>("es");
  const t = useCallback((k: Key) => DICT[lang][k] ?? k, [lang]);
  const value = useMemo(() => ({ lang, setLang, t }), [lang, t]);
  return <I18nCtx.Provider value={value}>{children}</I18nCtx.Provider>;
}

export function useI18n(): Ctx {
  const ctx = useContext(I18nCtx);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}
