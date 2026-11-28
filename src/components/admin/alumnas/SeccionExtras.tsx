"use client";

import { deudaExtras, formatearFechaCorta, formatearPesos, type Alumna } from "@/lib/alumnas";
import { ETIQUETA_TIPO_EXTRA, type Extra } from "@/lib/extras";

/** Extras de la alumna dentro de su ficha: qué debe de eventos e indumentaria, y botón para cargar uno nuevo. */
export default function SeccionExtras({
  alumna,
  ocupado,
  onAgregar,
  onEditar,
  onCobrar,
}: {
  alumna: Alumna;
  ocupado: boolean;
  onAgregar: () => void;
  onEditar: (extra: Extra) => void;
  onCobrar: (extra: Extra) => void;
}) {
  const deuda = deudaExtras(alumna);

  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-semibold uppercase text-zinc-500">Extras</p>
        {deuda > 0 && <span className="text-xs font-semibold text-orange-700">Debe {formatearPesos(deuda)}</span>}
      </div>

      {alumna.extras.length === 0 ? (
        <p className="mt-1 text-zinc-500">Sin eventos ni indumentaria cargados.</p>
      ) : (
        <ul className="mt-1 flex flex-col">
          {alumna.extras.map((extra) => (
            <li key={extra.id} className="flex items-center gap-2 border-b border-zinc-200 last:border-b-0">
              <button
                type="button"
                onClick={() => onEditar(extra)}
                className="flex min-h-11 min-w-0 flex-1 flex-col items-start justify-center py-1 text-left"
              >
                <span className="truncate font-medium text-zinc-800">{extra.concepto}</span>
                <span className="text-xs text-zinc-500">
                  {ETIQUETA_TIPO_EXTRA[extra.tipo]} · {formatearFechaCorta(extra.fecha)}
                  {extra.conTransporte && " · con transporte"}
                  {extra.saldo > 0 && extra.pagado > 0 && ` · pagó ${formatearPesos(extra.pagado)} de ${formatearPesos(extra.monto)}`}
                  {extra.saldo > 0 && extra.pagado === 0 && ` · ${formatearPesos(extra.monto)}`}
                </span>
              </button>
              {extra.saldo > 0 ? (
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => onCobrar(extra)}
                  className="flex h-11 shrink-0 items-center rounded-full bg-orange-50 px-3 text-xs font-semibold text-orange-800 disabled:opacity-60"
                >
                  Cobrar {formatearPesos(extra.saldo)}
                </button>
              ) : (
                <span className="shrink-0 rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700">
                  Pagado {formatearPesos(extra.monto)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {alumna.activa && (
        <button
          type="button"
          onClick={onAgregar}
          className="mt-2 flex h-11 w-full items-center justify-center rounded-full border border-dashed border-zinc-300 bg-white text-sm text-zinc-600"
        >
          + Agregar extra (evento o indumentaria)
        </button>
      )}
    </div>
  );
}
