import { useMemo, useRef, useState, type DragEvent } from "react";
import { ApiError } from "../../lib/api";
import {
  findExisting,
  importEvents,
  parseDbFile,
  validateDbFile,
  type DbParseResult,
  type ImportProgress,
} from "../../lib/importer";

type Phase = "idle" | "parsing" | "ready" | "importing" | "done";

function uuidOf(event: Record<string, unknown>): string {
  return String(event.event_uuid ?? "");
}

function Stat({ label, value, tone = "text-slate-900" }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tracking-tight ${tone}`}>{value}</p>
    </div>
  );
}

interface DbImporterProps {
  token: string;
  onUnauthorized: () => void;
  onImported?: () => void;
}

export function DbImporter({ token, onUnauthorized, onImported }: DbImporterProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<DbParseResult | null>(null);
  const [duplicates, setDuplicates] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [result, setResult] = useState<ImportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const candidates = useMemo(() => {
    if (!preview) return [];
    return preview.events.filter((event) => !duplicates.has(uuidOf(event)));
  }, [preview, duplicates]);

  function handleError(err: unknown, fallback: string) {
    if (err instanceof ApiError && err.status === 401) {
      onUnauthorized();
      return;
    }
    setError(err instanceof Error ? err.message : fallback);
  }

  async function processFile(file: File) {
    setError(null);
    setPreview(null);
    setResult(null);
    setProgress(null);
    setDuplicates(new Set());
    setFileName(file.name);
    try {
      validateDbFile(file);
      setPhase("parsing");
      const parsed = await parseDbFile(file);
      const existing =
        parsed.events.length > 0 ? await findExisting(parsed.events, token) : new Set<string>();
      setPreview(parsed);
      setDuplicates(existing);
      setPhase("ready");
    } catch (err) {
      setPhase("idle");
      handleError(err, "No se pudo leer la base de datos");
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void processFile(file);
  }

  async function startImport() {
    if (candidates.length === 0) return;
    setPhase("importing");
    setError(null);
    setResult(null);
    try {
      const final = await importEvents({
        events: candidates,
        token,
        onProgress: setProgress,
      });
      setResult(final);
      setPhase("done");
      onImported?.();
    } catch (err) {
      setPhase("ready");
      handleError(err, "No se pudo completar la importación");
    }
  }

  function reset() {
    setPhase("idle");
    setFileName("");
    setPreview(null);
    setDuplicates(new Set());
    setProgress(null);
    setResult(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  const percent =
    progress && progress.total > 0 ? Math.round((progress.sent / progress.total) * 100) : 0;

  return (
    <div className="space-y-4">
      <section className="card p-4 sm:p-5">
        <h2 className="text-base font-semibold text-slate-900">Importar base SQLite</h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          Se lee <code className="rounded bg-slate-100 px-1 py-0.5">pothole_events</code> con
          sql.js en un Web Worker. Solo se envían metadatos: nunca fotos, rutas ni archivos
          adjuntos. Las filas sin GPS se omiten y los duplicados se detectan por{" "}
          <code className="rounded bg-slate-100 px-1 py-0.5">event_uuid</code>.
        </p>

        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") inputRef.current?.click();
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${
            dragging
              ? "border-brand-500 bg-brand-50"
              : "border-slate-300 bg-slate-50/60 hover:border-brand-400 hover:bg-brand-50/40"
          }`}
        >
          <p className="text-sm font-semibold text-slate-800">
            Arrastra un archivo <code className="rounded bg-white px-1">.db</code> aquí
          </p>
          <p className="mt-1 text-xs text-slate-500">o haz clic para elegirlo (máximo 50 MB)</p>
          {fileName ? (
            <p className="mt-3 rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200">
              {fileName}
            </p>
          ) : null}
          <input
            ref={inputRef}
            type="file"
            accept=".db,application/octet-stream,application/x-sqlite3"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void processFile(file);
            }}
          />
        </div>

        {phase === "parsing" ? (
          <p className="mt-3 text-sm text-slate-600">Leyendo y validando filas…</p>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        ) : null}
      </section>

      {preview ? (
        <section className="card p-4 sm:p-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Vista previa</h3>
              <p className="text-xs text-slate-500">
                {preview.total} filas leídas de <code>{fileName}</code>
              </p>
            </div>
            <button type="button" className="btn-secondary" onClick={reset}>
              Elegir otro archivo
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Total" value={preview.total} />
            <Stat label="Con GPS" value={preview.withGps} tone="text-emerald-700" />
            <Stat label="Omitidos sin GPS" value={preview.withoutGps} tone="text-amber-700" />
            <Stat label="Duplicados" value={duplicates.size} tone="text-amber-700" />
            <Stat label="Inválidos" value={preview.invalid} tone="text-red-700" />
            <Stat label="A importar" value={candidates.length} tone="text-brand-700" />
          </div>

          {preview.syncedLocally > 0 ? (
            <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-800">
              <strong>{preview.syncedLocally}</strong> fila{preview.syncedLocally === 1 ? "" : "s"}{" "}
              ya figura{preview.syncedLocally === 1 ? "" : "n"} con{" "}
              <code className="rounded bg-white/70 px-1">web_sync_status=&apos;synced&apos;</code> en
              esta base local (los duplicados ya guardados en el servidor se omitirán
              automáticamente).
            </div>
          ) : null}

          {preview.withGps === 0 ? (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              <span className="font-semibold">Vista en seco.</span> Esta base no tiene eventos con
              GPS. No se enviará nada y la web no se modificará.
            </div>
          ) : null}

          {preview.invalid > 0 ? (
            <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
              <p className="font-semibold">{preview.invalid} filas inválidas se omitirán:</p>
              <ul className="mt-1 space-y-0.5">
                {preview.errors.map((item) => (
                  <li key={`${item.event_uuid}-${item.reason}`} className="font-mono">
                    {item.event_uuid}: {item.reason}
                  </li>
                ))}
              </ul>
              {preview.invalid > preview.errors.length ? (
                <p className="mt-1">…y {preview.invalid - preview.errors.length} más.</p>
              ) : null}
            </div>
          ) : null}

          {phase === "importing" ? (
            <div className="mt-4">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>
                  Enviando {progress?.sent ?? 0} de {progress?.total ?? candidates.length}
                </span>
                <span>{percent}%</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-brand-600 transition-all"
                  style={{ width: `${percent}%` }}
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Insertados: {progress?.inserted ?? 0} · duplicados:{" "}
                {progress?.skippedExisting ?? 0} · errores: {progress?.errors.length ?? 0}
              </p>
            </div>
          ) : null}

          {phase === "done" && result ? (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              <p className="font-semibold">Importación terminada</p>
              <p className="mt-1 text-xs">
                Insertados: <strong>{result.inserted}</strong> · ya existían:{" "}
                <strong>{result.skippedExisting}</strong> · errores:{" "}
                <strong>{result.errors.length}</strong>
              </p>
              {result.errors.length > 0 ? (
                <ul className="mt-2 space-y-0.5 text-xs text-red-700">
                  {result.errors.slice(0, 10).map((item) => (
                    <li key={`${item.event_uuid}-${item.reason}`} className="font-mono">
                      {item.event_uuid}: {item.reason}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-primary"
              onClick={() => void startImport()}
              disabled={phase !== "ready" || candidates.length === 0}
            >
              {phase === "importing"
                ? "Importando…"
                : `Importar ${candidates.length} evento${candidates.length === 1 ? "" : "s"}`}
            </button>
            {phase === "done" ? (
              <button type="button" className="btn-secondary" onClick={reset}>
                Terminar
              </button>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
