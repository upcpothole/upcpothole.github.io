export function Footer() {
  return (
    <footer className="mt-10 border-t border-slate-200/80 bg-white/60">
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-xs leading-relaxed text-slate-500 sm:px-6">
        <p>
          Mapas:{" "}
          <a
            className="font-medium text-slate-700 underline decoration-slate-300 underline-offset-2 hover:text-brand-700"
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
          >
            OpenStreetMap
          </a>{" "}
          · Imágenes satelitales:{" "}
          <a
            className="font-medium text-slate-700 underline decoration-slate-300 underline-offset-2 hover:text-brand-700"
            href="https://www.esri.com/"
            target="_blank"
            rel="noreferrer"
          >
            Esri
          </a>
          . Datos de baches: Pothole Edge.
        </p>
        <p>
          El tamaño mostrado es <strong className="font-semibold text-slate-700">aparente</strong>{" "}
          (relativo al frame de la cámara), no una medida real en centímetros. Las fechas se
          muestran en hora de Lima; el valor UTC está en el tooltip.
        </p>
        <p>Sin fotos: solo metadatos, geometría del bbox y ubicación GPS.</p>
      </div>
    </footer>
  );
}
