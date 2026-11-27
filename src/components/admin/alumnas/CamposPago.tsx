"use client";

import { formatearPesos, hoyISO, parsearPesos, type MedioPago } from "@/lib/alumnas";

/** Monto, medio y fecha: lo que se carga en cualquier cobro (cuota, extra o clase suelta). */
export default function CamposPago({
  monto,
  onMonto,
  medio,
  onMedio,
  fechaPago,
  onFechaPago,
  quedaDebiendo,
  etiquetaMonto = "Cuánto pagó",
}: {
  monto: string;
  onMonto: (valor: string) => void;
  medio: MedioPago;
  onMedio: (medio: MedioPago) => void;
  fechaPago: string;
  onFechaPago: (fecha: string) => void;
  quedaDebiendo: number;
  etiquetaMonto?: string;
}) {
  return (
    <>
      <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
        {etiquetaMonto}
        <input
          inputMode="numeric"
          value={monto}
          onChange={(e) => onMonto(e.target.value.replace(/[^\d]/g, ""))}
          className="h-12 rounded-xl border border-zinc-300 px-3 text-lg font-semibold"
        />
        {quedaDebiendo > 0 && parsearPesos(monto) > 0 && (
          <span className="text-xs font-normal text-orange-700">
            Pago parcial: le van a quedar {formatearPesos(quedaDebiendo)} por pagar.
          </span>
        )}
      </label>

      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium text-zinc-700">Cómo pagó</span>
        <div className="flex gap-2">
          {(["efectivo", "transferencia"] as const).map((opcion) => (
            <button
              key={opcion}
              type="button"
              onClick={() => onMedio(opcion)}
              aria-pressed={medio === opcion}
              className={[
                "flex h-11 flex-1 items-center justify-center rounded-full text-sm font-medium",
                medio === opcion ? "bg-marca-negro text-white" : "border border-zinc-300 text-zinc-600",
              ].join(" ")}
            >
              {opcion === "efectivo" ? "Efectivo" : "Transferencia"}
            </button>
          ))}
        </div>
      </div>

      <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
        Fecha del pago
        <input
          type="date"
          required
          value={fechaPago}
          max={hoyISO()}
          onChange={(e) => onFechaPago(e.target.value)}
          className="h-11 rounded-xl border border-zinc-300 bg-white px-3 text-base font-normal"
        />
      </label>
    </>
  );
}
