import type { PotholeEvent } from "../types";
import { formatLima, utcTitle } from "../lib/format";

export function KpiCards({
  count,
  todayCount,
  latest,
  avgSpeedKmh,
  maxSpeedKmh,
}: {
  count: number;
  todayCount: number;
  latest: PotholeEvent | null;
  avgSpeedKmh?: number | null;
  maxSpeedKmh?: number | null;
}) {
  return (
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Indicadores">
      <article className="card p-4 sm:p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Detecciones en el periodo
        </p>
        <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">{count}</p>
        <p className="mt-1 text-xs text-slate-500">Según los filtros activos</p>
      </article>

      <article className="card p-4 sm:p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Detectadas hoy
        </p>
        <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">{todayCount}</p>
        <p className="mt-1 text-xs text-slate-500">Hora de Lima (America/Lima)</p>
      </article>

      <article className="card p-4 sm:p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Velocidad GPS (limpia)
        </p>
        <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
          {avgSpeedKmh !== null && avgSpeedKmh !== undefined ? `${avgSpeedKmh.toFixed(1)} km/h` : "—"}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          {maxSpeedKmh !== null && maxSpeedKmh !== undefined
            ? `Máxima filtrada: ${maxSpeedKmh.toFixed(1)} km/h`
            : "Sin lecturas de velocidad"}
        </p>
      </article>

      <article className="card p-4 sm:p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Más reciente
        </p>
        <p
          className="mt-2 text-lg font-semibold tracking-tight text-slate-900"
          title={utcTitle(latest?.created_at_utc)}
        >
          {latest ? formatLima(latest.created_at_utc) : "Sin datos"}
        </p>
        <p className="mt-1 truncate text-xs text-slate-500" title={latest?.event_uuid}>
          {latest ? `#${latest.id} · ${latest.event_uuid}` : "Aún no hay baches registrados"}
        </p>
      </article>
    </section>
  );
}
