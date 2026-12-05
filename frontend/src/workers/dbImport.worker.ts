/// <reference lib="dom" />
import initSqlJs from "sql.js";

const ctx = self as unknown as {
  onmessage: ((event: MessageEvent<{ buffer: ArrayBuffer }>) => void) | null;
  postMessage: (message: unknown) => void;
};

const UUID_RE = /^[A-Za-z0-9_-]{8,64}$/;

interface ImportError {
  event_uuid: string;
  reason: string;
}

function text(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function intOrNull(value: unknown): number | null {
  const parsed = numberOrNull(value);
  return parsed === null ? null : Math.trunc(parsed);
}

function hasOffset(value: string): boolean {
  return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value.trim());
}

function isFiniteNumber(value: number | null): value is number {
  return value !== null && Number.isFinite(value);
}

ctx.onmessage = async (event) => {
  const { buffer } = event.data;
  try {
    const SQL = await initSqlJs({ locateFile: () => "/sql-wasm.wasm" });
    const db = new SQL.Database(new Uint8Array(buffer));

    const tables = db.exec("SELECT name FROM sqlite_master WHERE type='table'");
    const names = tables.length > 0 ? tables[0].values.flat().map((value) => String(value)) : [];
    if (!names.includes("pothole_events")) {
      throw new Error(
        "El archivo no contiene la tabla pothole_events. ¿Es una base de datos de pothole-edge?",
      );
    }

    const statement = db.prepare("SELECT * FROM pothole_events");
    const rows: Record<string, unknown>[] = [];
    while (statement.step()) {
      rows.push(statement.getAsObject() as Record<string, unknown>);
    }
    statement.free();
    db.close();

    let total = rows.length;
    let withGps = 0;
    let withoutGps = 0;
    let invalid = 0;
    let syncedLocally = 0;
    const errors: ImportError[] = [];
    const candidates: Record<string, unknown>[] = [];

    for (const row of rows) {
      if (text(row.web_sync_status).trim() === "synced") {
        syncedLocally += 1;
      }

      const uuid = text(row.event_uuid).trim();
      if (!UUID_RE.test(uuid)) {
        invalid += 1;
        errors.push({
          event_uuid: uuid || "(sin event_uuid)",
          reason: "event_uuid debe cumplir ^[A-Za-z0-9_-]{8,64}$",
        });
        continue;
      }

      const createdAt = text(row.created_at_utc).trim();
      if (!createdAt || !hasOffset(createdAt)) {
        invalid += 1;
        errors.push({ event_uuid: uuid, reason: "created_at_utc debe incluir offset ISO 8601" });
        continue;
      }

      const x1 = numberOrNull(row.x1);
      const y1 = numberOrNull(row.y1);
      const x2 = numberOrNull(row.x2);
      const y2 = numberOrNull(row.y2);
      if (
        !isFiniteNumber(x1) ||
        !isFiniteNumber(y1) ||
        !isFiniteNumber(x2) ||
        !isFiniteNumber(y2) ||
        x2 <= x1 ||
        y2 <= y1
      ) {
        invalid += 1;
        errors.push({ event_uuid: uuid, reason: "geometría inválida (x2>x1 e y2>y1)" });
        continue;
      }

      const latitude = numberOrNull(row.latitude);
      const longitude = numberOrNull(row.longitude);
      const hasGpsCoordinates =
        latitude !== null &&
        longitude !== null &&
        !(latitude === 0 && longitude === 0) &&
        latitude >= -90 &&
        latitude <= 90 &&
        longitude >= -180 &&
        longitude <= 180;

      if (!hasGpsCoordinates) {
        withoutGps += 1;
        continue;
      }

      withGps += 1;
      const confidenceRaw = numberOrNull(row.confidence) ?? 0;
      const confidence = Math.max(0, Math.min(1, confidenceRaw));
      const speed = numberOrNull(row.speed_kmh);
      const dateKey = createdAt.slice(0, 10);
      const rawSession = text(row.session_id).trim();
      const sessionId = (rawSession || `legacy-session-${dateKey || "unknown"}`).slice(0, 64);

      const rawGpsSource = text(row.gps_source).trim();
      const gpsSource =
        rawGpsSource === "gps" || rawGpsSource === "interpolated" ? rawGpsSource : "gps";

      const rawSpeedSource = text(row.speed_source).trim();
      const speedSource =
        rawSpeedSource === "gps" || rawSpeedSource === "obd" || rawSpeedSource === "none"
          ? rawSpeedSource
          : speed !== null
            ? "gps"
            : "none";

      const firstSeen = text(row.first_seen_at_utc).trim();
      const lastSeen = text(row.last_seen_at_utc).trim();

      candidates.push({
        schema_version: intOrNull(row.schema_version) ?? 0,
        event_uuid: uuid,
        created_at_utc: createdAt,
        session_id: sessionId,
        track_id: intOrNull(row.track_id),
        class_name: text(row.class_name).trim() || "pothole",
        confidence,
        x1,
        y1,
        x2,
        y2,
        frame_width: intOrNull(row.frame_width),
        frame_height: intOrNull(row.frame_height),
        bbox_area_ratio: numberOrNull(row.bbox_area_ratio),
        source_name: text(row.source_name).trim() || "unknown",
        frame_index: intOrNull(row.frame_index),
        latitude,
        longitude,
        gps_fix_type: intOrNull(row.gps_fix_type),
        gps_accuracy_m: numberOrNull(row.gps_accuracy_m),
        gps_age_ms: intOrNull(row.gps_age_ms),
        gps_source: gpsSource,
        speed_kmh: speed,
        speed_source: speedSource,
        device_id: text(row.device_id).trim() || "rpi5-01",
        model_name: text(row.model_name).trim() || null,
        model_version: text(row.model_version).trim() || null,
        conf_threshold: numberOrNull(row.conf_threshold),
        iou_threshold: numberOrNull(row.iou_threshold),
        first_seen_at_utc: firstSeen && hasOffset(firstSeen) ? firstSeen : null,
        last_seen_at_utc: lastSeen && hasOffset(lastSeen) ? lastSeen : null,
        frame_count: intOrNull(row.frame_count),
        detection_count: intOrNull(row.detection_count),
      });
    }

    // `total` es el número de filas leídas; los inválidos y los sin GPS se omiten.
    total = rows.length;

    ctx.postMessage({
      ok: true,
      total,
      withGps,
      withoutGps,
      invalid,
      syncedLocally,
      events: candidates,
      errors: errors.slice(0, 20),
    });
  } catch (error) {
    ctx.postMessage({
      ok: false,
      message: error instanceof Error ? error.message : "No se pudo leer la base de datos",
    });
  }
};
