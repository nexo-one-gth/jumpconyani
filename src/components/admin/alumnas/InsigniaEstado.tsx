import type { EstadoAlumna, TipoEstado } from "@/lib/alumnas";

const ESTILOS: Record<TipoEstado, string> = {
  al_dia: "bg-green-50 text-green-700",
  por_vencer: "bg-amber-50 text-amber-700",
  debe_saldo: "bg-orange-50 text-orange-700",
  vencida: "bg-red-50 text-marca-rojo",
  sin_pagos: "bg-zinc-100 text-zinc-600",
  libre: "bg-marca-rosa/30 text-marca-negro",
};

/** Etiqueta de color con el estado de cobro de una alumna. El texto siempre dice el estado (no depende solo del color). */
export default function InsigniaEstado({ estado }: { estado: EstadoAlumna }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium ${ESTILOS[estado.tipo]}`}>
      {estado.texto}
    </span>
  );
}
