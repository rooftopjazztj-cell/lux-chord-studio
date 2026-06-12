import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Mail, Loader2, Music4 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { useAuth } from "@/hooks/useAuth";

export const Route = createFileRoute("/login")({
  component: LoginPage,
});

type Mode = "choose" | "email";

function LoginPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [mode, setMode] = useState<Mode>("choose");
  const [isSignup, setIsSignup] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) navigate({ to: "/" });
  }, [user, loading, navigate]);

  const handleGoogle = async () => {
    setError(null);
    setBusy(true);
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin,
    });
    if (result.error) {
      setError(result.error.message ?? "No pudimos iniciar con Google.");
      setBusy(false);
      return;
    }
    if (result.redirected) return;
    navigate({ to: "/" });
  };

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (isSignup) {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        setNotice("Revisa tu correo para confirmar tu cuenta.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        navigate({ to: "/" });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo salió mal.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main
      className="relative flex min-h-screen w-full items-center justify-center px-4 py-10"
      style={{
        background:
          "radial-gradient(1200px 600px at 50% -10%, oklch(0.22 0.04 70 / 0.35), transparent 60%), linear-gradient(180deg, oklch(0.10 0.005 60), oklch(0.04 0.005 60))",
      }}
    >
      {/* Decorative grain */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage:
            "radial-gradient(oklch(1 0 0 / 0.6) 1px, transparent 1px)",
          backgroundSize: "3px 3px",
        }}
      />

      <div className="relative w-full max-w-sm">
        {/* Logo */}
        <Link to="/" className="mb-8 flex items-center justify-center gap-2 text-cream">
          <div
            className="grid h-9 w-9 place-items-center rounded-xl border border-gold/30"
            style={{
              background:
                "linear-gradient(135deg, oklch(0.18 0.02 70), oklch(0.08 0.005 60))",
              boxShadow:
                "inset 0 1px 0 oklch(1 0 0 / 0.08), 0 8px 24px oklch(0 0 0 / 0.5)",
            }}
          >
            <Music4 className="h-4 w-4 text-gold" />
          </div>
          <span className="font-display text-xl italic tracking-wide">Auron</span>
        </Link>

        <div
          className="relative overflow-hidden rounded-2xl border border-cream/10 px-6 py-7 backdrop-blur-xl"
          style={{
            background:
              "linear-gradient(180deg, oklch(0.12 0.008 60 / 0.85), oklch(0.06 0.005 60 / 0.9))",
            boxShadow:
              "0 30px 80px -30px oklch(0 0 0 / 0.9), inset 0 1px 0 oklch(1 0 0 / 0.05)",
          }}
        >
          <div className="mb-5 text-center">
            <h1 className="font-display text-2xl text-cream">
              {mode === "email"
                ? isSignup
                  ? "Crea tu cuenta"
                  : "Inicia sesión"
                : "Entra a Auron"}
            </h1>
            <p className="mt-1 text-xs text-cream/55">
              {mode === "email"
                ? "Con tu correo electrónico"
                : "Acceso rápido y seguro a tu estudio musical"}
            </p>
          </div>

          {error && (
            <div className="mb-3 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}
          {notice && (
            <div className="mb-3 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              {notice}
            </div>
          )}

          {mode === "choose" ? (
            <div className="space-y-2.5">
              <button
                disabled={busy}
                onClick={handleGoogle}
                className="flex w-full items-center justify-center gap-3 rounded-lg border border-cream/15 bg-cream px-4 py-2.5 text-sm font-medium text-ink transition hover:bg-cream/90 disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <GoogleGlyph />
                )}
                Continuar con Google
              </button>

              <button
                onClick={() => setMode("email")}
                className="flex w-full items-center justify-center gap-3 rounded-lg border border-cream/15 bg-transparent px-4 py-2.5 text-sm text-cream transition hover:bg-cream/5"
              >
                <Mail className="h-4 w-4" />
                Iniciar con correo electrónico
              </button>

              <div className="grid grid-cols-2 gap-2 pt-2">
                <DisabledBtn label="Teléfono · próximamente" />
                <DisabledBtn label="Apple · próximamente" />
              </div>
            </div>
          ) : (
            <form onSubmit={handleEmail} className="space-y-3">
              <label className="block">
                <span className="mb-1 block text-[11px] uppercase tracking-[0.18em] text-cream/55">
                  Email
                </span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-md border border-cream/15 bg-black/30 px-3 py-2 text-sm text-cream placeholder:text-cream/30 focus:border-gold/50 focus:outline-none"
                  placeholder="tu@correo.com"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] uppercase tracking-[0.18em] text-cream/55">
                  Contraseña
                </span>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-md border border-cream/15 bg-black/30 px-3 py-2 text-sm text-cream placeholder:text-cream/30 focus:border-gold/50 focus:outline-none"
                  placeholder="••••••••"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[oklch(0.78_0.12_78)] to-[oklch(0.55_0.10_60)] px-4 py-2.5 text-sm font-medium text-ink shadow-gold-glow transition hover:opacity-95 disabled:opacity-60"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {isSignup ? "Crear cuenta" : "Entrar"}
              </button>
              <div className="flex items-center justify-between pt-1 text-xs text-cream/55">
                <button
                  type="button"
                  onClick={() => setIsSignup((s) => !s)}
                  className="hover:text-cream"
                >
                  {isSignup ? "¿Ya tienes cuenta? Inicia sesión" : "¿Sin cuenta? Regístrate"}
                </button>
                <button
                  type="button"
                  onClick={() => setMode("choose")}
                  className="hover:text-cream"
                >
                  Atrás
                </button>
              </div>
            </form>
          )}
        </div>

        <p className="mt-4 text-center text-[11px] text-cream/40">
          Al continuar aceptas nuestros términos y política de privacidad.
        </p>
      </div>
    </main>
  );
}

function DisabledBtn({ label }: { label: string }) {
  return (
    <button
      disabled
      className="cursor-not-allowed rounded-lg border border-cream/10 bg-transparent px-3 py-2 text-[11px] text-cream/35"
    >
      {label}
    </button>
  );
}

function GoogleGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.9 32.5 29.4 35.6 24 35.6c-6.4 0-11.6-5.2-11.6-11.6S17.6 12.4 24 12.4c2.9 0 5.6 1.1 7.6 2.9l5.7-5.7C33.7 6.4 29.1 4.6 24 4.6 13.3 4.6 4.6 13.3 4.6 24S13.3 43.4 24 43.4c10.7 0 19.4-8.7 19.4-19.4 0-1.2-.1-2.3-.3-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16 19 12.4 24 12.4c2.9 0 5.6 1.1 7.6 2.9l5.7-5.7C33.7 6.4 29.1 4.6 24 4.6 16.4 4.6 9.8 8.9 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 43.4c5 0 9.6-1.7 13.2-4.7l-6.1-5.2c-2 1.5-4.5 2.4-7.1 2.4-5.4 0-9.9-3.1-11.3-7.6l-6.5 5C9.7 39 16.3 43.4 24 43.4z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.7 2-2 3.7-3.6 5l6.1 5.2c-.4.4 6.5-4.7 6.5-14.2 0-1.2-.1-2.3-.3-3.5z" />
    </svg>
  );
}
