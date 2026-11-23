import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { APP_NAME, COMPANY_NAME } from "@/lib/brand";
import { useEffect, useState } from "react";
import { login, validateSession, AuthError } from "@/lib/auth";
import {
  clearLoginCredentials,
  readRememberLoginPreference,
  readSavedLoginEmail,
  saveLoginEmail,
} from "@/lib/login-credentials";
import { ApiError } from "@/lib/api/errors";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ArrowRight,
  Shield,
  Zap,
  LayoutGrid,
  Eye,
  EyeOff,
  Mail,
  Lock,
} from "lucide-react";
import {
  BRAND_GRADIENT,
  LOGIN_FORM_BG,
} from "@/lib/theme";

const FEATURES = [
  {
    icon: LayoutGrid,
    title: "Gestión centralizada",
    description: "Administra empresas, empleados y solicitudes desde un solo panel.",
  },
  {
    icon: Shield,
    title: "Seguridad reforzada",
    description: "Acceso restringido con trazabilidad de cada operación.",
  },
  {
    icon: Zap,
    title: "Operaciones en tiempo real",
    description: "Monitorea pagos y adelantos al instante.",
  },
] as const;

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: `Ingresar — Super Admin ${APP_NAME}` }] }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState(() => readSavedLoginEmail() ?? "");
  const [pass, setPass] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [remember, setRemember] = useState(() => readRememberLoginPreference());
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  const handleRememberChange = (checked: boolean) => {
    setRemember(checked);
    if (!checked) {
      clearLoginCredentials();
      setEmail("");
      setPass("");
    }
  };

  useEffect(() => {
    let cancelled = false;

    validateSession().then((user) => {
      if (cancelled) return;
      if (user) navigate({ to: "/admin" });
      else setCheckingSession(false);
    });

    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await login(email, pass, remember);
      if (remember) {
        saveLoginEmail(email);
      } else {
        clearLoginCredentials();
      }
      navigate({ to: "/admin" });
    } catch (err) {
      if (err instanceof AuthError || err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Ocurrió un error inesperado. Intenta de nuevo.");
      }
    } finally {
      setLoading(false);
    }
  };

  if (checkingSession) {
    return (
      <div
        className="login-page min-h-screen grid place-items-center font-sans"
        style={{ backgroundColor: LOGIN_FORM_BG }}
      >
        <p className="login-card-subtitle text-muted-foreground">Verificando sesión…</p>
      </div>
    );
  }

  return (
    <div className="login-page grid min-h-screen font-sans lg:h-[100dvh] lg:grid-cols-2 lg:overflow-hidden">
      {/* Panel izquierdo — marca ZÜPA. Alto exacto de la ventana, nunca hace scroll:
          en ventanas bajas se esconden primero las funciones y luego la descripción. */}
      <div className="login-left-panel relative hidden h-[100dvh] flex-col overflow-hidden bg-brand-navy text-white lg:flex">
        <div className="relative z-10 flex h-full min-h-0 flex-col px-10 py-[clamp(1.5rem,5vh,3rem)] xl:px-14">
          <header className="flex shrink-0 items-center gap-3 animate-fade-in">
            <img src="/zupa-logo.png" alt={APP_NAME} className="-ml-4 h-[clamp(5rem,13vh,7.5rem)] w-auto" />
            <span className="rounded-full bg-brand-lime/[0.12] px-2.5 py-1 text-xs font-semibold text-brand-lime">
              Super admin
            </span>
          </header>

          <main className="flex min-h-0 flex-1 flex-col justify-center py-[clamp(1rem,4vh,2.5rem)]">
            <div className="max-w-[34rem] space-y-[clamp(1.25rem,4vh,2.75rem)]">
              <div className="space-y-4">
                <h1 className="animate-stagger-up stagger-1 font-display text-[clamp(2.5rem,min(7.5vh,5vw),5.25rem)] font-extrabold leading-[1.02] tracking-[-0.04em]">
                  Control total de la plataforma.
                </h1>
                <p className="auth-short-hide-desc animate-stagger-up stagger-2 max-w-[28rem] text-base leading-relaxed text-brand-lavender xl:text-lg">
                  Gestiona empresas, valida solicitudes y supervisa operaciones de adelantos de nómina.
                </p>
              </div>

              <ul className="auth-short-hide-list space-y-4">
                {FEATURES.map(({ icon: Icon, title, description }, i) => (
                  <li
                    key={title}
                    className={`animate-stagger-up stagger-${i + 3} flex items-start gap-4`}
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.08] text-brand-lime">
                      <Icon className="h-5 w-5" strokeWidth={2} />
                    </div>
                    <div>
                      <p className="font-display text-base font-semibold text-white">{title}</p>
                      <p className="text-sm text-brand-lavender">{description}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </main>

          <footer className="shrink-0">
            <p className="text-xs text-brand-lavender/70 xl:text-sm">
              © {new Date().getFullYear()} {APP_NAME} · {COMPANY_NAME}
            </p>
          </footer>
        </div>
      </div>

      {/* Panel derecho — formulario */}
      <div
        className="login-right-panel relative flex items-center justify-center overflow-y-auto px-4 py-6 sm:px-10 sm:py-10 lg:py-[clamp(1rem,4vh,2.5rem)]"
        style={{ backgroundColor: LOGIN_FORM_BG }}
      >
        <div className="relative w-full max-w-[440px]">
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <div className="size-11 rounded-xl flex items-center justify-center bg-brand-navy shadow-sm overflow-hidden">
              <img src="/favicon.png" alt={APP_NAME} className="size-full object-contain" />
            </div>
            <span className="login-brand-name font-display text-foreground">{APP_NAME}</span>
          </div>

          <div className="login-card rounded-2xl border border-border/70 bg-card p-7 sm:p-9 [@media(max-height:760px)]:p-6 [@media(max-height:760px)]:sm:p-7">
            <form onSubmit={onSubmit} className="space-y-6 text-left [@media(max-height:760px)]:space-y-4">
              <div className="login-stagger-1">
                <h2 className="login-card-title text-foreground">Bienvenido de nuevo</h2>
                <p className="login-card-subtitle text-muted-foreground mt-2">
                  Ingresa con tu cuenta de super administrador
                </p>
              </div>

              <div className="space-y-5">
                <div className="login-stagger-2 space-y-2">
                  <Label htmlFor="email" className="login-field-label text-foreground/80">
                    Correo electrónico
                  </Label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 size-5 text-muted-foreground" />
                    <Input
                      id="email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@cerebiia.com"
                      className="login-field-input login-input-surface pl-11 h-12 rounded-xl border-border/80 text-base"
                      required
                    />
                  </div>
                </div>

                <div className="login-stagger-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="pass" className="login-field-label text-foreground/80">
                      Contraseña
                    </Label>
                    <button
                      type="button"
                      className="login-link text-primary hover:text-brand-indigo transition-colors"
                    >
                      ¿Olvidaste tu contraseña?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 size-5 text-muted-foreground" />
                    <Input
                      id="pass"
                      type={showPass ? "text" : "password"}
                      value={pass}
                      onChange={(e) => setPass(e.target.value)}
                      placeholder="Tu contraseña"
                      className="login-field-input login-input-surface pl-11 pr-11 h-12 rounded-xl border-border/80 text-base"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                      aria-label={showPass ? "Ocultar contraseña" : "Mostrar contraseña"}
                    >
                      {showPass ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="login-stagger-4 flex items-center gap-2.5">
                <Checkbox
                  id="remember"
                  checked={remember}
                  onCheckedChange={(v) => handleRememberChange(v === true)}
                />
                <Label htmlFor="remember" className="login-checkbox-label text-muted-foreground cursor-pointer">
                  Recordarme en este dispositivo
                </Label>
              </div>

              {error && <p className="login-error text-destructive">{error}</p>}

              <button
                type="submit"
                disabled={loading}
                className="login-stagger-5 login-submit-btn w-full h-12 rounded-xl flex items-center justify-center group disabled:opacity-70 disabled:cursor-not-allowed"
                style={{ background: BRAND_GRADIENT }}
              >
                <span className="login-submit-btn-label login-submit-text flex items-center justify-center gap-2">
                  {loading ? "Ingresando…" : "Ingresar"}
                  {!loading && (
                    <ArrowRight className="size-5 group-hover:translate-x-0.5 transition-transform" />
                  )}
                </span>
              </button>

              <div className="login-stagger-6 login-footer-note flex items-center justify-center gap-2 text-primary pt-1">
                <Shield className="size-4" strokeWidth={2} />
                Acceso exclusivo para super administradores
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
