import Icono from "@/components/admin/Icono";
import { capitalizar, nombreMes, periodoActual, sumarMeses } from "@/lib/meses";

/** Mes anterior / Diciembre 2026 / mes siguiente — para moverse entre meses en Turnos y Alumnas. */
export default function SelectorMes({
  periodo,
  onCambiar,
  detalle,
}: {
  periodo: string;
  onCambiar: (periodo: string) => void;
  /** Texto chico debajo del mes: "Abierto", "Sin abrir", etc. */
  detalle?: string;
}) {
  const esActual = periodo === periodoActual();
  return (
    <div className="mt-4 flex items-center justify-between gap-2 rounded-2xl bg-zinc-50 px-1 py-1">
      <button
        type="button"
        onClick={() => onCambiar(sumarMeses(periodo, -1))}
        aria-label="Mes anterior"
        className="flex h-11 w-11 items-center justify-center rounded-full text-marca-negro active:bg-zinc-200"
      >
        <Icono nombre="izquierda" />
      </button>
      <div className="flex flex-col items-center">
        <span className="text-base font-semibold text-marca-negro">{capitalizar(nombreMes(periodo))}</span>
        <span className="text-xs text-zinc-500">
          {detalle}
          {!esActual && (
            <>
              {detalle ? " · " : ""}
              <button type="button" onClick={() => onCambiar(periodoActual())} className="font-medium text-marca-rojo underline">
                Ir al mes actual
              </button>
            </>
          )}
        </span>
      </div>
      <button
        type="button"
        onClick={() => onCambiar(sumarMeses(periodo, 1))}
        aria-label="Mes siguiente"
        className="flex h-11 w-11 items-center justify-center rounded-full text-marca-negro active:bg-zinc-200"
      >
        <Icono nombre="derecha" />
      </button>
    </div>
  );
}
