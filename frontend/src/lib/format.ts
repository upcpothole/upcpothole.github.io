import type { ReviewStatus, SizeClass } from "../types";

const limaDateTime = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const limaDateOnly = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const limaDayKey = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Lima",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function formatLima(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return limaDateTime.format(date);
}

export function formatLimaDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return limaDateOnly.format(date);
}

export function utcTitle(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `UTC: ${date.toISOString()}`;
}

export function isTodayLima(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return false;
  return limaDayKey.format(date) === limaDayKey.format(new Date());
}

export function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    confirmed: "Confirmado",
    unreviewed: "Sin revisar",
    repaired: "Reparado",
    false_positive: "Falso positivo",
  };
  return labels[status] ?? status;
}

export function sizeLabel(size: string): string {
  const labels: Record<string, string> = {
    small: "Pequeño",
    medium: "Mediano",
    large: "Grande",
    very_large: "Muy grande",
    unknown: "Desconocido",
  };
  return labels[size] ?? size;
}

export function originLabel(origin: string): string {
  const labels: Record<string, string> = {
    rpi_live: "RPi en vivo",
    db_import: "Importado",
    manual_report: "Reporte manual",
    demo: "Demo",
  };
  return labels[origin] ?? origin;
}

export function confidencePct(confidence: number): string {
  return `${Math.round(confidence * 100)}%`;
}

export function googleMapsUrl(latitude: number, longitude: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
}

export function suggestedStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    confirmed: "Sigue ahí",
    repaired: "Ya está reparado",
    not_a_pothole: "No es un bache",
  };
  return labels[status] ?? status;
}

export function statusColor(status: string): string {
  const colors: Record<string, string> = {
    confirmed: "#dc2626",
    unreviewed: "#d97706",
    repaired: "#16a34a",
    false_positive: "#6b7280",
  };
  return colors[status] ?? "#64748b";
}

export function statusBadgeClasses(status: string): string {
  const classes: Record<string, string> = {
    confirmed: "bg-red-50 text-red-700 ring-red-200",
    unreviewed: "bg-amber-50 text-amber-700 ring-amber-200",
    repaired: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    false_positive: "bg-slate-100 text-slate-600 ring-slate-200",
  };
  return classes[status] ?? "bg-slate-100 text-slate-600 ring-slate-200";
}

export function isReviewStatus(value: string): value is ReviewStatus {
  return ["unreviewed", "confirmed", "false_positive", "repaired"].includes(value);
}

export function isSizeClass(value: string): value is SizeClass {
  return ["small", "medium", "large", "very_large", "unknown"].includes(value);
}
