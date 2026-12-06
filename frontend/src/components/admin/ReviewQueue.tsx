import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, deleteEvent, fetchEvents, reviewEvent } from "../../lib/api";
import {
  confidencePct,
  formatLima,
  googleMapsUrl,
  originLabel,
  sizeLabel,
  statusColor,
  utcTitle,
} from "../../lib/format";
import type { PotholeEvent, ReviewStatus } from "../../types";
import { StatusBadge } from "../StatusBadge";

const NEARBY_THRESHOLD_M = 5;
const CLOCK_SKEW_THRESHOLD_MIN = 5;

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function clockSkewMinutes(createdIso: string, receivedIso: string): number | null {
  const c = Date.parse(createdIso);
  const r = Date.parse(receivedIso);
  if (Number.isNaN(c) || Number.isNaN(r)) return null;
  return Math.round((r - c) / 60000);
}

const STATUS_TABS: { value: ReviewStatus | "all"; label: string }[] = [
  { value: "unreviewed", label: "Sin revisar" },
  { value: "confirmed", label: "Confirmados" },
  { value: "repaired", label: "Reparados" },
  { value: "false_positive", label: "Falsos positivos" },
  { value: "all", label: "Todos" },
];

interface ReviewQueueProps {
  token: string;
  onUnauthorized: () => void;
  initialQuery?: string;
  onDataChanged?: () => void;
}

