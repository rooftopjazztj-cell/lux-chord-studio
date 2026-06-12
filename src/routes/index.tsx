import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Bell, Play, Pause, LogOut, Sparkles, User as UserIcon } from "lucide-react";
import { Piano } from "@/components/Piano";
import { Stepper } from "@/components/Stepper";
import { Toggle } from "@/components/Toggle";

import { SidePanel } from "@/components/SidePanel";
import { ScoreSheet } from "@/components/ScoreSheet";
import { ScaleStaff } from "@/components/ScaleStaff";
import { AnalysisOverlay } from "@/components/AnalysisOverlay";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { usePlaybackEngine } from "@/hooks/usePlaybackEngine";
import { useMetronome } from "@/hooks/useMetronome";
import { useHarmonySynth } from "@/hooks/useHarmonySynth";
import { useScalePlayer } from "@/hooks/useScalePlayer";
import { useMidiInput } from "@/hooks/useMidiInput";
import { useAudioFile } from "@/hooks/useAudioFile";
import { useYouTubeLink } from "@/hooks/useYoutubeLink";
import { useAuth } from "@/hooks/useAuth";
import { useDemoCredits } from "@/hooks/useDemoCredits";
import { useI18n } from "@/i18n";

export const Route = createFileRoute("/")({
  component: StudioPage,
});

