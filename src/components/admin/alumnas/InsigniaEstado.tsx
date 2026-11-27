import type { EstadoCobro, TipoEstado } from "@/lib/alumnas";

const ESTILOS: Record<TipoEstado, string> = {
  al_dia: "bg-green-50 text-green-700",
  por_vencer: "bg-amber-50 text-amber-700",
  debe_saldo: "bg-orange-50 text-orange-700",
  debe_extras: "bg-orange-50 text-orange-700",
  vencida: "bg-red-50 text-marca-rojo",
  sin_pagos: "bg-zinc-100 text-zinc-600",
  sin_cuota: "bg-zinc-100 text-zinc-500",
  libre: "bg-marca-rosa/30 text-marca-negro",
};

/** Etiqueta de color con un estado de cobro. El texto siempre dice el estado (no depende solo del color). */
export default function InsigniaEstado({ estado }: { estado: Pick<EstadoCobro, "tipo" | "texto"> }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium ${ESTILOS[estado.tipo]}`}>
      {estado.texto}
    </span>
  );
}
