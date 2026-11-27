"use client";

import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatearPesos, hoyISO, parsearPesos, type MedioPago } from "@/lib/alumnas";
import { borrarExtra, ETIQUETA_TIPO_EXTRA, guardarExtra, registrarPagoExtra, type Extra, type TipoExtra } from "@/lib/extras";
import HojaInferior from "./HojaInferior";

/**
 * Cargar o editar un extra (evento o indumentaria). Al cargarlo se puede
 * anotar en el mismo paso lo que pagó en el momento (lo más común cuando
 * compra un conjunto y lo paga ahí).
 */
export default function FormularioExtra({
  supabase,
  alumnaId,
  nombreAlumna,
  extra,
  onCerrar,
  onListo,
}: {
  supabase: SupabaseClient;
  alumnaId: string;
  nombreAlumna: string;
  extra: Extra | null; // null = nuevo
  onCerrar: () => void;
  onListo: (mensaje: string, esError?: boolean) => void;
}) {
  const [tipo, setTipo] = useState<TipoExtra>(extra?.tipo ?? "indumentaria");
  const [concepto, setConcepto] = useState(extra?.concepto ?? "");
  const [monto, setMonto] = useState(extra ? String(extra.monto) : "");
  const [fecha, setFecha] = useState(extra?.fecha ?? hoyISO());
  const [pagoAhora, setPagoAhora] = useState("");
  const [medio, setMedio] = useState<MedioPago>("efectivo");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const montoNumero = parsearPesos(monto);
  const pagoAhoraNumero = parsearPesos(pagoAhora);

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    if (!concepto.trim()) return setError('Escribí qué es (por ejemplo "Masterclass diciembre" o "Conjunto").');
    if (montoNumero <= 0) return setError("Poné cuánto sale.");
    if (pagoAhoraNumero > montoNumero) return setError("Lo que pagó ahora no puede ser más que el total.");

    setGuardando(true);
    let idExtra: string;
    try {
      idExtra = await guardarExtra(supabase, extra?.id ?? null, alumnaId, { tipo, concepto, monto: montoNumero, fecha });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar el extra.");
      setGuardando(false);
      return;
    }

    if (!extra && pagoAhoraNumero > 0) {
      try {
        await registrarPagoExtra(supabase, idExtra, { monto: pagoAhoraNumero, fechaPago: fecha > hoyISO() ? hoyISO() : fecha, medio });
      } catch (e) {
        // El extra ya quedó guardado: no hay que volver a cargarlo, solo cobrarlo.
        onListo(
          `${concepto.trim()} quedó cargado, pero el pago no se guardó (${e instanceof Error ? e.message : "error"}). Cobralo desde la ficha de ${nombreAlumna}.`,
          true
        );
        return;
      }
    }
    onListo(extra ? "Extra actualizado." : `Extra cargado a ${nombreAlumna}.`);
  }

  async function borrar() {
    if (!extra || !confirm(`¿Borrar "${extra.concepto}"? Usalo solo si lo cargaste por error.`)) return;
    setGuardando(true);
    setError(null);
    try {
      await borrarExtra(supabase, extra.id);
      onListo("Extra borrado.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo borrar.");
      setGuardando(false);
    }
  }

  return (
    <HojaInferior titulo={extra ? "Editar extra" : `Extra para ${nombreAlumna}`} onCerrar={onCerrar}>
      <form onSubmit={guardar} className="flex flex-col gap-4">
        <div className="flex gap-2">
          {(["indumentaria", "evento"] as const).map((opcion) => (
            <button
              key={opcion}
              type="button"
              onClick={() => setTipo(opcion)}
              aria-pressed={tipo === opcion}
              className={[
                "flex h-11 flex-1 items-center justify-center rounded-full text-sm font-medium",
                tipo === opcion ? "bg-marca-negro text-white" : "border border-zinc-300 text-zinc-600",
              ].join(" ")}
            >
              {ETIQUETA_TIPO_EXTRA[opcion]}
            </button>
          ))}
        </div>

        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
          Qué es
          <input
            required
            value={concepto}
            onChange={(e) => setConcepto(e.target.value)}
            autoComplete="off"
            placeholder={tipo === "evento" ? "Masterclass diciembre" : "Conjunto top + calza"}
            className="h-11 rounded-xl border border-zinc-300 px-3 text-base font-normal"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
          Cuánto sale
          <input
            inputMode="numeric"
            value={monto}
            onChange={(e) => setMonto(e.target.value.replace(/[^\d]/g, ""))}
            placeholder="15000"
            className="h-11 rounded-xl border border-zinc-300 px-3 text-base font-normal"
          />
          {extra && extra.pagado > 0 && (
            <span className="text-xs font-normal text-zinc-500">Ya pagó {formatearPesos(extra.pagado)}.</span>
          )}
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
          Fecha
          <input
            type="date"
            required
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            className="h-11 rounded-xl border border-zinc-300 bg-white px-3 text-base font-normal"
          />
        </label>

        {!extra && (
          <div className="flex flex-col gap-2 rounded-2xl bg-zinc-50 p-3">
            <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
              ¿Pagó algo ahora? (opcional)
              <input
                inputMode="numeric"
                value={pagoAhora}
                onChange={(e) => setPagoAhora(e.target.value.replace(/[^\d]/g, ""))}
                placeholder="0"
                className="h-11 rounded-xl border border-zinc-300 bg-white px-3 text-base font-normal"
              />
            </label>
            {montoNumero > 0 && (
              <button
                type="button"
                onClick={() => setPagoAhora(String(montoNumero))}
                className="h-11 self-start text-sm text-zinc-600 underline"
              >
                Pagó todo ({formatearPesos(montoNumero)})
              </button>
            )}
            {pagoAhoraNumero > 0 && (
              <div className="flex gap-2">
                {(["efectivo", "transferencia"] as const).map((opcion) => (
                  <button
                    key={opcion}
                    type="button"
                    onClick={() => setMedio(opcion)}
                    aria-pressed={medio === opcion}
                    className={[
                      "flex h-11 flex-1 items-center justify-center rounded-full text-sm font-medium",
                      medio === opcion ? "bg-marca-negro text-white" : "border border-zinc-300 bg-white text-zinc-600",
                    ].join(" ")}
                  >
                    {opcion === "efectivo" ? "Efectivo" : "Transferencia"}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-marca-rojo">{error}</p>}

        <button
          type="submit"
          disabled={guardando}
          className="flex h-12 items-center justify-center rounded-full bg-marca-rosa text-base font-semibold text-marca-negro disabled:opacity-60"
        >
          {guardando ? "Guardando…" : extra ? "Guardar cambios" : "Cargar extra"}
        </button>

        {extra && extra.pagado === 0 && (
          <button type="button" onClick={borrar} disabled={guardando} className="h-11 text-sm text-zinc-500 underline">
            Borrar este extra
          </button>
        )}
      </form>
    </HojaInferior>
  );
}