function StudioPage() {
  const engine = usePlaybackEngine();
  const { t } = useI18n();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const demo = useDemoCredits();
  const [mode, setMode] = useState<"Original" | "Fácil" | "Jazz">("Original");
  const [analyzing, setAnalyzing] = useState(false);
  const [paywall, setPaywall] = useState(false);
  const scalePlayer = useScalePlayer();
  const scaleActive = scalePlayer.isActive;
  const midi = useMidiInput(engine.midiOn);
  const audio = useAudioFile();
  const yt = useYouTubeLink();
  const isPremium = demo.credits?.is_premium ?? false;
  const [usedScales, setUsedScales] = useState<Set<string>>(new Set());
  const [scaleLockMsg, setScaleLockMsg] = useState<string | null>(null);

  // Entering scale mode pauses the song so only the scale plays visually.
  useEffect(() => {
    if (scaleActive && engine.isPlaying) engine.togglePlay();
  }, [scaleActive, engine]);

  // When a scale session ends (auto-finish or close), mark it as used for free tier.
  const activeScaleId = scalePlayer.activeScale?.id ?? null;
  useEffect(() => {
    if (isPremium) return;
    if (!activeScaleId) return;
    const id = activeScaleId;
    return () => {
      setUsedScales((prev) => {
        if (prev.has(id)) return prev;
        const next = new Set(prev);
        next.add(id);
        return next;
      });
    };
  }, [activeScaleId, isPremium]);

  // Auto-dismiss the lock toast.
  useEffect(() => {
    if (!scaleLockMsg) return;
    const t = window.setTimeout(() => setScaleLockMsg(null), 3200);
    return () => window.clearTimeout(t);
  }, [scaleLockMsg]);

  useMetronome({
    on: engine.metronomeOn && !scaleActive,
    isPlaying: engine.isPlaying && !scaleActive,
    beatsPerBar: engine.meter.top,
    bpm: engine.bpm,
    timingOrigin: engine.timingOrigin,
  });
  useHarmonySynth({
    on: engine.pianoGuideOn && !scaleActive,
    isPlaying: engine.isPlaying && !scaleActive,
    midiNotes: engine.highlightMidiNotes,
    chordKey: engine.currentChordKey,
    bpm: engine.bpm,
    durationBeats: Math.max(1, engine.currentChordEndBeat - engine.currentChordStartBeat),
  });
  const beat = engine.beat;

  // Stage 3 — feed full lightweight analysis into the engine (BPM, key,
  // downbeat offset, harmonic start, duration, energy) so chart, click and
  // cursor breathe with the real audio.
  const analysisStatus = audio.analysis.status;
  const detectedBpm = audio.analysis.bpm;
  const detectedKey = audio.analysis.key;
  const detectedEnergy = audio.analysis.energy;
  const detectedDownbeat = audio.analysis.downbeatOffset;
  const detectedHarmonicStart = audio.analysis.harmonicStart;
  const detectedChords = audio.analysis.chords;
  const audioDurationSec = audio.analysis.durationSec ?? audio.duration;
  useEffect(() => {
    if (analysisStatus !== "ready") return;
    engine.applyDetected({
      bpm: detectedBpm,
      key: detectedKey,
      energy: detectedEnergy,
      downbeatOffset: detectedDownbeat,
      harmonicStart: detectedHarmonicStart,
      durationSec: audioDurationSec,
      chords: detectedChords,
    });
    // engine is stable enough; only re-run when detected values change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    analysisStatus,
    detectedBpm,
    detectedKey,
    detectedEnergy,
    detectedDownbeat,
    detectedHarmonicStart,
    detectedChords,
    audioDurationSec,
  ]);

  // The score transport is now a harmony playback reference: it plays the
  // detected piano chords/click/cursor without forcing the original song to run.
  const audioPause = audio.pause;
  const audioToggle = audio.toggle;
  const audioLoaded = !!audio.loaded;
  const hasMusicalAnalysis = audio.analysis.status === "ready";
  const enginePlaying = engine.isPlaying;
  useEffect(() => {
    if (enginePlaying && audioLoaded && hasMusicalAnalysis) audioPause();
  }, [audioLoaded, audioPause, enginePlaying, hasMusicalAnalysis]);

  const handleSeek = (absBar: number, beatOffset: number) => {
    engine.seekTo(absBar, beatOffset);
  };

  // While in scale mode, the piano highlights ONLY the active scale note.
  // Otherwise it highlights the chord voiced from its real root (Fm7 → F3..).
  const pianoHighlightMidi =
    scaleActive && scalePlayer.currentMidi !== null
      ? [scalePlayer.currentMidi]
      : engine.highlightMidiNotes;
  const pianoChordKey = scaleActive
    ? `scale:${scalePlayer.activeScale?.id}:${scalePlayer.activeIndex}`
    : engine.currentChordKey;
  // Keep the last chord visible after pause/stop so the user can study the voicing.
  const pianoShowHighlight = scaleActive ? true : engine.isPlaying || engine.hasPlayed;

  const meterLabel = `${engine.meter.top}/${engine.meter.bottom}`;
  const playbackProgress =
    engine.totalBeatPosition / Math.max(1, engine.totalBars * engine.meter.top);
  const secondsTotal = engine.totalBars * (60 / engine.bpm) * engine.meter.top;
  const secondsCurrent = engine.totalBeatPosition * (60 / engine.bpm);
  const fmt = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, "0")}`;
  };

  return (
    <main className="relative min-h-screen w-full px-3 py-3 md:px-5 md:py-4">
      {/* Top bar: user / credits + language switcher */}
      <div className="pointer-events-none absolute right-3 top-3 z-30 flex items-center gap-2 md:right-5 md:top-4">
        <div className="pointer-events-auto flex items-center gap-2">
          {user ? (
            <>
              <span
                className="hidden items-center gap-1.5 rounded-full border border-cream/15 bg-black/40 px-2.5 py-1 text-[11px] text-cream/80 backdrop-blur sm:inline-flex"
                title={
                  demo.credits?.is_premium
                    ? "Acceso premium"
                    : `${demo.remaining} demo${demo.remaining === 1 ? "" : "s"} restante${demo.remaining === 1 ? "" : "s"}`
                }
              >
                <Sparkles className="h-3 w-3 text-gold" />
                {demo.credits?.is_premium
                  ? "Premium"
                  : `${demo.remaining}/${demo.credits?.demos_limit ?? 1} demo`}
              </span>
              <button
                onClick={() => signOut()}
                className="inline-flex items-center gap-1 rounded-full border border-cream/15 bg-black/40 px-2.5 py-1 text-[11px] text-cream/80 backdrop-blur transition hover:bg-cream/10"
                title="Cerrar sesión"
              >
                <UserIcon className="h-3 w-3" />
                <span className="hidden sm:inline">{user.email?.split("@")[0]}</span>
                <LogOut className="h-3 w-3" />
              </button>
            </>
          ) : (
            <Link
              to="/login"
              className="inline-flex items-center gap-1 rounded-full border border-gold/40 bg-black/40 px-3 py-1 text-[11px] text-gold backdrop-blur transition hover:bg-gold/10"
            >
              Iniciar sesión
            </Link>
          )}
          <LanguageSwitcher />
        </div>
      </div>

      <div className="mx-auto flex max-w-[1600px] flex-col items-start gap-4 md:flex-row md:gap-5">
        {/* PIANO INSTRUMENT */}
        <section className="relative flex-1 stage-grain">
          {/* Piano body */}
          <div
            className="relative bg-gradient-to-br from-[oklch(0.10_0.005_60)] via-[oklch(0.06_0.005_60)] to-[oklch(0.03_0.005_60)] p-4 shadow-piano"
            style={{
              borderRadius: "10px 10px 6px 6px",
              boxShadow:
                "0 60px 120px -30px oklch(0 0 0 / 0.8), 0 30px 60px -15px oklch(0 0 0 / 0.6), inset 0 1px 0 oklch(1 0 0 / 0.06), inset 0 -2px 0 oklch(0 0 0 / 0.4)",
            }}
          >
            {/* Inner gold trim */}
            <div
              className="p-[1px]"
              style={{
                borderRadius: "6px 6px 4px 4px",
                background:
                  "linear-gradient(135deg, oklch(0.55 0.08 70 / 0.55), transparent 40%, oklch(0.55 0.08 70 / 0.3))",
              }}
            >
              {/* Paper score area — grand piano case silhouette */}
              <div
                className="paper-grain relative overflow-hidden bg-gradient-paper px-5 pb-6 pt-5 shadow-paper-inset md:px-8"
                style={{ borderRadius: "5px 5px 3px 3px" }}
              >
                {/* Title — reflects loaded track / YouTube reference */}
                {(() => {
                  const trackTitle =
                    (audio.loaded?.name ?? "").replace(/\.[^.]+$/, "") || yt.meta?.title || null;
                  return (
                    <>
                      <h1 className="text-center font-display text-2xl italic text-ink md:text-3xl">
                        {trackTitle ?? t("title")}
                      </h1>
                      {trackTitle && yt.meta?.author && (
                        <div className="mt-0.5 text-center text-[10px] uppercase tracking-[0.22em] text-ink/55">
                          {yt.meta.author}
                        </div>
                      )}
                    </>
                  );
                })()}
                <div className="mx-auto mt-1 h-px w-24 bg-gradient-to-r from-transparent via-ink/40 to-transparent" />

                {/* Top controls */}
                <div className="mt-3 flex flex-wrap items-end justify-center gap-4 md:gap-6">
                  <Stepper
                    label={t("tone")}
                    value={engine.keyLabel}
                    onPrev={() => engine.transposeBy(-1)}
                    onNext={() => engine.transposeBy(1)}
                  />
                  <Stepper
                    label={t("tempo")}
                    value={`${engine.bpm} BPM`}
                    onPrev={() => engine.nudgeBpm(-2)}
                    onNext={() => engine.nudgeBpm(2)}
                  />
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-[9px] uppercase tracking-[0.18em] text-ink/60">
                      {t("meter")}
                    </span>
                    <div className="min-w-[62px] rounded-md border border-ink/15 bg-cream/80 px-2 py-0.5 text-center font-display text-xs text-ink shadow-[inset_0_1px_2px_oklch(0_0_0/0.08)]">
                      {engine.meter.top}/{engine.meter.bottom}
                    </div>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-[9px] uppercase tracking-[0.18em] text-ink/60">
                      {t("metronome")}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Bell
                        className={`h-3 w-3 transition-all ${
                          engine.metronomeOn && engine.isPlaying && beat === 0
                            ? "scale-125 text-gold"
                            : "text-ink/60"
                        }`}
                        style={{
                          transitionDuration: `${60_000 / engine.bpm / 2}ms`,
                        }}
                      />
                      <Toggle on={engine.metronomeOn} onChange={engine.setMetronomeOn} />
                    </div>
                  </div>
                </div>

                {/* Score sheet — replaced by scale staff while a scale is playing */}
                <div className="relative mt-4">
                  {scaleActive && scalePlayer.activeScale ? (
                    <ScaleStaff
                      scale={scalePlayer.activeScale}
                      activeIndex={scalePlayer.activeIndex}
                      isPaused={scalePlayer.isPaused}
                      onToggle={scalePlayer.toggle}
                      onClose={scalePlayer.stop}
                    />
                  ) : (
                    <ScoreSheet
                      sections={engine.sections}
                      sectionIdx={engine.sectionIdx}
                      barInSection={engine.barInSection}
                      activeChordIndex={engine.activeChordIndexInBar}
                      isPlaying={engine.isPlaying}
                      beatFloat={engine.beatFloat}
                      beatsPerBar={engine.meter.top}
                      onSeek={handleSeek}
                    />
                  )}
                </div>

                {/* Bottom black control strip */}
                <div className="mt-5 -mx-5 -mb-6 flex flex-wrap items-center justify-between gap-3 rounded-b-[6px] bg-piano px-4 py-2 text-cream md:-mx-8 md:px-6">
                  {/* Play button — bottom-left corner */}
                  <button
                    onClick={() => {
                      if (audioLoaded && !hasMusicalAnalysis) audioToggle();
                      else engine.togglePlay();
                    }}
                    className="group grid h-9 w-9 place-items-center rounded-full border border-gold/40 text-gold transition-smooth hover:bg-gold/10 hover:shadow-gold-glow"
                    aria-label={
                      engine.isPlaying || (audioLoaded && !hasMusicalAnalysis && audio.isPlaying)
                        ? t("pause")
                        : t("play")
                    }
                  >
                    {engine.isPlaying || (audioLoaded && !hasMusicalAnalysis && audio.isPlaying) ? (
                      <Pause className="h-3.5 w-3.5" />
                    ) : (
                      <Play className="h-3.5 w-3.5 translate-x-0.5 transition-transform group-hover:scale-110" />
                    )}
                  </button>
                  <div className="flex items-center gap-2 text-[10px] tabular-nums text-cream/70">
                    <span>
                      {fmt(secondsCurrent)} / {fmt(secondsTotal)}
                    </span>
                    <div className="h-1 w-24 overflow-hidden rounded-full bg-cream/15">
                      <div
                        className="h-full bg-gradient-gold transition-all duration-300 ease-linear"
                        style={{ width: `${playbackProgress * 100}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[11px]">{t("pianoGuide")}</span>
                    <Toggle on={engine.pianoGuideOn} onChange={engine.setPianoGuideOn} />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px]">{t("midi")}</span>
                    <Toggle on={engine.midiOn} onChange={engine.setMidiOn} />
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] text-cream/70">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        engine.midiOn && midi.devices.length > 0
                          ? "bg-emerald-400 shadow-[0_0_8px_oklch(0.7_0.15_150)]"
                          : engine.midiOn && midi.supported
                            ? "bg-amber-400/80"
                            : "bg-cream/30"
                      }`}
                    />
                    {!midi.supported
                      ? "MIDI no disponible"
                      : !engine.midiOn
                        ? "MIDI off"
                        : (midi.devices[0]?.name ?? "Sin dispositivo")}
                  </div>
                </div>
              </div>
            </div>

            {/* Realistic keyboard */}
            <div className="mt-4 overflow-hidden rounded-b-[6px]">
              <Piano
                highlightMidiNotes={pianoHighlightMidi}
                externalMidiNotes={midi.activeNotes}
                guideOn={engine.pianoGuideOn}
                bpm={engine.bpm}
                chordKey={pianoChordKey}
                step={engine.step}
                beat={beat}
                beatsPerBar={engine.meter.top}
                isPlaying={engine.isPlaying}
                showHighlight={pianoShowHighlight}
              />
            </div>

            {/* Grand piano pedals — compact lyre and three brass pedals */}
            <div className="pointer-events-none relative mx-auto mt-0.5 flex w-32 flex-col items-center">
              {/* Lyre (short vertical post) */}
              <div
                className="h-2 w-1.5 rounded-b-sm"
                style={{
                  background: "linear-gradient(180deg, oklch(0.18 0.005 60), oklch(0.08 0.005 60))",
                }}
              />
              {/* Pedal bar */}
              <div
                className="flex h-1.5 w-24 items-center justify-around rounded-sm"
                style={{
                  background: "linear-gradient(180deg, oklch(0.16 0.005 60), oklch(0.06 0.005 60))",
                  boxShadow: "inset 0 1px 0 oklch(1 0 0 / 0.06), 0 3px 6px oklch(0 0 0 / 0.45)",
                }}
              />
              {/* Three pedals */}
              <div className="flex w-24 items-start justify-around">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex flex-col items-center">
                    <div
                      className="h-1 w-0.5"
                      style={{
                        background:
                          "linear-gradient(180deg, oklch(0.65 0.10 75), oklch(0.45 0.08 70))",
                      }}
                    />
                    <div
                      className="h-1.5 w-4 rounded-b-sm"
                      style={{
                        background:
                          "linear-gradient(180deg, oklch(0.78 0.12 78), oklch(0.45 0.09 65))",
                        boxShadow:
                          "0 2px 4px oklch(0 0 0 / 0.55), inset 0 1px 0 oklch(1 0 0 / 0.25)",
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Warm wooden floor reflection */}
          <div
            className="pointer-events-none mx-auto mt-3 h-10 w-3/4 rounded-[100%] blur-2xl"
            style={{
              background:
                "radial-gradient(ellipse at center, oklch(0.42 0.08 50 / 0.55), oklch(0.30 0.06 45 / 0.30) 45%, transparent 75%)",
            }}
          />
        </section>

        {/* SIDE PANEL */}
        <SidePanel
          songKey={engine.keyLabel}
          bpm={engine.bpm}
          meter={meterLabel}
          mode={mode}
          onMode={setMode}
          onAnalyze={async () => {
            const youtubeUrl = yt.status === "ready" ? yt.input.trim() : "";
            console.info("[Auron Analyze] 1. Botón Analizar presionado", {
              hasAudio: Boolean(audio.loaded),
              fileName: audio.loaded?.name,
              youtubeUrl: youtubeUrl || null,
              analysisStatus: audio.analysis.status,
              userId: user?.id ?? null,
              creditsLoaded: demo.credits !== null,
              canUse: demo.canUse,
            });
            if (audio.analysis.status === "pending") {
              console.info("[Auron Analyze] 1. Abortado: ya hay un análisis en curso");
              toast.message("Análisis ya en curso");
              return;
            }
            if (!audio.loaded && !youtubeUrl) {
              console.info("[Auron Analyze] 1. Abortado: no hay MP3 ni YouTube listo");
              toast.error("Sube un MP3 o pega un link de YouTube", {
                description: "Necesitamos una fuente de audio antes de analizar.",
              });
              return;
            }
            if (!user) {
              console.info("[Auron Analyze] 1. Abortado: usuario no autenticado");
              toast.message("Inicia sesión para analizar", {
                description: "Te llevamos al login…",
              });
              navigate({ to: "/login" });
              return;
            }
            if (demo.credits === null) {
              console.info("[Auron Analyze] 1. Abortado: créditos aún cargando");
              toast.message("Cargando tu cuenta…", {
                description: "Vuelve a pulsar Analizar en un segundo.",
              });
              return;
            }
            if (!demo.canUse) {
              console.info("[Auron Analyze] 1. Abortado: sin créditos demo");
              setPaywall(true);
              return;
            }
            console.info("[Auron Analyze] 1. Consumiendo crédito demo");
            const ok = await demo.consume();
            if (!ok) {
              console.info("[Auron Analyze] 1. Abortado: no se pudo consumir crédito demo");
              toast.error("No se pudo iniciar el análisis", {
                description: "No pudimos validar tu demo disponible.",
              });
              setPaywall(true);
              return;
            }
            setAnalyzing(true);
            const toastId = toast.loading("Analizando con Railway…", {
              description: "Llamando a /analyze/full. Revisa la consola para el detalle paso a paso.",
            });
            try {
              await Promise.all([
                audio.analyze(
                  audio.loaded
                    ? undefined
                    : { youtubeUrl, label: yt.meta?.title ?? "YouTube" },
                ),
                new Promise((resolve) => window.setTimeout(resolve, 900)),
              ]);
              console.info("[Auron Analyze] 8. Análisis completado y aplicado al score");
              toast.success("Análisis aplicado", {
                id: toastId,
                description: "BPM, tonalidad y acordes se actualizaron en la partitura.",
              });
            } catch (err) {
              const message =
                err instanceof Error
                  ? err.message
                  : "No se pudo completar el análisis.";
              console.error("[Auron Analyze] 8. Error final mostrado al usuario", message);
              toast.error("Error al analizar la canción", {
                id: toastId,
                description: message,
                duration: 8000,
              });
            } finally {
              setAnalyzing(false);
            }
          }}
          onExportPdf={() => window.print()}
          onPlayScale={(scale) => {
            if (scalePlayer.activeScale?.id === scale.id) {
              scalePlayer.toggle();
              return;
            }
            if (!isPremium && usedScales.has(scale.id)) {
              setScaleLockMsg(
                "🔒 Las escalas interactivas ilimitadas están disponibles en Premium.",
              );
              return;
            }
            scalePlayer.playScale(scale);
          }}
          activeScaleId={scalePlayer.activeScale?.id ?? null}
          isScalePaused={scalePlayer.isPaused}
          lockedScaleIds={isPremium ? [] : Array.from(usedScales)}
          onAudioFile={(f) => {
            engine.resetDetected();
            audio.load(f);
          }}
          audioName={audio.loaded?.name ?? null}
          audioIsPlaying={audio.isPlaying}
          audioCurrentTime={audio.currentTime}
          audioDuration={audio.duration}
          onAudioToggle={() => {
            // Before analysis this is audio preview only. After analysis it becomes
            // the unified musical transport: audio + chart + click + cursor.
            if (!hasMusicalAnalysis) audioToggle();
            else engine.togglePlay();
          }}
          onAudioStop={() => {
            if (engine.isPlaying) engine.togglePlay();
            audio.stop();
          }}
          onAudioSeek={audio.seek}
          onAudioClear={() => {
            engine.resetDetected();
            audio.clear();
          }}
          analysis={audio.analysis}
          ytInput={yt.input}
          ytStatus={yt.status}
          ytMeta={yt.meta}
          onYtChange={yt.setInput}
          onYtClear={yt.clear}
        />
        {scaleLockMsg && (
          <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4">
            <div className="pointer-events-auto max-w-md rounded-full border border-gold/40 bg-piano/95 px-5 py-3 text-center text-sm text-cream shadow-gold-glow backdrop-blur">
              {scaleLockMsg}
            </div>
          </div>
        )}
      </div>

      <footer className="mx-auto mt-10 max-w-[1480px] text-center text-[11px] uppercase tracking-[0.3em] text-cream/40">
        {t("footer")}
      </footer>

      <AnalysisOverlay open={analyzing} />

      {paywall && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur"
          onClick={() => setPaywall(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-gold/30 bg-[oklch(0.08_0.005_60)] p-6 text-center text-cream shadow-2xl"
          >
            <Sparkles className="mx-auto mb-2 h-6 w-6 text-gold" />
            <h3 className="font-display text-xl">Demo gratuita usada</h3>
            <p className="mt-2 text-sm text-cream/65">
              Has usado tu análisis gratuito. Pronto podrás desbloquear acceso ilimitado con Auron
              Premium.
            </p>
            <button
              onClick={() => setPaywall(false)}
              className="mt-5 w-full rounded-lg border border-cream/15 bg-cream/5 px-4 py-2 text-sm text-cream hover:bg-cream/10"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
