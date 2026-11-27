"use client";

/** Botones de días para prender y apagar (turnos y suscripciones). */
export default function ChipsDias({
  opciones,
  elegidos,
  onCambiar,
}: {
  opciones: readonly { clave: string; etiqueta: string }[];
  elegidos: string[];
  onCambiar: (dias: string[]) => void;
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
            aria-label={dia.etiqueta}
            className={[
              "flex h-11 min-w-11 items-center justify-center rounded-full px-3 text-sm font-medium",
              activo ? "bg-marca-rosa font-semibold text-marca-negro" : "border border-zinc-300 text-zinc-500",
            ].join(" ")}
          >
            {dia.etiqueta.slice(0, 3)}
          </button>
        );
      })}
    </div>
  );
}
