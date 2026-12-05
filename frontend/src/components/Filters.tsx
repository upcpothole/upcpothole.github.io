import { PERIOD_OPTIONS, SIZE_OPTIONS, type FilterState } from "../lib/constants";
import type { ReviewStatus, SizeClass } from "../types";

const STATUS_OPTIONS: { value: ReviewStatus | "all"; label: string }[] = [
  { value: "all", label: "Todos los estados" },
  { value: "confirmed", label: "Confirmado" },
  { value: "unreviewed", label: "Sin revisar" },
  { value: "repaired", label: "Reparado" },
];

interface FiltersProps {
  filters: FilterState;
  onChange: (patch: Partial<FilterState>) => void;
  onReset: () => void;
  shown: number;
  total: number;
}

export function Filters({ filters, onChange, onReset, shown, total }: FiltersProps) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Mapa de baches</h2>
          <p className="text-xs text-slate-500">Solo eventos con GPS. El público no ve falsos positivos.</p>
        </div>
        <p className="text-xs font-medium text-slate-500">
          Mostrando <span className="text-slate-900">{shown}</span> de {total}
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <label className="block">
          <span className="label">Periodo</span>
          <select
            className="input"
            value={filters.period}
            onChange={(event) =>
              onChange({ period: event.target.value as FilterState["period"] })
            }
          >
            {PERIOD_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="label">Estado</span>
          <select
            className="input"
            value={filters.status}
            onChange={(event) =>
              onChange({ status: event.target.value as ReviewStatus | "all" })
            }
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="label">Tamaño aparente</span>
          <select
            className="input"
            value={filters.size}
            onChange={(event) =>
              onChange({ size: event.target.value as SizeClass | "all" })
            }
          >
            {SIZE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="label">Buscar ID</span>
          <input
            className="input"
            type="search"
            placeholder="demo-0001"
            value={filters.query}
            onChange={(event) => onChange({ query: event.target.value })}
          />
        </label>

        <label className="block">
          <span className="label">
            Confianza mínima:{" "}
            <span className="font-semibold text-slate-700">
              {Math.round(filters.minConfidence * 100)}%
            </span>
          </span>
          <input
            className="mt-2 h-9 w-full accent-brand-600"
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(filters.minConfidence * 100)}
            onChange={(event) => onChange({ minConfidence: Number(event.target.value) / 100 })}
          />
        </label>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          Colores: rojo confirmado · ámbar sin revisar · verde reparado.
        </p>
        <button type="button" className="btn-secondary" onClick={onReset}>
          Limpiar filtros
        </button>
      </div>
    </div>
  );
}
