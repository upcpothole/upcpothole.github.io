import type { BatchResult } from "../types";
import { checkExisting, importBatch } from "./api";

export interface DbImportError {
  event_uuid: string;
  reason: string;
}

export interface DbParseResult {
  total: number;
  withGps: number;
  withoutGps: number;
  invalid: number;
  syncedLocally: number;
  events: Record<string, unknown>[];
  errors: DbImportError[];
}

export interface ImportProgress {
  sent: number;
  total: number;
  inserted: number;
  skippedExisting: number;
  errors: DbImportError[];
}

const MAX_DB_BYTES = 50 * 1024 * 1024;
const BATCH_SIZE = 50;
const CHECK_CHUNK = 2000;

export function validateDbFile(file: File): void {
  if (!file.name.toLowerCase().endsWith(".db")) {
    throw new Error("El archivo debe tener extensión .db");
  }
  if (file.size > MAX_DB_BYTES) {
    throw new Error(
      `El archivo supera el máximo de 50 MB (${(file.size / 1024 / 1024).toFixed(1)} MB)`,
    );
  }
}

export function parseDbFile(file: File): Promise<DbParseResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("../workers/dbImport.worker.ts", import.meta.url), {
      type: "module",
    });

    const cleanup = () => worker.terminate();

    worker.onmessage = (event: MessageEvent) => {
      cleanup();
      const data = event.data as DbParseResult & { ok?: boolean; message?: string };
      if (data.ok === false) {
        reject(new Error(data.message ?? "No se pudo leer la base de datos"));
        return;
      }
      resolve({
        total: data.total,
        withGps: data.withGps,
        withoutGps: data.withoutGps,
        invalid: data.invalid,
        syncedLocally: data.syncedLocally ?? 0,
        events: data.events,
        errors: data.errors,
      });
    };

    worker.onerror = (event) => {
      cleanup();
      reject(new Error(event.message || "Error del Web Worker al leer el .db"));
    };

    file
      .arrayBuffer()
      .then((buffer) => worker.postMessage({ buffer }, [buffer]))
      .catch((error) => {
        cleanup();
        reject(error instanceof Error ? error : new Error("No se pudo leer el archivo"));
      });
  });
}

function chunk<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }
  return result;
}

function eventUuid(event: Record<string, unknown>): string {
  return String(event.event_uuid ?? "");
}

export async function findExisting(
  events: Record<string, unknown>[],
  token: string,
): Promise<Set<string>> {
  const existing = new Set<string>();
  for (const group of chunk(events, CHECK_CHUNK)) {
    const uuids = group.map(eventUuid).filter(Boolean);
    if (uuids.length === 0) continue;
    const result = await checkExisting(uuids, token);
    result.existing.forEach((uuid) => existing.add(uuid));
  }
  return existing;
}

export function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

export interface ImportOptions {
  events: Record<string, unknown>[];
  token: string;
  onProgress: (progress: ImportProgress) => void;
}

export async function importEvents({
  events,
  token,
  onProgress,
}: ImportOptions): Promise<ImportProgress> {
  const progress: ImportProgress = {
    sent: 0,
    total: events.length,
    inserted: 0,
    skippedExisting: 0,
    errors: [],
  };
  onProgress({ ...progress });

  const batches = chunk(events, BATCH_SIZE);
  for (let index = 0; index < batches.length; index += 1) {
    const batch = batches[index];
    let result: BatchResult | null = null;
    let attempt = 0;

    while (result === null) {
      try {
        result = await importBatch(batch, token);
      } catch (error) {
        attempt += 1;
        const message = error instanceof Error ? error.message : "Error al importar el lote";
        const isRateLimit = message.toLowerCase().includes("rate") || message.includes("429");
        if (isRateLimit && attempt <= 3) {
          await sleep(5000);
          continue;
        }
        throw error;
      }
    }

    progress.sent += batch.length;
    progress.inserted += result.inserted;
    progress.skippedExisting += result.skipped_existing;
    progress.errors.push(...result.errors);
    onProgress({ ...progress, errors: [...progress.errors] });

    if (index < batches.length - 1) {
      // El backend permite 30 lotes/minuto. 2.1 s mantiene 28/min.
      await sleep(2100);
    }
  }

  return progress;
}
