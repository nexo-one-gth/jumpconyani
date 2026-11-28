"use client";

/**
 * Botones de días para prender y apagar (turnos y suscripciones).
 * `extra`: días fuera del turno; elegidos se ven con borde punteado.
 */
export default function ChipsDias({
  opciones,
  elegidos,
  onCambiar,
  extra = false,
}: {
  opciones: readonly { clave: string; etiqueta: string }[];
  elegidos: string[];
  onCambiar: (dias: string[]) => void;
  extra?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {opciones.map((dia) => {
        const activo = elegidos.includes(dia.clave);
        return (
          <button
            key={dia.clave}
            type="button"
            onClick={() => onCambiar(activo ? elegidos.filter((d) => d !== dia.clave) : [...elegidos, dia.clave])}
            aria-pressed={activo}
            title={extra ? `${dia.etiqueta} (día extra)` : dia.etiqueta}
            className={[
              "flex h-11 min-w-11 items-center justify-center rounded-full px-3 text-sm font-medium",
              activo
                ? extra
                  ? "border-2 border-dashed border-marca-negro font-semibold text-marca-negro"
                  : "bg-marca-rosa font-semibold text-marca-negro"
                : "border border-zinc-300 text-zinc-500",
            ].join(" ")}
          >
            {dia.etiqueta.slice(0, 3)}
            {extra && <span className="sr-only"> (día extra)</span>}
          </button>
        );
      })}
    </div>
  );
}
