import { Link } from "react-router-dom";
import { Footer } from "../components/Footer";
import { Topbar } from "../components/Topbar";

export default function AdminPage() {
  return (
    <div className="min-h-screen">
      <Topbar admin />
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div className="card p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-700">
            Administración
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Panel del administrador
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            Aquí irán el login JWT, la cola de revisión, la moderación de sugerencias, el
            importador de <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">.db</code> y
            las exportaciones. Se implementa en el Paso 4.
          </p>
          <div className="mt-5">
            <Link to="/" className="btn-primary">
              Volver al mapa público
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
