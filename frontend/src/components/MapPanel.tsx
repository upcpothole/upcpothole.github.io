import { useEffect, useRef } from "react";
import L from "leaflet";
import {
  LayersControl,
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import MarkerClusterGroupImport from "react-leaflet-cluster";
import type { PotholeEvent } from "../types";
import { LIMA_CENTER, STATUS_LEGEND } from "../lib/constants";
import { statusColor } from "../lib/format";
import { EventPopup } from "./EventPopup";

// react-leaflet-cluster 2.1.0 publica CommonJS con doble default; Vite/Rollup
// pueden exponer el módulo envolvente en lugar del componente. Desenvolvemos.
const MarkerClusterGroup = (
  (MarkerClusterGroupImport as unknown as { default?: typeof MarkerClusterGroupImport }).default ??
  MarkerClusterGroupImport
) as typeof MarkerClusterGroupImport;

export interface MapFocus {
  lat: number;
  lon: number;
  zoom?: number;
  eventUuid?: string;
  nonce: number;
}

function markerIcon(status: string): L.DivIcon {
  const color = statusColor(status);
  return L.divIcon({
    className: "pothole-marker",
    html: `<span style="display:block;width:16px;height:16px;border-radius:9999px;background:${color};border:2px solid #fff;box-shadow:0 1px 4px rgba(15,23,42,.45)"></span>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -10],
  });
}

function FitBounds({ events }: { events: PotholeEvent[] }) {
  const map = useMap();
  const lastKey = useRef("");

  useEffect(() => {
    if (events.length === 0) {
      if (lastKey.current !== "") {
        map.setView(LIMA_CENTER, 12);
        lastKey.current = "";
      }
      return;
    }

    const key = events
      .map((event) => event.event_uuid)
      .sort()
      .join("|");
    if (key === lastKey.current) return;
    lastKey.current = key;

    const bounds = L.latLngBounds(
      events.map((event) => [event.latitude as number, event.longitude as number]),
    );
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 15 });
    }
  }, [events, map]);

  return null;
}

function FocusController({
  focus,
  markersRef,
}: {
  focus: MapFocus | null;
  markersRef: React.MutableRefObject<Record<string, L.Marker>>;
}) {
  const map = useMap();

  useEffect(() => {
    if (!focus) return;
    const targetZoom = focus.zoom ?? 18;
    const targetUuid = focus.eventUuid;

    const openTargetPopup = () => {
      if (!targetUuid) return;
      const marker = markersRef.current[targetUuid];
      if (marker) {
        marker.openPopup();
      }
    };

    if (targetUuid) {
      map.once("moveend", openTargetPopup);
    }
    map.flyTo([focus.lat, focus.lon], targetZoom, { duration: 0.7 });

    const fallbackTimer = targetUuid ? window.setTimeout(openTargetPopup, 850) : null;
    return () => {
      if (targetUuid) {
        map.off("moveend", openTargetPopup);
      }
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
      }
    };
  }, [focus, map, markersRef]);

  return null;
}

export function MapPanel({
  events,
  focus,
}: {
  events: PotholeEvent[];
  focus: MapFocus | null;
}) {
  const markersRef = useRef<Record<string, L.Marker>>({});
  const located = events.filter(
    (event) => event.latitude !== null && event.longitude !== null,
  );

  return (
    <div className="relative">
      <MapContainer
        center={LIMA_CENTER}
        zoom={12}
        maxZoom={19}
        scrollWheelZoom
        className="h-[340px] w-full sm:h-[440px] lg:h-[540px]"
      >
        <LayersControl position="bottomright">
          <LayersControl.BaseLayer checked name="OpenStreetMap">
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              maxZoom={19}
            />
          </LayersControl.BaseLayer>
          <LayersControl.BaseLayer name="Satélite (Esri)">
            <TileLayer
              attribution="Tiles &copy; Esri"
              url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
              maxZoom={19}
              maxNativeZoom={18}
            />
          </LayersControl.BaseLayer>
        </LayersControl>

        <MarkerClusterGroup
          chunkedLoading
          showCoverageOnHover={false}
          spiderfyOnMaxZoom
          disableClusteringAtZoom={18}
        >
          {located.map((event) => (
            <Marker
              key={event.event_uuid}
              ref={(instance) => {
                if (instance) {
                  markersRef.current[event.event_uuid] = instance;
                } else {
                  delete markersRef.current[event.event_uuid];
                }
              }}
              position={[event.latitude as number, event.longitude as number]}
              icon={markerIcon(event.review_status)}
            >
              <Popup maxWidth={340} minWidth={280} autoPan keepInView>
                <EventPopup event={event} />
              </Popup>
            </Marker>
          ))}
        </MarkerClusterGroup>

        <FitBounds events={located} />
        <FocusController focus={focus} markersRef={markersRef} />
      </MapContainer>

      <div className="pointer-events-none absolute bottom-3 left-3 z-[1100] rounded-xl border border-slate-200 bg-white/95 px-3 py-2 shadow-sm">
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
          Leyenda
        </p>
        <ul className="space-y-1">
          {STATUS_LEGEND.map((item) => (
            <li key={item.status} className="flex items-center gap-1.5 text-[11px] text-slate-600">
              <span
                className="h-2.5 w-2.5 rounded-full border border-white shadow-sm"
                style={{ backgroundColor: statusColor(item.status) }}
              />
              {item.label}
            </li>
          ))}
        </ul>
      </div>

      {located.length === 0 ? (
        <div className="absolute left-1/2 top-3 z-[1100] w-[min(92%,420px)] -translate-x-1/2 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 text-center shadow-sm">
          <p className="text-sm font-semibold text-slate-800">Aún no hay baches registrados</p>
          <p className="mt-1 text-xs text-slate-500">
            No hay eventos con GPS para los filtros actuales.
          </p>
        </div>
      ) : null}
    </div>
  );
}
