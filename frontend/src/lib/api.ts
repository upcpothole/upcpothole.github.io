import type {
  BatchResult,
  Health,
  PotholeEvent,
  Stats,
  Suggestion,
  SuggestedStatus,
} from "../types";

const configuredBase = import.meta.env.VITE_API_BASE_URL ?? "";
export const API_BASE_URL = (configuredBase || "http://127.0.0.1:8000").replace(/\/+$/, "");
export const API_PREFIX = `${API_BASE_URL}/api/v1`;

if (import.meta.env.PROD && !configuredBase) {
  console.warn(
    "VITE_API_BASE_URL no está definida. El frontend intentará hablar con http://127.0.0.1:8000.",
  );
}

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function errorMessage(body: unknown): string {
  if (!body || typeof body !== "object") return "Error de red o respuesta inválida";
  const detail = (body as { detail?: unknown }).detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) =>
        typeof item === "object" && item && "msg" in item ? String(item.msg) : String(item),
      )
      .join("; ");
  }
  return "La API devolvió un error";
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_PREFIX}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, "No se pudo conectar con la API");
  }

  const text = await response.text();
  const body = text ? safeJson(text) : null;

  if (!response.ok) {
    throw new ApiError(response.status, errorMessage(body));
  }
  return body as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export interface FetchEventsOptions {
  limit?: number;
  reviewStatus?: string;
  onlyWithGps?: boolean;
}

export function fetchEvents(
  options: FetchEventsOptions = {},
  token?: string | null,
): Promise<PotholeEvent[]> {
  const params = new URLSearchParams();
  params.set("limit", String(options.limit ?? 2000));
  params.set("only_with_gps", String(options.onlyWithGps ?? true));
  if (options.reviewStatus) params.set("review_status", options.reviewStatus);
  return request<PotholeEvent[]>(`/events?${params.toString()}`, {}, token);
}

export function fetchStats(): Promise<Stats> {
  return request<Stats>("/stats");
}

export function fetchHealth(): Promise<Health> {
  return request<Health>("/health");
}

export function login(username: string, password: string): Promise<{
  access_token: string;
  token_type: string;
  expires_in: number;
}> {
  return request("/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
}

export function reviewEvent(
  eventUuid: string,
  payload: {
    review_status: string;
    has_missed_pothole?: boolean;
    review_notes?: string;
  },
  token: string,
): Promise<PotholeEvent> {
  return request<PotholeEvent>(
    `/events/${encodeURIComponent(eventUuid)}/review`,
    { method: "PATCH", body: JSON.stringify(payload) },
    token,
  );
}

export function fetchSuggestions(
  status: "pending" | "accepted" | "rejected" | "all" = "pending",
  token?: string,
): Promise<Suggestion[]> {
  const params = new URLSearchParams();
  if (status !== "all") params.set("status", status);
  params.set("limit", "500");
  return request<Suggestion[]>(`/suggestions?${params.toString()}`, {}, token);
}

export function moderateSuggestion(
  id: number,
  status: "accepted" | "rejected",
  token: string,
): Promise<Suggestion> {
  return request<Suggestion>(
    `/suggestions/${id}`,
    { method: "PATCH", body: JSON.stringify({ status }) },
    token,
  );
}

export function submitSuggestion(
  eventUuid: string,
  payload: { suggested_status: SuggestedStatus; note?: string; website?: string },
): Promise<{ status: string; id?: number; event_uuid?: string }> {
  return request(`/events/${encodeURIComponent(eventUuid)}/suggestions`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function createManualReport(
  payload: { latitude: number; longitude: number; review_notes?: string; created_at_utc?: string },
  token: string,
): Promise<PotholeEvent> {
  return request<PotholeEvent>(
    "/events/manual",
    { method: "POST", body: JSON.stringify(payload) },
    token,
  );
}

export function checkExisting(eventUuids: string[], token: string): Promise<{ existing: string[] }> {
  return request(
    "/events/check-existing",
    { method: "POST", body: JSON.stringify({ event_uuids: eventUuids }) },
    token,
  );
}

export function importBatch(events: unknown[], token: string): Promise<BatchResult> {
  return request<BatchResult>(
    "/events/batch",
    { method: "POST", body: JSON.stringify({ events }) },
    token,
  );
}

export function deleteDemoData(token: string): Promise<{ deleted: number }> {
  return request("/events/demo", { method: "DELETE" }, token);
}

export function deleteEvent(
  eventUuid: string,
  token: string,
): Promise<{ deleted: boolean; event_uuid: string }> {
  return request(`/events/${encodeURIComponent(eventUuid)}`, { method: "DELETE" }, token);
}

export function recalculateSpeeds(
  token: string,
): Promise<{ processed: number; anomalies_found: number }> {
  return request("/admin/recalculate-speeds", { method: "POST" }, token);
}

export async function downloadRetraining(
  format: "csv" | "json",
  token: string,
): Promise<void> {
  const response = await fetch(`${API_PREFIX}/export/retraining?format=${format}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    const body = safeJson(await response.text());
    throw new ApiError(response.status, errorMessage(body));
  }
  await triggerDownload(await response.blob(), `pothole_retraining.${format}`);
}

export async function downloadGeojson(): Promise<void> {
  const response = await fetch(`${API_PREFIX}/export/geojson`);
  if (!response.ok) {
    const body = safeJson(await response.text());
    throw new ApiError(response.status, errorMessage(body));
  }
  await triggerDownload(await response.blob(), "potholes.geojson");
}

async function triggerDownload(blob: Blob, filename: string): Promise<void> {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
