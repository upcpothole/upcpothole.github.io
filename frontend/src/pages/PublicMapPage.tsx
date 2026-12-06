import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConnectionBadge } from "../components/ConnectionBadge";
import { EventTable } from "../components/EventTable";
import { Filters } from "../components/Filters";
import { Footer } from "../components/Footer";
import { KpiCards } from "../components/KpiCards";
import { MapPanel, type MapFocus } from "../components/MapPanel";
import { Topbar } from "../components/Topbar";
import { DEFAULT_FILTERS, LIMA_CENTER, UPC_SAN_MIGUEL, type FilterState } from "../lib/constants";
import { fetchEvents } from "../lib/api";
import { isTodayLima } from "../lib/format";
import type { ConnectionStatus, PotholeEvent } from "../types";

const PERIOD_HOURS: Record<FilterState["period"], number | null> = {
  all: null,
  "24h": 24,
  "7d": 24 * 7,
  "30d": 24 * 30,
};

function withinPeriod(iso: string, period: FilterState["period"]): boolean {
  const hours = PERIOD_HOURS[period];
  if (hours === null) return true;
  const timestamp = new Date(iso).getTime();
  if (Number.isNaN(timestamp)) return false;
  return timestamp >= Date.now() - hours * 60 * 60 * 1000;
}

export default function PublicMapPage() {
  const [events, setEvents] = useState<PotholeEvent[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const mapSectionRef = useRef<HTMLElement>(null);

  const load = useCallback(async () => {
    try {
      const data = await fetchEvents({ limit: 2000 });
      setEvents(data);
      setStatus(data.length > 0 && data.every((event) => event.origin === "demo") ? "demo" : "live");
      setError(null);
    } catch (err) {
      setStatus("offline");
      setError(err instanceof Error ? err.message : "No se pudo cargar el mapa");
    }
  }, []);

  useEffect(() => {
    // La carga inicial es una sincronización con un sistema externo (la API).
    // oxlint-disable-next-line react/set-state-in-effect
    void load();
    const interval = window.setInterval(() => void load(), 60_000);
    window.addEventListener("online", load);
    window.addEventListener("offline", load);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", load);
      window.removeEventListener("offline", load);
    };
  }, [load]);

  const filtered = useMemo(() => {
    const query = filters.query.trim().toLowerCase();
    return events.filter((event) => {
      if (!withinPeriod(event.created_at_utc, filters.period)) return false;
      if (filters.status !== "all" && event.review_status !== filters.status) return false;
      if (filters.size !== "all" && event.size_class !== filters.size) return false;
      if (event.confidence < filters.minConfidence) return false;
      if (query) {
        const haystack = [
          `#${event.id}`,
          String(event.id),
          event.event_uuid,
          event.source_name,
          event.device_id,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [events, filters]);

  const todayCount = useMemo(
    () => filtered.filter((event) => isTodayLima(event.created_at_utc)).length,
    [filtered],
  );
  const speedStats = useMemo(() => {
    const speeds = filtered
      .map((event) => event.speed_clean_kmh ?? event.speed_kmh)
      .filter((value): value is number => value !== null && Number.isFinite(value));
    if (speeds.length === 0) return { avg: null, max: null };
    const sum = speeds.reduce((acc, value) => acc + value, 0);
    return { avg: sum / speeds.length, max: Math.max(...speeds) };
  }, [filtered]);
  const latest = filtered[0] ?? null;

  function handleLocate(event: PotholeEvent) {
    if (event.latitude === null || event.longitude === null) return;
    setFocus({
      lat: event.latitude,
      lon: event.longitude,
      zoom: 18,
      eventUuid: event.event_uuid,
      nonce: Date.now(),
    });
    mapSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function handleReset() {
    setFilters(DEFAULT_FILTERS);
  }

  return (
    <div className="min-h-screen">
      <Topbar />
      <main className="mx-auto max-w-7xl px-4 pb-8 sm:px-6">
        <section className="flex flex-wrap items-end justify-between gap-4 pb-5 pt-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-700">
              Pothole Edge · Lima
            </p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
              Monitor vial
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Baches geolocalizados detectados por la Raspberry Pi 5. El mapa es de solo lectura:
              puedes sugerir el estado de un bache, pero el estado oficial lo cambia el
              administrador.
            </p>
          </div>
          <ConnectionBadge status={status} />
        </section>

        {error ? (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <span className="font-semibold">Sin conexión con la API.</span> {error}. Se reintenta
            automáticamente cada minuto.
          </div>
        ) : null}

        {status === "demo" ? (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <span className="font-semibold">Modo demo.</span> Los datos visibles son de
            demostración (`origin=demo`); no son detecciones reales.
          </div>
        ) : null}

        <KpiCards
          count={filtered.length}
          todayCount={todayCount}
          latest={latest}
          avgSpeedKmh={speedStats.avg}
          maxSpeedKmh={speedStats.max}
        />

        <section ref={mapSectionRef} className="card mt-4 overflow-hidden">
          <div className="border-b border-slate-200/80 p-4 sm:p-5">
            <Filters
              filters={filters}
              onChange={(patch) => setFilters((current) => ({ ...current, ...patch }))}
              onReset={handleReset}
              shown={filtered.length}
              total={events.length}
            />

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-secondary"
                onClick={() =>
                  setFocus({
                    lat: LIMA_CENTER[0],
                    lon: LIMA_CENTER[1],
                    zoom: 12,
                    nonce: Date.now(),
                  })
                }
              >
                Centrar en Lima
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() =>
                  setFocus({
                    lat: UPC_SAN_MIGUEL.lat,
                    lon: UPC_SAN_MIGUEL.lon,
                    zoom: 15,
                    nonce: Date.now(),
                  })
                }
              >
                {UPC_SAN_MIGUEL.label}
              </button>
            </div>
          </div>

          <MapPanel events={filtered} focus={focus} />
        </section>

        <div className="mt-4">
          <EventTable events={filtered} onLocate={handleLocate} />
        </div>
      </main>
      <Footer />
    </div>
  );
}
