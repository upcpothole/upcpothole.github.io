import type { PotholeEvent } from "../types";
import {
  confidencePct,
  formatLima,
  googleMapsUrl,
  sizeLabel,
  utcTitle,
} from "../lib/format";
import { StatusBadge } from "./StatusBadge";

function LocateButton({
  event,
  onLocate,
}: {
  event: PotholeEvent;
  onLocate?: (event: PotholeEvent) => void;
}) {
  if (!onLocate || event.latitude === null || event.longitude === null) return null;
  return (
    <button
      type="button"
      className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 transition hover:bg-brand-50"
      onClick={() => onLocate(event)}
    >
      Ver en mapa
    </button>
  );
}

export function EventTable({
  events,
  onLocate,
}: {
  events: PotholeEvent[];
  onLocate?: (event: PotholeEvent) => void;
}) {
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-200/80 p-4 sm:p-5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Registros recientes</h2>
          <p className="text-xs text-slate-500">
            Fechas en America/Lima; UTC en el tooltip. Tamaño aparente, no centímetros.
          </p>
        </div>
        <p className="text-xs font-medium text-slate-500">{events.length} registros</p>
      </div>

      {events.length === 0 ? (
        <div className="px-4 py-10 text-center">
          <p className="text-sm font-semibold text-slate-800">Sin registros para mostrar</p>
          <p className="mt-1 text-xs text-slate-500">
            Prueba a ampliar el periodo o limpiar los filtros.
          </p>
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50/80 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold sm:px-5">ID</th>
                  <th className="px-3 py-3 font-semibold">Estado</th>
                  <th className="px-3 py-3 font-semibold">Confianza</th>
                  <th className="px-3 py-3 font-semibold">Tamaño</th>
                  <th className="px-3 py-3 font-semibold">Fecha (Lima)</th>
                  <th className="px-3 py-3 font-semibold">Velocidad</th>
                  <th className="px-3 py-3 font-semibold">Enlaces</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.map((event) => (
                  <tr key={event.event_uuid} className="transition hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900 sm:px-5">
                      <div className="flex items-center gap-1.5">
                        <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                          #{event.id}
                        </span>
                        <span className="font-mono text-xs" title={event.event_uuid}>
                          {event.event_uuid}
                        </span>
                      </div>
                      {event.bbox_anomaly ? (
                        <span
                          className="mt-1 inline-flex rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700"
                          title={event.bbox_anomaly_flags}
                        >
                          bbox anómalo
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge status={event.review_status} />
                    </td>
                    <td className="px-3 py-3 text-slate-700">{confidencePct(event.confidence)}</td>
                    <td className="px-3 py-3 text-slate-700">{sizeLabel(event.size_class)}</td>
                    <td
                      className="px-3 py-3 text-slate-600"
                      title={utcTitle(event.created_at_utc)}
                    >
                      {formatLima(event.created_at_utc)}
                    </td>
                    <td className="px-3 py-3 text-slate-600">
                      {(() => {
                        const displaySpeed = event.speed_clean_kmh ?? event.speed_kmh;
                        return displaySpeed !== null ? `${displaySpeed.toFixed(1)} km/h` : "—";
                      })()}
                      {event.speed_anomaly ? (
                        <span
                          className="ml-1.5 inline-flex rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700"
                          title={`Valor crudo GPS: ${event.speed_kmh !== null ? `${event.speed_kmh.toFixed(1)} km/h` : "—"} (corregido por salto de señal)`}
                        >
                          ⚠️ Pico GPS
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1">
                        <LocateButton event={event} onLocate={onLocate} />
                        {event.latitude !== null && event.longitude !== null ? (
                          <a
                            className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-100"
                            href={googleMapsUrl(event.latitude, event.longitude)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Maps
                          </a>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-slate-100 md:hidden">
            {events.map((event) => (
              <li key={event.event_uuid} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                        #{event.id}
                      </span>
                      <p className="truncate font-mono text-xs font-semibold text-slate-900" title={event.event_uuid}>
                        {event.event_uuid}
                      </p>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500" title={utcTitle(event.created_at_utc)}>
                      {formatLima(event.created_at_utc)}
                    </p>
                  </div>
                  <StatusBadge status={event.review_status} />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                  <span>Confianza: {confidencePct(event.confidence)}</span>
                  <span>Tamaño: {sizeLabel(event.size_class)}</span>
                  <span>
                    Velocidad:{" "}
                    {(() => {
                      const displaySpeed = event.speed_clean_kmh ?? event.speed_kmh;
                      return displaySpeed !== null ? `${displaySpeed.toFixed(1)} km/h` : "—";
                    })()}
                    {event.speed_anomaly ? (
                      <span
                        className="ml-1 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700"
                        title={`Valor crudo GPS: ${event.speed_kmh !== null ? `${event.speed_kmh.toFixed(1)} km/h` : "—"} (corregido por salto de señal)`}
                      >
                        ⚠️ Pico GPS
                      </span>
                    ) : null}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  <LocateButton event={event} onLocate={onLocate} />
                  {event.latitude !== null && event.longitude !== null ? (
                    <a
                      className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-100"
                      href={googleMapsUrl(event.latitude, event.longitude)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Google Maps
                    </a>
                  ) : null}
                  {event.bbox_anomaly ? (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                      bbox anómalo
                    </span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
