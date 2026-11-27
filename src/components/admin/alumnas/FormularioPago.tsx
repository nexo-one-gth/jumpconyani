"use client";

import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  calcularEstado,
  formatearFechaCorta,
  formatearPesos,
  hoyISO,
  parsearPesos,
  registrarPago,
  sumarDias,
  type Alumna,
  type MedioPago,
} from "@/lib/alumnas";
import HojaInferior from "./HojaInferior";

/**
 * Registrar un pago. Tres casos:
 * - Le queda saldo de la cuota actual → el pago se descuenta de ese saldo.
 * - No debe nada (o no tiene cuotas) → abre una cuota nueva de 30 días.
 *   Si renueva antes de que se le venza, la nueva arranca cuando vence la
 *   anterior (no pierde días); si renueva tarde, arranca el día que paga.
 * - Libre → pago suelto, sin cuota ni vencimiento.
 */
export default function FormularioPago({
  supabase,
  alumna,
  onCerrar,
  onRegistrado,
}: {
  supabase: SupabaseClient;
  alumna: Alumna;
  onCerrar: () => void;
  onRegistrado: () => void;
}) {
  const estado = calcularEstado(alumna);
  const cuotaConSaldo = estado.tipo === "debe_saldo" ? estado.cuotaActual : null;
  const esLibre = alumna.modalidad === "libre";
  const abreCuotaNueva = !esLibre && !cuotaConSaldo;

  const [fechaPago, setFechaPago] = useState(hoyISO());
  const [montoCuota, setMontoCuota] = useState(String(alumna.montoAcordado || ""));
  const [monto, setMonto] = useState(String(cuotaConSaldo ? cuotaConSaldo.saldo : alumna.montoAcordado || ""));
  const [medio, setMedio] = useState<MedioPago>("efectivo");
  const [desdeElegido, setDesdeElegido] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cuotaAnterior = alumna.cuotas[0] ?? null;
  const desdeSugerido = cuotaAnterior && cuotaAnterior.vence >= fechaPago ? cuotaAnterior.vence : fechaPago;
  const vigenteDesde = desdeElegido ?? desdeSugerido;
  const montoNumero = parsearPesos(monto);
  const montoCuotaNumero = parsearPesos(montoCuota);
  const quedaDebiendo = abreCuotaNueva ? montoCuotaNumero - montoNumero : cuotaConSaldo ? cuotaConSaldo.saldo - montoNumero : 0;

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    if (montoNumero <= 0) {
      setError("Poné cuánto pagó.");
      return;
    }
    if (abreCuotaNueva && montoCuotaNumero <= 0) {
      setError("Poné cuánto es la cuota del mes.");
      return;
    }
    if (quedaDebiendo < 0) {
      setError("Pagó más de lo que debía. Revisá el monto.");
      return;
    }
    setGuardando(true);
    try {
      await registrarPago(supabase, alumna.id, {
        monto: montoNumero,
        fechaPago,
        medio,
        vigenteDesde: abreCuotaNueva ? vigenteDesde : null,
        montoCuota: abreCuotaNueva ? montoCuotaNumero : null,
      });
      onRegistrado();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo registrar el pago.");
      setGuardando(false);
    }
  }

  return (
    <HojaInferior titulo={`Cobrar a ${alumna.nombre}`} onCerrar={onCerrar}>
      <form onSubmit={guardar} className="flex flex-col gap-4">
        {cuotaConSaldo && (
          <p className="rounded-xl bg-orange-50 p-3 text-sm text-orange-800">
            Le quedan {formatearPesos(cuotaConSaldo.saldo)} de la cuota que vence el{" "}
            {formatearFechaCorta(cuotaConSaldo.vence)}.
          </p>
        )}
        {esLibre && <p className="rounded-xl bg-zinc-50 p-3 text-sm text-zinc-600">Pago de clase suelta (no vence).</p>}

        {abreCuotaNueva && (
          <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
            Cuota del mes
            <input
              inputMode="numeric"
              value={montoCuota}
              onChange={(e) => {
                const valor = e.target.value.replace(/[^\d]/g, "");
                // Si el monto pagado venía igual a la cuota, lo acompaña.
                if (monto === montoCuota) setMonto(valor);
                setMontoCuota(valor);
              }}
              className="h-11 rounded-xl border border-zinc-300 px-3 text-base font-normal"
            />
          </label>
        )}

        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
          Cuánto pagó
          <input
            inputMode="numeric"
            required
            value={monto}
            onChange={(e) => setMonto(e.target.value.replace(/[^\d]/g, ""))}
            className="h-12 rounded-xl border border-zinc-300 px-3 text-lg font-semibold"
          />
          {quedaDebiendo > 0 && montoNumero > 0 && (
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
                onClick={() => setMedio(opcion)}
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
            onChange={(e) => setFechaPago(e.target.value)}
            className="h-11 rounded-xl border border-zinc-300 bg-white px-3 text-base font-normal"
          />
        </label>

        {abreCuotaNueva && (
          <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
            La cuota corre desde
            <input
              type="date"
              required
              value={vigenteDesde}
              onChange={(e) => setDesdeElegido(e.target.value)}
              className="h-11 rounded-xl border border-zinc-300 bg-white px-3 text-base font-normal"
            />
            <span className="text-xs font-normal text-zinc-500">
              Vence el {formatearFechaCorta(sumarDias(vigenteDesde, 30))} (30 días).
            </span>
          </label>
        )}

        {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-marca-rojo">{error}</p>}

        <button
          type="submit"
          disabled={guardando}
          className="flex h-12 items-center justify-center rounded-full bg-marca-rosa text-base font-semibold text-marca-negro disabled:opacity-60"
        >
          {guardando ? "Guardando…" : `Registrar ${montoNumero > 0 ? formatearPesos(montoNumero) : "pago"}`}
        </button>
      </form>
    </HojaInferior>
  );
}
