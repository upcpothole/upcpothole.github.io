import { useState, type FormEvent } from "react";
import {
  API_BASE_URL,
  ApiError,
  createManualReport,
  deleteDemoData,
  downloadGeojson,
  downloadRetraining,
  recalculateSpeeds,
} from "../../lib/api";

const DEMO_TOOLS_ENABLED = import.meta.env.VITE_ENABLE_DEMO_TOOLS === "true";

interface AdminToolsProps {
  token: string;
  onUnauthorized: () => void;
  onDataChanged?: () => void;
}

export function AdminTools({ token, onUnauthorized, onDataChanged }: AdminToolsProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [note, setNote] = useState("");
  const [reporting, setReporting] = useState(false);

  function handleError(err: unknown, fallback: string) {
    if (err instanceof ApiError && err.status === 401) {
      onUnauthorized();
      return;
    }
    setError(err instanceof Error ? err.message : fallback);
  }

  async function exportFile(kind: "csv" | "json" | "geojson") {
    setBusy(kind);
    setError(null);
    setMessage(null);
    try {
      if (kind === "geojson") {
        await downloadGeojson();
      } else {
        await downloadRetraining(kind, token);
      }
      setMessage(`Exportación ${kind.toUpperCase()} descargada.`);
    } catch (err) {
      handleError(err, "No se pudo exportar");
    } finally {
      setBusy(null);
    }
  }

  async function handleManualReport(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      setError("Latitud y longitud deben ser números.");
      return;
    }
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      setError("Coordenadas fuera de rango.");
      return;
    }
    if (lat === 0 && lon === 0) {
      setError("(0,0) no es una ubicación válida.");
      return;
    }

    setReporting(true);
    try {
      const created = await createManualReport(
        { latitude: lat, longitude: lon, review_notes: note.trim() || undefined },
        token,
      );
      setMessage(`Reporte manual creado: ${created.event_uuid}`);
      setLatitude("");
      setLongitude("");
      setNote("");
      onDataChanged?.();
    } catch (err) {
      handleError(err, "No se pudo crear el reporte manual");
    } finally {
      setReporting(false);
    }
  }

  async function handleRecalculateSpeeds() {
    setBusy("speeds");
    setError(null);
    setMessage(null);
    try {
      const res = await recalculateSpeeds(token);
      setMessage(
        `Velocidades GPS recalculadas: ${res.processed} eventos procesados, ${res.anomalies_found} picos filtrados.`,
      );
      onDataChanged?.();
    } catch (err) {
      handleError(err, "No se pudieron recalcular las velocidades");
    } finally {
      setBusy(null);
    }
  }

  async function handleDeleteDemo() {
    if (!window.confirm("¿Borrar todos los eventos con origin='demo'? Esta acción no se puede deshacer.")) {
      return;
    }
    setBusy("demo");
    setError(null);
    setMessage(null);
    try {
      const result = await deleteDemoData(token);
      setMessage(`Datos demo eliminados: ${result.deleted} eventos.`);
      onDataChanged?.();
    } catch (err) {
      handleError(err, "No se pudieron borrar los datos demo");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      {message ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {message}
        </div>
      ) : null}
      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      ) : null}

      <section className="card p-4 sm:p-5">
        <h2 className="text-base font-semibold text-slate-900">Exportar datos</h2>
        <p className="mt-1 text-xs text-slate-500">
          CSV/JSON para reentrenamiento y GeoJSON público. Los archivos se generan en el
          servidor; el navegador solo los descarga.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-primary"
            onClick={() => void exportFile("csv")}
            disabled={busy !== null}
          >
            {busy === "csv" ? "Generando…" : "Descargar CSV"}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void exportFile("json")}
            disabled={busy !== null}
          >
            {busy === "json" ? "Generando…" : "Descargar JSON"}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void exportFile("geojson")}
            disabled={busy !== null}
          >
            {busy === "geojson" ? "Generando…" : "Descargar GeoJSON"}
          </button>
        </div>
      </section>

      <section className="card p-4 sm:p-5">
        <h2 className="text-base font-semibold text-slate-900">Reportar falso negativo</h2>
        <p className="mt-1 text-xs text-slate-500">
          Crea un evento manual confirmado (<code>origin=manual_report</code>) con GPS y sin foto.
          Úsalo cuando la RPi no detectó un bache que sí existe.
        </p>

        <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={handleManualReport}>
          <label className="block">
            <span className="label">Latitud</span>
            <input
              className="input"
              type="number"
              step="any"
              min={-90}
              max={90}
              required
              placeholder="-12.0776"
              value={latitude}
              onChange={(event) => setLatitude(event.target.value)}
            />
          </label>
          <label className="block">
            <span className="label">Longitud</span>
            <input
              className="input"
              type="number"
              step="any"
              min={-180}
              max={180}
              required
              placeholder="-77.0836"
              value={longitude}
              onChange={(event) => setLongitude(event.target.value)}
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="label">Nota</span>
            <textarea
              className="input min-h-[64px] resize-y text-xs"
              maxLength={2000}
              placeholder="Opcional: referencia del bache"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <button type="submit" className="btn-primary" disabled={reporting}>
              {reporting ? "Creando…" : "Crear reporte"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setLatitude("-12.0776");
                setLongitude("-77.0836");
              }}
            >
              Usar UPC San Miguel
            </button>
          </div>
        </form>
      </section>

      <section className="card p-4 sm:p-5">
        <h2 className="text-base font-semibold text-slate-900">Mantenimiento de datos GPS</h2>
        <p className="mt-1 text-xs text-slate-500">
          Reprocesa todos los eventos almacenados para detectar picos de velocidad por{" "}
          <em>multipath</em> sin alterar el valor crudo <code>speed_kmh</code>.
        </p>
        <div className="mt-3">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void handleRecalculateSpeeds()}
            disabled={busy !== null}
          >
            {busy === "speeds" ? "Recalculando…" : "Recalcular velocidades GPS"}
          </button>
        </div>
      </section>

      <section className="card p-4 sm:p-5">
        <h2 className="text-base font-semibold text-slate-900">Conexión</h2>
        <p className="mt-1 break-all text-xs text-slate-500">
          API: <code className="rounded bg-slate-100 px-1 py-0.5">{API_BASE_URL}</code>
        </p>
        <p className="mt-1 text-xs text-slate-500">
          El token vive en <code className="rounded bg-slate-100 px-1 py-0.5">sessionStorage</code>{" "}
          y expira al cerrar la pestaña o al vencer el JWT.
        </p>
      </section>

      {DEMO_TOOLS_ENABLED ? (
        <section className="card border-red-200 p-4 sm:p-5">
          <h2 className="text-base font-semibold text-red-700">Zona de desarrollo</h2>
          <p className="mt-1 text-xs text-slate-500">
            Solo visible con <code>VITE_ENABLE_DEMO_TOOLS=true</code>. El backend también exige{" "}
            <code>ENABLE_DEMO_SEED=true</code>.
          </p>
          <button
            type="button"
            className="btn-danger mt-3"
            onClick={() => void handleDeleteDemo()}
            disabled={busy !== null}
          >
            {busy === "demo" ? "Borrando…" : "Borrar datos demo"}
          </button>
        </section>
      ) : null}
    </div>
  );
}