export function ReviewQueue({
  token,
  onUnauthorized,
  initialQuery = "",
  onDataChanged,
}: ReviewQueueProps) {
  const [events, setEvents] = useState<PotholeEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingUuid, setSavingUuid] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<ReviewStatus | "all">("unreviewed");
  const [onlySpeedAnomalies, setOnlySpeedAnomalies] = useState(false);
  const [query, setQuery] = useState(initialQuery);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const handleError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "No se pudo completar la operación");
    },
    [onUnauthorized],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchEvents({ limit: 2000, onlyWithGps: false }, token);
      setEvents(data);
      const draftNotes: Record<string, string> = {};
      data.forEach((event) => {
        draftNotes[event.event_uuid] = event.review_notes ?? "";
      });
      setNotes(draftNotes);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  }, [token, handleError]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const base: Record<string, number> = {
      all: events.length,
      unreviewed: 0,
      confirmed: 0,
      repaired: 0,
      false_positive: 0,
    };
    events.forEach((event) => {
      base[event.review_status] = (base[event.review_status] ?? 0) + 1;
    });
    return base;
  }, [events]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return events.filter((event) => {
      if (statusFilter !== "all" && event.review_status !== statusFilter) return false;
      if (onlySpeedAnomalies && !event.speed_anomaly) return false;
      if (!needle) return true;
      return [event.event_uuid, event.source_name, event.device_id, event.session_id]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [events, statusFilter, onlySpeedAnomalies, query]);

  const nearbyMap = useMemo(() => {
    const active = events.filter(
      (e) =>
        e.latitude !== null &&
        e.longitude !== null &&
        (e.review_status === "unreviewed" || e.review_status === "confirmed"),
    );
    const map = new Map<string, { uuid: string; meters: number; otherSession: boolean }>();
    for (const current of active) {
      let best: { uuid: string; meters: number; otherSession: boolean } | null = null;
      for (const other of active) {
        if (other.event_uuid === current.event_uuid) continue;
        const meters = haversineMeters(
          current.latitude!,
          current.longitude!,
          other.latitude!,
          other.longitude!,
        );
        if (meters >= NEARBY_THRESHOLD_M) continue;
        const otherSession =
          Boolean(current.session_id && other.session_id) &&
          current.session_id !== other.session_id;
        if (
          !best ||
          (otherSession && !best.otherSession) ||
          (otherSession === best.otherSession && meters < best.meters)
        ) {
          best = { uuid: other.event_uuid, meters, otherSession };
        }
      }
      if (best) map.set(current.event_uuid, best);
    }
    return map;
  }, [events]);

  async function apply(
    event: PotholeEvent,
    nextStatus: ReviewStatus,
    nextMissed?: boolean,
  ): Promise<void> {
    setSavingUuid(event.event_uuid);
    setError(null);
    try {
      const updated = await reviewEvent(
        event.event_uuid,
        {
          review_status: nextStatus,
          has_missed_pothole: nextMissed ?? event.has_missed_pothole,
          review_notes: (notes[event.event_uuid] ?? "").trim(),
        },
        token,
      );
      setEvents((current) =>
        current.map((item) => (item.event_uuid === updated.event_uuid ? updated : item)),
      );
      setNotes((current) => ({
        ...current,
        [updated.event_uuid]: updated.review_notes ?? "",
      }));
      onDataChanged?.();
    } catch (err) {
      handleError(err);
    } finally {
      setSavingUuid(null);
    }
  }

  async function remove(event: PotholeEvent): Promise<void> {
    if (
      !window.confirm(
        `¿Eliminar definitivamente el evento ${event.event_uuid}? Esta acción queda auditada y no se puede deshacer.`,
      )
    ) {
      return;
    }
    setSavingUuid(event.event_uuid);
    setError(null);
    try {
      await deleteEvent(event.event_uuid, token);
      setEvents((current) => current.filter((item) => item.event_uuid !== event.event_uuid));
      onDataChanged?.();
    } catch (err) {
      handleError(err);
    } finally {
      setSavingUuid(null);
    }
  }

  return (
    <div className="space-y-4">
      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Cola de revisión</h2>
            <p className="text-xs text-slate-500">
              Cambia el estado oficial y deja notas. Los falsos positivos solo se ven aquí.
            </p>
          </div>
          <button type="button" className="btn-secondary" onClick={() => void load()}>
            Recargar
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setStatusFilter(tab.value)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition ${
                statusFilter === tab.value
                  ? "bg-brand-600 text-white ring-brand-600"
                  : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"
              }`}
            >
              {tab.label} ({counts[tab.value] ?? 0})
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="block max-w-sm flex-1">
            <span className="label">Buscar por ID, fuente, device o sesión</span>
            <input
              className="input"
              type="search"
              placeholder="demo-0001"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              checked={onlySpeedAnomalies}
              onChange={(event) => setOnlySpeedAnomalies(event.target.checked)}
            />
            Solo anomalías GPS ({events.filter((e) => e.speed_anomaly).length})
          </label>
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
        <p className="px-1 text-sm text-slate-500">Cargando eventos…</p>
      ) : filtered.length === 0 ? (
        <div className="card px-4 py-10 text-center">
          <p className="text-sm font-semibold text-slate-800">No hay eventos en esta vista</p>
          <p className="mt-1 text-xs text-slate-500">Prueba otro estado o limpia la búsqueda.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="px-1 text-xs font-medium text-slate-500">
            {filtered.length} evento{filtered.length === 1 ? "" : "s"} en esta vista
          </p>

          {filtered.map((event) => {
            const saving = savingUuid === event.event_uuid;
            const nearby = nearbyMap.get(event.event_uuid);
            const skewMin = clockSkewMinutes(event.created_at_utc, event.received_at_utc);
            const hasClockSkew =
              skewMin !== null && Math.abs(skewMin) > CLOCK_SKEW_THRESHOLD_MIN;

            return (
              <article key={event.event_uuid} className="card p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {event.event_uuid}
                    </p>
                    <p className="text-xs text-slate-500">
                      {originLabel(event.origin)} · {event.device_id ?? "sin device_id"} ·{" "}
                      <span title={utcTitle(event.created_at_utc)}>
                        detectado {formatLima(event.created_at_utc)}
                      </span>{" "}
                      ·{" "}
                      <span title={utcTitle(event.received_at_utc)}>
                        recibido {formatLima(event.received_at_utc)}
                      </span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={event.review_status} />
                    {event.has_missed_pothole ? (
                      <span className="rounded-full bg-indigo-50 px-2 py-1 text-[10px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200">
                        Falso negativo
                      </span>
                    ) : null}
                    {hasClockSkew ? (
                      <span
                        className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600 ring-1 ring-inset ring-slate-200"
                        title="Diferencia entre hora de detección en la RPi y recepción en el servidor (sync offline o deriva de reloj)"
                      >
                        Sync/reloj {skewMin > 0 ? `+${skewMin}` : skewMin} min
                      </span>
                    ) : null}
                    {nearby ? (
                      <span
                        className="rounded-full bg-sky-50 px-2 py-1 text-[10px] font-semibold text-sky-700 ring-1 ring-inset ring-sky-200"
                        title="Aviso informativo (no se descarta ni oculta ningún evento)"
                      >
                        Cercano a {nearby.uuid} ({nearby.meters.toFixed(1)} m
                        {nearby.otherSession ? " · otra sesión" : ""})
                      </span>
                    ) : null}
                  </div>
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs sm:grid-cols-4">
                  <div>
                    <dt className="text-slate-500">Confianza</dt>
                    <dd className="font-semibold text-slate-900">
                      {confidencePct(event.confidence)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Tamaño aparente</dt>
                    <dd className="font-semibold text-slate-900">
                      {sizeLabel(event.size_class)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Velocidad</dt>
                    <dd className="font-semibold text-slate-900">
                      {(() => {
                        const displaySpeed = event.speed_clean_kmh ?? event.speed_kmh;
                        return displaySpeed !== null ? `${displaySpeed.toFixed(1)} km/h` : "—";
                      })()}
                      {event.speed_anomaly ? (
                        <span
                          className="ml-1.5 inline-flex rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-200"
                          title={`Valor crudo GPS: ${event.speed_kmh !== null ? `${event.speed_kmh.toFixed(1)} km/h` : "—"} (${event.speed_anomaly_reason ?? "salto de señal"})`}
                        >
                          ⚠️ Pico GPS
                        </span>
                      ) : null}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Sugerencias</dt>
                    <dd className="font-semibold text-slate-900">
                      {event.suggestions_pending} pendientes · {event.suggestions_accepted} aceptadas
                    </dd>
                  </div>
                </dl>

                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                  {event.latitude !== null && event.longitude !== null ? (
                    <>
                      <span className="font-mono text-[11px]">
                        {event.latitude.toFixed(5)}, {event.longitude.toFixed(5)}
                      </span>
                      <a
                        className="font-semibold text-brand-700 underline decoration-brand-200 underline-offset-2 hover:text-brand-800"
                        href={googleMapsUrl(event.latitude, event.longitude)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Google Maps
                      </a>
                    </>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      Sin GPS
                    </span>
                  )}
                  {event.bbox_anomaly ? (
                    <span
                      className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700"
                      title={event.bbox_anomaly_flags}
                    >
                      bbox anómalo
                    </span>
                  ) : null}
                  <span className="text-[11px] text-slate-400">
                    tamaño relativo: {event.bbox_area_ratio ?? "—"}
                  </span>
                </div>

                <label className="mt-3 block">
                  <span className="label">Notas de revisión</span>
                  <textarea
                    className="input min-h-[52px] resize-y text-xs"
                    maxLength={2000}
                    placeholder="Opcional: contexto de la revisión"
                    value={notes[event.event_uuid] ?? ""}
                    onChange={(input) =>
                      setNotes((current) => ({
                        ...current,
                        [event.event_uuid]: input.target.value,
                      }))
                    }
                    disabled={saving}
                  />
                </label>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => void apply(event, "confirmed")}
                    disabled={saving}
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700 shadow-sm transition hover:bg-emerald-100 disabled:opacity-50"
                    onClick={() => void apply(event, "repaired")}
                    disabled={saving}
                  >
                    Reparado
                  </button>
                  <button
                    type="button"
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
                    onClick={() => void apply(event, "false_positive")}
                    disabled={saving}
                  >
                    Falso positivo
                  </button>
                  <button
                    type="button"
                    className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-700 shadow-sm transition hover:bg-amber-100 disabled:opacity-50"
                    onClick={() => void apply(event, "unreviewed")}
                    disabled={saving}
                  >
                    Sin revisar
                  </button>
                  <button
                    type="button"
                    className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-700 shadow-sm transition hover:bg-indigo-100 disabled:opacity-50"
                    onClick={() =>
                      void apply(event, event.review_status as ReviewStatus, !event.has_missed_pothole)
                    }
                    disabled={saving}
                    title="Marca que la detección no vio un bache que sí existía"
                  >
                    {event.has_missed_pothole ? "Quitar falso negativo" : "Marcar falso negativo"}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() =>
                      void apply(event, event.review_status as ReviewStatus)
                    }
                    disabled={saving}
                  >
                    Guardar nota
                  </button>
                  <button
                    type="button"
                    className="btn-danger"
                    onClick={() => void remove(event)}
                    disabled={saving}
                    title="Elimina definitivamente este evento (ej. pruebas de conectividad)"
                  >
                    Eliminar
                  </button>
                  {saving ? <span className="text-xs text-slate-500">Guardando…</span> : null}
                </div>

                {event.reviewed_by || event.reviewed_at_utc ? (
                  <p className="mt-2 text-[11px] text-slate-400">
                    Revisado por {event.reviewed_by ?? "—"} ·{" "}
                    {event.reviewed_at_utc ? formatLima(event.reviewed_at_utc) : "—"}
                  </p>
                ) : null}

                <div
                  className="mt-2 h-0.5 w-10 rounded-full"
                  style={{ backgroundColor: statusColor(event.review_status) }}
                  aria-hidden="true"
                />
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
