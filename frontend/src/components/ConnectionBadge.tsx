import type { ConnectionStatus } from "../types";

const CONFIG: Record<
  ConnectionStatus,
  { label: string; dot: string; text: string; ring: string }
> = {
  loading: {
    label: "Conectando…",
    dot: "bg-slate-400",
    text: "text-slate-600",
    ring: "ring-slate-200",
  },
  live: {
    label: "En vivo",
    dot: "bg-emerald-500",
    text: "text-emerald-700",
    ring: "ring-emerald-200",
  },
  offline: {
    label: "Sin conexión",
    dot: "bg-red-500",
    text: "text-red-700",
    ring: "ring-red-200",
  },
  demo: {
    label: "Modo demo",
    dot: "bg-amber-500",
    text: "text-amber-700",
    ring: "ring-amber-200",
  },
};

export function ConnectionBadge({ status }: { status: ConnectionStatus }) {
  const config = CONFIG[status];
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-semibold ring-1 ring-inset ${config.ring} ${config.text}`}
      title={
        status === "offline"
          ? "No se pudo contactar con la API. Se reintenta automáticamente."
          : "Estado de la conexión con la API"
      }
    >
      <span className={`h-2 w-2 rounded-full ${config.dot} ${status === "live" ? "animate-pulse" : ""}`} />
      {config.label}
    </span>
  );
}
