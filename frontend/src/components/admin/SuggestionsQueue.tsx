import { useCallback, useEffect, useState } from "react";
import { ApiError, fetchSuggestions, moderateSuggestion } from "../../lib/api";
import { formatLima, suggestedStatusLabel, utcTitle } from "../../lib/format";
import type { Suggestion } from "../../types";

type SuggestionFilter = "pending" | "accepted" | "rejected" | "all";

const FILTERS: { value: SuggestionFilter; label: string }[] = [
  { value: "pending", label: "Pendientes" },
  { value: "accepted", label: "Aceptadas" },
  { value: "rejected", label: "Rechazadas" },
  { value: "all", label: "Todas" },
];

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700 ring-amber-200",
  accepted: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  rejected: "bg-slate-100 text-slate-600 ring-slate-200",
};

function statusText(status: string): string {
  const labels: Record<string, string> = {
    pending: "Pendiente",
    accepted: "Aceptada",
    rejected: "Rechazada",
  };
  return labels[status] ?? status;
}

interface SuggestionsQueueProps {
  token: string;
  onUnauthorized: () => void;
  onReviewEvent: (eventUuid: string) => void;
}

export function SuggestionsQueue({
  token,
  onUnauthorized,
  onReviewEvent,
}: SuggestionsQueueProps) {
  const [filter, setFilter] = useState<SuggestionFilter>("pending");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actingId, setActingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSuggestions(filter, token);
      setSuggestions(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "No se pudieron cargar las sugerencias");
    } finally {
      setLoading(false);
    }
  }, [filter, token, onUnauthorized]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void load();
  }, [load]);

  async function moderate(id: number, status: "accepted" | "rejected") {
    setActingId(id);
    setError(null);
    try {
      const updated = await moderateSuggestion(id, status, token);
      setSuggestions((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "No se pudo moderar la sugerencia");
    } finally {
      setActingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Sugerencias públicas</h2>
            <p className="text-xs text-slate-500">
              Aceptar una sugerencia no cambia el estado oficial; luego revísala en la cola.
            </p>
          </div>
          <button type="button" className="btn-secondary" onClick={() => void load()}>
            Recargar
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition ${
                filter === item.value
                  ? "bg-brand-600 text-white ring-brand-600"
                  : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      ) : null}

      {loading ? (
        <p className="px-1 text-sm text-slate-500">Cargando sugerencias…</p>
      ) : suggestions.length === 0 ? (
        <div className="card px-4 py-10 text-center">
          <p className="text-sm font-semibold text-slate-800">No hay sugerencias en esta vista</p>
          <p className="mt-1 text-xs text-slate-500">
            Las sugerencias enviadas desde el mapa público aparecen aquí.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {suggestions.map((suggestion) => {
            const acting = actingId === suggestion.id;
            return (
              <article key={suggestion.id} className="card p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      {suggestedStatusLabel(suggestion.suggested_status)}
                    </p>
                    <p className="truncate text-xs text-slate-500" title={suggestion.event_uuid}>
                      Evento {suggestion.event_uuid}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
                      STATUS_STYLES[suggestion.status] ??
                      "bg-slate-100 text-slate-600 ring-slate-200"
                    }`}
                  >
                    {statusText(suggestion.status)}
                  </span>
                </div>

                {suggestion.note ? (
                  <p className="mt-2 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
                    {suggestion.note}
                  </p>
                ) : (
                  <p className="mt-2 text-xs italic text-slate-400">Sin nota</p>
                )}

                <p
                  className="mt-2 text-[11px] text-slate-400"
                  title={utcTitle(suggestion.created_at_utc)}
                >
                  Enviada {formatLima(suggestion.created_at_utc)}
                  {suggestion.moderated_at_utc
                    ? ` · moderada ${formatLima(suggestion.moderated_at_utc)}`
                    : ""}
                  {suggestion.moderated_by ? ` por ${suggestion.moderated_by}` : ""}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {suggestion.status === "pending" ? (
                    <>
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => void moderate(suggestion.id, "accepted")}
                        disabled={acting}
                      >
                        Aceptar
                      </button>
                      <button
                        type="button"
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
                        onClick={() => void moderate(suggestion.id, "rejected")}
                        disabled={acting}
                      >
                        Rechazar
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => onReviewEvent(suggestion.event_uuid)}
                  >
                    Ir a revisar
                  </button>
                  {acting ? <span className="text-xs text-slate-500">Guardando…</span> : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
