import type { ReviewStatus, SizeClass } from "../types";

export const LIMA_CENTER: [number, number] = [-12.0464, -77.0428];
export const UPC_SAN_MIGUEL = {
  lat: -12.0776,
  lon: -77.0836,
  label: "UPC San Miguel",
};

export const STATUS_COLORS: Record<string, string> = {
  confirmed: "#dc2626",
  unreviewed: "#d97706",
  repaired: "#16a34a",
  false_positive: "#6b7280",
};

export const STATUS_LEGEND: { status: ReviewStatus; label: string }[] = [
  { status: "confirmed", label: "Confirmado" },
  { status: "unreviewed", label: "Sin revisar" },
  { status: "repaired", label: "Reparado" },
];

export const SIZE_OPTIONS: { value: SizeClass | "all"; label: string }[] = [
  { value: "all", label: "Todos los tamaños" },
  { value: "small", label: "Pequeño" },
  { value: "medium", label: "Mediano" },
  { value: "large", label: "Grande" },
  { value: "very_large", label: "Muy grande" },
  { value: "unknown", label: "Desconocido" },
];

export const PERIOD_OPTIONS = [
  { value: "all", label: "Todo el periodo" },
  { value: "24h", label: "Últimas 24 h" },
  { value: "7d", label: "Últimos 7 días" },
  { value: "30d", label: "Últimos 30 días" },
] as const;

export const DEFAULT_FILTERS = {
  period: "all" as const,
  query: "",
  status: "all" as const,
  size: "all" as const,
  minConfidence: 0,
};

export type FilterState = {
  period: (typeof PERIOD_OPTIONS)[number]["value"];
  query: string;
  status: ReviewStatus | "all";
  size: SizeClass | "all";
  minConfidence: number;
};
