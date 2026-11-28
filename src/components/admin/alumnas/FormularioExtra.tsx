"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatearPesos, hoyISO, parsearPesos, type MedioPago } from "@/lib/alumnas";
import {
  borrarExtra,
  ETIQUETA_TIPO_EXTRA,
  guardarExtra,
  guardarExtraEvento,
  registrarPagoExtra,
  type Extra,
  type TipoExtra,
} from "@/lib/extras";
import { esVigente, fechaEvento, valorEvento, type Evento } from "@/lib/eventos";
import HojaInferior from "./HojaInferior";

function totalEvento(evento: Evento, conTransporte: boolean): number {
  return evento.valor + (conTransporte ? (evento.transporteValor ?? 0) : 0);
}

/**
 * Cargar o editar un extra.
 * - Evento: se elige uno de los eventos vigentes (pantalla Eventos). Si tiene
 *   transporte, se marca si va (suma su valor y ocupa un lugar del cupo). El
 *   total se calcula solo y se puede ajustar.
 * - Indumentaria: concepto, monto y fecha a mano.
 * Al cargarlo se puede anotar en el mismo paso lo que pagó en el momento.
 */
export default function FormularioExtra({
  supabase,
  alumnaId,
  nombreAlumna,
  extra,
  eventos,
  ocupadosTransporte,
  eventosDeLaAlumna,
  onCerrar,
  onListo,
}: {
  supabase: SupabaseClient;
  alumnaId: string;
  nombreAlumna: string;
  extra: Extra | null; // null = nuevo
  eventos: Evento[];
  /** Lugares ocupados del transporte por evento (de todas las alumnas). */
  ocupadosTransporte: Map<string, number>;
  /** Eventos a los que esta alumna ya está anotada. */
  eventosDeLaAlumna: Set<string>;
  onCerrar: () => void;
  onListo: (mensaje: string, esError?: boolean) => void;
}) {
  const eventoDelExtra = extra?.eventoId ? (eventos.find((e) => e.id === extra.eventoId) ?? null) : null;
  // Extras de evento cargados antes de vincularlos a la pantalla Eventos: se editan como texto libre.
  const eventoSuelto = extra !== null && extra.tipo === "evento" && !extra.eventoId;

  const [tipo, setTipo] = useState<TipoExtra>(extra?.tipo ?? "evento");
  const [eventoId, setEventoId] = useState<string | null>(extra?.eventoId ?? null);
  const [conTransporte, setConTransporte] = useState(extra?.conTransporte ?? false);
  const [concepto, setConcepto] = useState(extra?.concepto ?? "");
  const [monto, setMonto] = useState(extra ? String(extra.monto) : "");
  const [fecha, setFecha] = useState(extra?.fecha ?? hoyISO());
  const [pagoAhora, setPagoAhora] = useState("");
  const [medio, setMedio] = useState<MedioPago>("efectivo");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const vinculado = tipo === "evento" && !eventoSuelto;
  const eventoElegido = eventoDelExtra ?? eventos.find((e) => e.id === eventoId) ?? null;
  const vigentes = eventos.filter((e) => esVigente(e));
  const montoNumero = parsearPesos(monto);
  const pagoAhoraNumero = parsearPesos(pagoAhora);

  // Lugares libres en el transporte para esta alumna (si ya iba, su lugar cuenta como propio).
  function transporteLleno(evento: Evento): boolean {
    if (!evento.transporte) return true;
    const ocupados = ocupadosTransporte.get(evento.id) ?? 0;
    const propio = extra?.eventoId === evento.id && extra.conTransporte ? 1 : 0;
    return ocupados - propio >= (evento.transporteCupo ?? 0);
  }

  function elegirEvento(evento: Evento) {
    setEventoId(evento.id);
    setConTransporte(false);
    setMonto(String(totalEvento(evento, false)));
    setError(null);
  }

  function elegirTransporte(va: boolean) {
    setConTransporte(va);
    if (eventoElegido) setMonto(String(totalEvento(eventoElegido, va)));
  }

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    if (vinculado && !eventoElegido) return setError("Elegí el evento.");
    if (!vinculado && !concepto.trim()) return setError('Escribí qué es (por ejemplo "Conjunto top + calza").');
    if (montoNumero <= 0) return setError(vinculado ? "El total da $0: si es gratis no hace falta cargarlo." : "Poné cuánto sale.");
    if (extra && montoNumero < extra.pagado) return setError(`Ya pagó ${formatearPesos(extra.pagado)}: el monto no puede ser menor.`);
    if (pagoAhoraNumero > montoNumero) return setError("Lo que pagó ahora no puede ser más que el total.");

    setGuardando(true);
    let idExtra: string;
    const nombreExtra = vinculado && eventoElegido ? eventoElegido.nombre : concepto.trim();
    try {
      idExtra =
        vinculado && eventoElegido
          ? await guardarExtraEvento(supabase, extra?.id ?? null, alumnaId, {
              eventoId: eventoElegido.id,
              conTransporte,
              monto: montoNumero,
            })
          : await guardarExtra(supabase, extra?.id ?? null, alumnaId, { tipo, concepto, monto: montoNumero, fecha });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar el extra.");
      setGuardando(false);
      return;
    }

    if (!extra && pagoAhoraNumero > 0) {
      try {
        await registrarPagoExtra(supabase, idExtra, { monto: pagoAhoraNumero, fechaPago: hoyISO(), medio });
      } catch (e) {
        // El extra ya quedó guardado: no hay que volver a cargarlo, solo cobrarlo.
        onListo(
          `${nombreExtra} quedó cargado, pero el pago no se guardó (${e instanceof Error ? e.message : "error"}). Cobralo desde la ficha de ${nombreAlumna}.`,
          true
        );
        return;
      }
    }
    if (extra) onListo("Extra actualizado.");
    else onListo(vinculado ? `${nombreAlumna} quedó anotada a ${nombreExtra}.` : `Extra cargado a ${nombreAlumna}.`);
  }

  async function borrar() {
    if (!extra) return;
    const pregunta = extra.eventoId
      ? `¿Sacar a ${nombreAlumna} de ${extra.concepto}?${extra.conTransporte ? " Se libera su lugar en el transporte." : ""}`
      : `¿Borrar "${extra.concepto}"? Usalo solo si lo cargaste por error.`;
    if (!confirm(pregunta)) return;
    setGuardando(true);
    setError(null);
    try {
      await borrarExtra(supabase, extra.id);
      onListo(extra.eventoId ? `${nombreAlumna} ya no está anotada a ${extra.concepto}.` : "Extra borrado.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo borrar.");
      setGuardando(false);
    }
  }

  const titulo = extra ? (extra.eventoId ? extra.concepto : "Editar extra") : `Extra para ${nombreAlumna}`;

  return (
    <HojaInferior titulo={titulo} onCerrar={onCerrar}>
      <form onSubmit={guardar} className="flex flex-col gap-4">
        {!extra && (
          <div className="flex gap-2">
            {(["evento", "indumentaria"] as const).map((opcion) => (
              <button
                key={opcion}
                type="button"
                onClick={() => {
                  setTipo(opcion);
                  setError(null);
                  if (opcion === "indumentaria") setMonto("");
                  else if (eventoElegido) setMonto(String(totalEvento(eventoElegido, conTransporte)));
                }}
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
        )}

        {vinculado && !extra && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium text-zinc-700">Evento</legend>
            {vigentes.length === 0 ? (
              <p className="rounded-xl bg-zinc-50 p-3 text-sm text-zinc-600">
                No hay eventos próximos. Crealo primero en{" "}
                <Link href="/admin/eventos" className="font-semibold text-marca-negro underline">
                  Eventos
                </Link>
                .
              </p>
            ) : (
              vigentes.map((ev) => {
                const yaAnotada = eventosDeLaAlumna.has(ev.id);
                const elegido = eventoId === ev.id;
                return (
                  <label
                    key={ev.id}
                    className={[
                      "flex items-start gap-3 rounded-2xl border p-3",
                      elegido ? "border-marca-negro" : "border-zinc-200",
                      yaAnotada ? "opacity-50" : "",
                    ].join(" ")}
                  >
                    <input
                      type="radio"
                      name="evento"
                      checked={elegido}
                      disabled={yaAnotada}
                      onChange={() => elegirEvento(ev)}
                      className="mt-1 h-5 w-5 shrink-0"
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="font-semibold text-marca-negro">{ev.nombre}</span>
                        <span className="shrink-0 text-sm text-zinc-700">{valorEvento(ev.valor)}</span>
                      </span>
                      <span className="text-sm text-zinc-600">{fechaEvento(ev)}</span>
                      {ev.transporte && (
                        <span className="text-xs text-zinc-500">
                          Transporte {ocupadosTransporte.get(ev.id) ?? 0}/{ev.transporteCupo} · {formatearPesos(ev.transporteValor ?? 0)}
                        </span>
                      )}
                      {yaAnotada && <span className="text-xs font-medium text-zinc-600">Ya está anotada</span>}
                    </span>
                  </label>
                );
              })
            )}
          </fieldset>
        )}

        {vinculado && extra && eventoElegido && (
          <p className="rounded-xl bg-zinc-50 p-3 text-sm text-zinc-700">
            {fechaEvento(eventoElegido)} · {eventoElegido.direccion}
          </p>
        )}

        {vinculado && eventoElegido?.transporte && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium text-zinc-700">
              ¿Va en el transporte? ({formatearPesos(eventoElegido.transporteValor ?? 0)}
              {eventoElegido.transporteSalida ? `, sale de ${eventoElegido.transporteSalida}` : ""})
            </legend>
            <div className="flex gap-2">
              {[false, true].map((opcion) => {
                const deshabilitado = opcion && transporteLleno(eventoElegido);
                return (
                  <button
                    key={String(opcion)}
                    type="button"
                    disabled={deshabilitado}
                    onClick={() => elegirTransporte(opcion)}
                    aria-pressed={conTransporte === opcion}
                    className={[
                      "flex h-11 flex-1 items-center justify-center rounded-full text-sm font-medium disabled:opacity-50",
                      conTransporte === opcion ? "bg-marca-negro text-white" : "border border-zinc-300 text-zinc-600",
                    ].join(" ")}
                  >
                    {opcion ? (deshabilitado ? "Sí (completo)" : "Sí") : "No"}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        {!vinculado && (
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
        )}

        {(!vinculado || eventoElegido) && (
          <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
            {vinculado ? "Total" : "Cuánto sale"}
            <input
              inputMode="numeric"
              value={monto}
              onChange={(e) => setMonto(e.target.value.replace(/[^\d]/g, ""))}
              placeholder="15000"
              className="h-11 rounded-xl border border-zinc-300 px-3 text-base font-normal"
            />
            <span className="text-xs font-normal text-zinc-500">
              {vinculado && eventoElegido
                ? `${valorEvento(eventoElegido.valor)}${conTransporte ? ` + transporte ${formatearPesos(eventoElegido.transporteValor ?? 0)}` : ""}. Si le hacés un precio especial, cambialo acá.`
                : null}
              {extra && extra.pagado > 0 && ` Ya pagó ${formatearPesos(extra.pagado)}.`}
            </span>
          </label>
        )}

        {!vinculado && (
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
        )}

        {!extra && (!vinculado || eventoElegido) && (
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
          disabled={guardando || (vinculado && !eventoElegido)}
          className="flex h-12 items-center justify-center rounded-full bg-marca-rosa text-base font-semibold text-marca-negro disabled:opacity-60"
        >
          {guardando ? "Guardando…" : extra ? "Guardar cambios" : vinculado ? "Anotarla" : "Cargar extra"}
        </button>

        {extra && extra.pagado === 0 && (
          <button type="button" onClick={borrar} disabled={guardando} className="h-11 text-sm text-zinc-500 underline">
            {extra.eventoId ? "Sacarla del evento" : "Borrar este extra"}
          </button>
        )}
      </form>
    </HojaInferior>
  );
}
