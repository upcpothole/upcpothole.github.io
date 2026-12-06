import type { PotholeEvent } from "../types";
import {
  confidencePct,
  formatLima,
  googleMapsUrl,
  originLabel,
  sizeLabel,
  utcTitle,
} from "../lib/format";
import { StatusBadge } from "./StatusBadge";
import { SuggestionForm } from "./SuggestionForm";

export function EventPopup({ event }: { event: PotholeEvent }) {
  return (
    <div className="max-h-[260px] w-[290px] max-w-full overflow-y-auto overscroll-contain pr-1 text-slate-700 sm:max-h-[320px] lg:max-h-[400px]">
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
          <p className="mt-0.5 text-[11px] text-slate-500">
            {originLabel(event.origin)} · {event.device_id ?? "sin device_id"}
          </p>
        </div>
        <StatusBadge status={event.review_status} />
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
        <div>
          <dt className="text-slate-500">Confianza</dt>
          <dd className="font-semibold text-slate-900">{confidencePct(event.confidence)}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Tamaño aparente</dt>
          <dd className="font-semibold text-slate-900">{sizeLabel(event.size_class)}</dd>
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
                title={`Valor crudo GPS: ${event.speed_kmh !== null ? `${event.speed_kmh.toFixed(1)} km/h` : "—"} (corregido por salto de señal)`}
              >
                ⚠️ Pico GPS filtrado
              </span>
            ) : null}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">GPS</dt>
          <dd className="font-semibold text-slate-900">
            {event.latitude !== null && event.longitude !== null
              ? `${event.latitude.toFixed(5)}, ${event.longitude.toFixed(5)}`
              : "Sin GPS"}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Fecha (Lima)</dt>
          <dd className="font-semibold text-slate-900" title={utcTitle(event.created_at_utc)}>
            {formatLima(event.created_at_utc)}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Precisión GPS</dt>
          <dd className="font-semibold text-slate-900">
            {event.gps_accuracy_m !== null ? `${event.gps_accuracy_m.toFixed(1)} m` : "—"}
          </dd>
        </div>
      </dl>

      <p className="mt-2 break-all text-[10px] text-slate-400" title="UTC">
        {new Date(event.created_at_utc).toISOString()}
      </p>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {event.bbox_anomaly ? (
          <span
            className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-200"
            title={event.bbox_anomaly_flags}
          >
            Bbox anómalo
          </span>
        ) : null}
        {event.has_missed_pothole ? (
          <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700 ring-1 ring-inset ring-red-200">
            Falso negativo marcado
          </span>
        ) : null}
        {event.bbox_anomaly_flags
          .split(",")
          .filter(Boolean)
          .filter((flag) => flag !== "NO_GPS")
          .map((flag) => (
            <span
              key={flag}
              className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600"
            >
              {flag}
            </span>
          ))}
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>
          Sugerencias: {event.suggestions_pending} pendientes · {event.suggestions_accepted}{" "}
          aceptadas
        </span>
        {event.latitude !== null && event.longitude !== null ? (
          <a
            className="font-semibold text-brand-700 underline decoration-brand-200 underline-offset-2 hover:text-brand-800"
            href={googleMapsUrl(event.latitude, event.longitude)}
            target="_blank"
            rel="noreferrer"
          >
            Google Maps
          </a>
        ) : null}
      </div>

      {event.review_notes ? (
        <p className="mt-2 rounded-lg bg-slate-50 p-2 text-[11px] leading-relaxed text-slate-600">
          <span className="font-semibold text-slate-700">Nota: </span>
          {event.review_notes}
        </p>
      ) : null}

      <SuggestionForm eventUuid={event.event_uuid} />
    </div>
  );
}
