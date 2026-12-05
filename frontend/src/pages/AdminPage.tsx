import { useState } from "react";
import { Footer } from "../components/Footer";
import { Topbar } from "../components/Topbar";
import { AdminTools } from "../components/admin/AdminTools";
import { DbImporter } from "../components/admin/DbImporter";
import { LoginCard } from "../components/admin/LoginCard";
import { ReviewQueue } from "../components/admin/ReviewQueue";
import { SuggestionsQueue } from "../components/admin/SuggestionsQueue";
import { clearSession, loadSession, type AdminSession } from "../lib/auth";

type Tab = "review" | "suggestions" | "import" | "tools";

const TABS: { value: Tab; label: string; hint: string }[] = [
  { value: "review", label: "Revisión", hint: "Cola de eventos" },
  { value: "suggestions", label: "Sugerencias", hint: "Moderación pública" },
  { value: "import", label: "Importar", hint: "Base SQLite" },
  { value: "tools", label: "Herramientas", hint: "Exportar y reportar" },
];

export default function AdminPage() {
  const [session, setSession] = useState<AdminSession | null>(() => loadSession());
  const [tab, setTab] = useState<Tab>("review");
  const [reviewQuery, setReviewQuery] = useState("");

  function handleUnauthorized() {
    clearSession();
    setSession(null);
    setTab("review");
  }

  function handleLogout() {
    clearSession();
    setSession(null);
  }

  function handleReviewEvent(eventUuid: string) {
    setReviewQuery(eventUuid);
    setTab("review");
  }

  if (!session) {
    return (
      <div className="min-h-screen">
        <Topbar admin />
        <LoginCard onLogin={setSession} />
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Topbar admin />

      <main className="mx-auto max-w-7xl px-4 pb-10 sm:px-6">
        <section className="flex flex-wrap items-end justify-between gap-3 pb-5 pt-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-700">
              Administración
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
              Panel del administrador
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Sesión de <span className="font-semibold text-slate-800">{session.username}</span>.
              Los cambios oficiales quedan auditados.
            </p>
          </div>
          <button type="button" className="btn-secondary" onClick={handleLogout}>
            Cerrar sesión
          </button>
        </section>

        <nav
          className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4"
          aria-label="Secciones del panel"
        >
          {TABS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setTab(item.value)}
              className={`rounded-2xl border px-3 py-2 text-left transition ${
                tab === item.value
                  ? "border-brand-600 bg-brand-600 text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <span className="block text-sm font-semibold">{item.label}</span>
              <span
                className={`block text-[11px] ${
                  tab === item.value ? "text-brand-50/90" : "text-slate-500"
                }`}
              >
                {item.hint}
              </span>
            </button>
          ))}
        </nav>

        {tab === "review" ? (
          <ReviewQueue
            token={session.token}
            onUnauthorized={handleUnauthorized}
            initialQuery={reviewQuery}
          />
        ) : null}

        {tab === "suggestions" ? (
          <SuggestionsQueue
            token={session.token}
            onUnauthorized={handleUnauthorized}
            onReviewEvent={handleReviewEvent}
          />
        ) : null}

        {tab === "import" ? (
          <DbImporter
            token={session.token}
            onUnauthorized={handleUnauthorized}
          />
        ) : null}

        {tab === "tools" ? (
          <AdminTools token={session.token} onUnauthorized={handleUnauthorized} />
        ) : null}
      </main>

      <Footer />
    </div>
  );
}
