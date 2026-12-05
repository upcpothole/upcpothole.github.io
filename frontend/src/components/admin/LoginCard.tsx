import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ApiError, login } from "../../lib/api";
import { saveSession, type AdminSession } from "../../lib/auth";
import { BrandIcon } from "../Topbar";

export function LoginCard({ onLogin }: { onLogin: (session: AdminSession) => void }) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const token = await login(username.trim(), password);
      onLogin(saveSession(token.access_token, token.expires_in, username.trim()));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("Usuario o contraseña incorrectos.");
      } else {
        setError(err instanceof Error ? err.message : "No se pudo iniciar sesión");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-4 py-10">
      <div className="card p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <BrandIcon />
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-700">
              Administración
            </p>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Acceso al panel
            </h1>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-600">
          El panel permite revisar detecciones, moderar sugerencias e importar metadatos desde
          una base SQLite. No se suben fotos.
        </p>

        <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
          <label className="block">
            <span className="label">Usuario</span>
            <input
              className="input"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
            />
          </label>

          <label className="block">
            <span className="label">Contraseña</span>
            <div className="relative">
              <input
                className="input pr-20"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              <button
                type="button"
                className="absolute inset-y-0 right-2 my-auto h-7 rounded-lg px-2 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
                onClick={() => setShowPassword((current) => !current)}
              >
                {showPassword ? "Ocultar" : "Mostrar"}
              </button>
            </div>
          </label>

          {error ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {error}
            </div>
          ) : null}

          <button type="submit" className="btn-primary w-full" disabled={loading}>
            {loading ? "Entrando…" : "Entrar"}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-slate-500">
          <Link
            to="/"
            className="font-semibold text-brand-700 underline decoration-brand-200 underline-offset-2 hover:text-brand-800"
          >
            Volver al mapa público
          </Link>
        </p>
      </div>
    </div>
  );
}
