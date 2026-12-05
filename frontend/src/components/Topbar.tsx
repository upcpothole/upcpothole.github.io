import { Link } from "react-router-dom";

export function BrandIcon({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#19734b" />
      <path d="M8 44h48" stroke="#f4f6f3" strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="32" cy="44" rx="15" ry="6" fill="#0e3c29" />
      <ellipse cx="32" cy="43" rx="11" ry="4" fill="#145c3c" />
      <path
        d="M20 22c4-5 20-5 24 0"
        stroke="#7fbd9d"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

export function Topbar({ admin = false }: { admin?: boolean }) {
  return (
    <header className="sticky top-0 z-[1200] border-b border-slate-200/80 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link to="/" className="flex min-w-0 items-center gap-3" aria-label="Ir al mapa público">
          <BrandIcon />
          <div className="min-w-0">
            <p className="truncate text-base font-semibold tracking-tight text-slate-900">
              Monitor vial
            </p>
            <p className="truncate text-xs text-slate-500">Pothole Edge · Lima</p>
          </div>
        </Link>

        <nav className="flex items-center gap-2">
          {admin ? (
            <Link
              to="/"
              className="rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              Ver mapa
            </Link>
          ) : (
            <Link
              to="/admin"
              className="rounded-xl bg-brand-600 px-3 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              Acceso admin
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
