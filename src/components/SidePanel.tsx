import { useRef } from "react";
import {
  Upload,
  Search,
  FileText,
  Music2,
  Play,
  Pause,
  Lock,
  Square,
  X,
  Youtube,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { useI18n } from "@/i18n";
import { SUGGESTED_SCALES, type ScaleDef } from "@/lib/scales";
import type { YouTubeMeta } from "@/lib/youtube";
import type { AudioAnalysisResult } from "@/lib/audio-analysis";

function fmtTime(s: number) {
  if (!isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

function PanelCard({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <div className="rounded-xl border border-gold/15 bg-gradient-piano p-3 shadow-piano">
      {title && (
        <div className="mb-2 text-[9px] uppercase tracking-[0.25em] text-gold/80">{title}</div>
      )}
      {children}
    </div>
  );
}

export function SidePanel({
  songKey,
  bpm,
  meter,
  onAnalyze,
  onExportPdf,
  onPlayScale,
  activeScaleId,
  isScalePaused = false,
  lockedScaleIds = [],
  onAudioFile,
  audioName,
  audioIsPlaying = false,
  audioCurrentTime = 0,
  audioDuration = 0,
  onAudioToggle,
  onAudioStop,
  onAudioSeek,
  onAudioClear,
  analysis,
  ytInput = "",
  ytStatus = "idle",
  ytMeta = null,
  onYtChange,
  onYtClear,
}: {
  songKey: string;
  bpm: number;
  meter: string;
  mode?: "Original" | "Fácil" | "Jazz";
  onMode?: (m: "Original" | "Fácil" | "Jazz") => void;
  onAnalyze: () => void;
  onExportPdf: () => void;
  onPlayScale: (scale: ScaleDef) => void;
  activeScaleId?: string | null;
  isScalePaused?: boolean;
  lockedScaleIds?: string[];
  onAudioFile?: (file: File) => void;
  audioName?: string | null;
  audioIsPlaying?: boolean;
  audioCurrentTime?: number;
  audioDuration?: number;
  onAudioToggle?: () => void;
  onAudioStop?: () => void;
  onAudioSeek?: (t: number) => void;
  onAudioClear?: () => void;
  analysis?: AudioAnalysisResult | null;
  ytInput?: string;
  ytStatus?: "idle" | "loading" | "ready" | "invalid" | "error";
  ytMeta?: YouTubeMeta | null;
  onYtChange?: (v: string) => void;
  onYtClear?: () => void;
}) {
  const { t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hasAudio = !!audioName;
  const hasAnalyzableSource = hasAudio || ytStatus === "ready";
  const progress = audioDuration > 0 ? audioCurrentTime / audioDuration : 0;
  return (
    <aside className="flex w-full shrink-0 flex-col gap-3 md:w-[260px]">
      {/* Upload */}
      <PanelCard>
        <div className="flex flex-col items-center text-center">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/mpeg,audio/mp3,.mp3,audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onAudioFile?.(f);
              // Reset so picking the same file again still fires onChange.
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="grid h-10 w-10 place-items-center rounded-full border border-gold/40 text-gold transition-smooth hover:bg-gold/10 hover:shadow-gold-glow"
            aria-label={t("upload")}
          >
            <Upload className="h-4 w-4" />
          </button>
          <p
            className="mt-2 cursor-pointer font-display text-sm leading-tight text-cream hover:text-gold"
            onClick={() => fileInputRef.current?.click()}
          >
            {t("upload")}
          </p>

          {hasAudio && (
            <div className="mt-3 w-full rounded-lg border border-gold/25 bg-piano/70 p-2 text-left shadow-[inset_0_1px_0_oklch(1_0_0/0.04)]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onAudioToggle}
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-gold/50 text-gold transition-smooth hover:bg-gold/10 hover:shadow-gold-glow"
                  aria-label={audioIsPlaying ? "Pausar" : "Reproducir"}
                >
                  {audioIsPlaying ? (
                    <Pause className="h-3 w-3 fill-current" />
                  ) : (
                    <Play className="h-3 w-3 translate-x-[1px] fill-current" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onAudioStop}
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-cream/15 text-cream/70 transition-smooth hover:border-gold/40 hover:text-gold"
                  aria-label="Detener"
                >
                  <Square className="h-2.5 w-2.5 fill-current" />
                </button>
                <div className="min-w-0 flex-1">
                  <div
                    className="truncate text-[11px] text-cream/90"
                    title={audioName ?? undefined}
                  >
                    ♪ {audioName}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1 text-[9px] tabular-nums text-cream/55">
                    <span>{fmtTime(audioCurrentTime)}</span>
                    <span className="text-cream/30">/</span>
                    <span>{fmtTime(audioDuration)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onAudioClear}
                  className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-cream/40 transition-smooth hover:bg-cream/10 hover:text-cream"
                  aria-label="Quitar audio"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={audioDuration || 0}
                step={0.01}
                value={Math.min(audioCurrentTime, audioDuration || 0)}
                onChange={(e) => onAudioSeek?.(parseFloat(e.target.value))}
                className="mt-2 h-1 w-full cursor-pointer appearance-none rounded-full bg-cream/10 accent-gold"
                style={{
                  background: `linear-gradient(to right, oklch(0.78 0.12 78) ${progress * 100}%, oklch(1 0 0 / 0.10) ${progress * 100}%)`,
                }}
              />
            </div>
          )}

          <div
            className={`mt-3 flex w-full items-center gap-2 rounded-lg border bg-piano/60 px-2 py-1.5 transition-colors ${
              ytStatus === "ready"
                ? "border-emerald-400/40"
                : ytStatus === "invalid"
                  ? "border-rose-400/40"
                  : "border-gold/20"
            }`}
          >
            <Youtube
              className={`h-3 w-3 shrink-0 ${
                ytStatus === "ready"
                  ? "text-emerald-400"
                  : ytStatus === "invalid"
                    ? "text-rose-400"
                    : "text-gold/70"
              }`}
            />
            <input
              value={ytInput}
              onChange={(e) => onYtChange?.(e.target.value)}
              placeholder="https://youtube.com/..."
              className="w-full bg-transparent text-[11px] text-cream placeholder:text-cream/40 focus:outline-none"
            />
            {ytStatus === "loading" && (
              <Loader2 className="h-3 w-3 shrink-0 animate-spin text-gold/70" />
            )}
            {ytInput && (
              <button
                onClick={onYtClear}
                className="grid h-4 w-4 shrink-0 place-items-center rounded-full text-cream/40 hover:bg-cream/10 hover:text-cream"
                aria-label="Limpiar link"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            )}
          </div>

          {ytStatus === "ready" && ytMeta && (
            <div className="mt-2 w-full overflow-hidden rounded-lg border border-emerald-400/25 bg-piano/70 text-left">
              <div className="relative aspect-video w-full overflow-hidden bg-black/60">
                <img
                  src={ytMeta.thumbnail}
                  alt={ytMeta.title}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-piano/90 via-transparent to-transparent" />
                <div className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-piano/80 px-1.5 py-0.5 text-[8px] uppercase tracking-[0.18em] text-emerald-300">
                  <CheckCircle2 className="h-2.5 w-2.5" /> Listo
                </div>
              </div>
              <div className="p-2">
                <div
                  className="line-clamp-2 text-[11px] leading-snug text-cream/90"
                  title={ytMeta.title}
                >
                  {ytMeta.title}
                </div>
                {ytMeta.author && (
                  <div className="mt-0.5 truncate text-[9px] uppercase tracking-[0.16em] text-cream/45">
                    {ytMeta.author}
                  </div>
                )}
                <div className="mt-1 text-[9px] text-cream/40">
                  Referencia para análisis musical
                </div>
              </div>
            </div>
          )}

          {ytStatus === "invalid" && ytInput.trim().length > 4 && (
            <div className="mt-1.5 flex items-center gap-1 text-[10px] text-rose-300/85">
              <AlertCircle className="h-3 w-3" /> Link de YouTube inválido
            </div>
          )}

          <button
            onClick={onAnalyze}
            disabled={!hasAnalyzableSource || analysis?.status === "pending"}
            className="group mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-gold px-3 py-1.5 text-sm font-medium text-piano shadow-gold-glow transition-smooth hover:brightness-110 hover:scale-[1.02]"
          >
            {analysis?.status === "pending" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Search className="h-3.5 w-3.5 transition-transform group-hover:rotate-12" />
            )}
            {analysis?.status === "pending" ? "Analizando…" : t("analyze")}
          </button>
        </div>
      </PanelCard>

      {/* Information */}
      <PanelCard title={t("information")}>
        <dl className="space-y-2 text-sm">
          {[
            [`${t("tone")}:`, songKey],
            [`${t("tempo")}:`, `${bpm} BPM`],
            [`${t("meter")}:`, meter],
            ...(audioDuration > 0
              ? [["Duración:", fmtTime(audioDuration)] as [string, string]]
              : []),
            [
              "Análisis:",
              analysis?.status === "ready"
                ? "Manual · aplicado"
                : analysis?.status === "pending"
                  ? "Procesando…"
                  : analysis?.status === "error"
                    ? "Error"
                    : hasAudio
                      ? "Pendiente"
                      : "—",
            ],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between text-cream/85">
              <dt className="text-cream/60">{k}</dt>
              <dd className="font-medium tabular-nums transition-colors">{v}</dd>
            </div>
          ))}
        </dl>

        {analysis && analysis.status !== "idle" && (
          <div className="mt-3 rounded-lg border border-gold/15 bg-piano/40 p-2">
            <div className="mb-1.5 flex items-center justify-between text-[9px] uppercase tracking-[0.22em] text-gold/70">
              <span>Análisis detectado</span>
              {analysis.status === "pending" && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
              {analysis.status === "ready" && (
                <CheckCircle2 className="h-2.5 w-2.5 text-emerald-400" />
              )}
            </div>
            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between text-cream/80">
                <span className="text-cream/55">BPM aprox.</span>
                <span className="tabular-nums">{analysis.bpm ?? "—"}</span>
              </div>
              <div className="flex justify-between text-cream/80">
                <span className="text-cream/55">Tonalidad</span>
                <span>{analysis.key ?? "—"}</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-cream/80">
                <span className="text-cream/55">Energía</span>
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-cream/10">
                  <div
                    className="h-full bg-gradient-gold transition-all"
                    style={{ width: `${Math.round((analysis.energy ?? 0) * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        <button className="mt-4 w-full rounded-lg border border-gold/25 py-2 text-xs uppercase tracking-[0.2em] text-gold/90 transition-smooth hover:bg-gold/10">
          {t("fullAnalysis")}
        </button>
      </PanelCard>

      {/* Suggested scales — interactive */}
      <PanelCard title={t("scales")}>
        <ul className="space-y-1.5">
          {SUGGESTED_SCALES.map((scale) => {
            const active = activeScaleId === scale.id;
            const locked = !active && lockedScaleIds.includes(scale.id);
            return (
              <li key={scale.id}>
                <button
                  onClick={() => onPlayScale(scale)}
                  title={locked ? "Disponible en Premium" : undefined}
                  className={`group flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-sm transition-smooth ${
                    active
                      ? "border-gold/60 bg-gold/15 text-cream shadow-gold-glow"
                      : locked
                        ? "border-cream/10 bg-piano/30 text-cream/45 hover:border-gold/30"
                        : "border-gold/15 bg-piano/40 text-cream/85 hover:border-gold/40 hover:bg-piano/60"
                  }`}
                >
                  <span
                    className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border transition-colors ${
                      active
                        ? "border-gold bg-gold text-piano"
                        : locked
                          ? "border-cream/20 text-cream/40"
                          : "border-gold/40 text-gold group-hover:border-gold group-hover:bg-gold/10"
                    }`}
                  >
                    {locked ? (
                      <Lock className="h-2.5 w-2.5" />
                    ) : active && !isScalePaused ? (
                      <Pause className="h-2.5 w-2.5 fill-current" />
                    ) : (
                      <Play className="h-2.5 w-2.5 translate-x-[1px] fill-current" />
                    )}
                  </span>
                  <span className="flex-1 truncate">{scale.label}</span>
                  {locked && (
                    <span className="text-[9px] uppercase tracking-[0.18em] text-gold/70">
                      Premium
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </PanelCard>

      {/* Export */}
      <PanelCard title={t("export")}>
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={onExportPdf}
            className="group flex flex-col items-start gap-1 rounded-xl border border-gold/20 bg-piano/40 p-3 text-left transition-smooth hover:border-gold/60 hover:shadow-gold-glow"
          >
            <FileText className="h-4 w-4 text-gold" />
            <div>
              <div className="text-sm text-cream">PDF</div>
              <div className="text-[10px] text-cream/55">{t("pdfDesc")}</div>
            </div>
          </button>
          <button className="group flex flex-col items-start gap-1 rounded-xl border border-gold/20 bg-piano/40 p-3 text-left transition-smooth hover:border-gold/60 hover:shadow-gold-glow">
            <Music2 className="h-4 w-4 text-gold" />
            <div>
              <div className="text-sm text-cream">MIDI</div>
              <div className="text-[10px] text-cream/55">{t("midiDesc")}</div>
            </div>
          </button>
        </div>
      </PanelCard>
    </aside>
  );
}
