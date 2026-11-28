"use client";

import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatearPesos, hoyISO, parsearPesos } from "@/lib/alumnas";
import { borrarEvento, guardarEvento, type Evento } from "@/lib/eventos";
import HojaInferior from "@/components/admin/alumnas/HojaInferior";

const claseCampo = "h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 text-base font-normal";
const claseEtiqueta = "flex min-w-0 flex-col gap-1 text-sm font-medium text-zinc-700";

/**
 * Crear o editar un evento: nombre, dirección, fecha, hora, valor y, si hay,
 * transporte (salida, cupo, valor). `anotadas` y `enTransporte` sirven para
 * avisar qué no se puede cambiar (la base lo valida igual).
 */
export default function FormularioEvento({
  supabase,
  evento,
  anotadas,
  enTransporte,
  onCerrar,
  onListo,
}: {
  supabase: SupabaseClient;
  evento: Evento | null; // null = nuevo
  anotadas: number;
  enTransporte: number;
  onCerrar: () => void;
  onListo: (mensaje: string, borrado?: boolean) => void;
}) {
  const [nombre, setNombre] = useState(evento?.nombre ?? "");
  const [direccion, setDireccion] = useState(evento?.direccion ?? "");
  const [fecha, setFecha] = useState(evento?.fecha ?? "");
  const [hora, setHora] = useState(evento?.hora ?? "");
  const [valor, setValor] = useState(evento ? String(evento.valor) : "");
  const [transporte, setTransporte] = useState(evento?.transporte ?? false);
  const [salida, setSalida] = useState(evento?.transporteSalida ?? "");
  const [cupo, setCupo] = useState(evento?.transporteCupo ? String(evento.transporteCupo) : "");
  const [valorTransporte, setValorTransporte] = useState(evento?.transporteValor != null ? String(evento.transporteValor) : "");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valorNumero = parsearPesos(valor);
  const valorTransporteNumero = parsearPesos(valorTransporte);
  const cupoNumero = parsearPesos(cupo);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!nombre.trim()) return setError("Poné el nombre del evento.");
    if (!direccion.trim()) return setError("Poné la dirección.");
    if (!fecha) return setError("Elegí la fecha.");
    if (valor.trim() === "") return setError("Poné cuánto sale (0 si es gratis).");
    if (transporte) {
      if (cupoNumero < 1) return setError("Poné el cupo del transporte.");
      if (valorTransporte.trim() === "") return setError("Poné cuánto sale el transporte (0 si está incluido).");
      if (cupoNumero < enTransporte) return setError(`Ya hay ${enTransporte} anotadas en el transporte: el cupo no puede ser menor.`);
    } else if (enTransporte > 0) {
      return setError(`Hay ${enTransporte} anotada(s) en el transporte. Sacalas del transporte antes de quitarlo.`);
    }

    setGuardando(true);
    try {
      await guardarEvento(supabase, evento?.id ?? null, {
        nombre,
        direccion,
        fecha,
        hora: hora || null,
        valor: valorNumero,
        transporte,
        transporteSalida: salida,
        transporteCupo: transporte ? cupoNumero : null,
        transporteValor: transporte ? valorTransporteNumero : null,
      });
      onListo(evento ? "Evento actualizado." : `${nombre.trim()} creado.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el evento.");
      setGuardando(false);
    }
  }

  async function borrar() {
    if (!evento || !confirm(`¿Borrar ${evento.nombre}?`)) return;
    setGuardando(true);
    setError(null);
    try {
      await borrarEvento(supabase, evento.id);
      onListo("Evento borrado.", true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo borrar.");
      setGuardando(false);
    }
  }

  return (
    <HojaInferior titulo={evento ? `Editar ${evento.nombre}` : "Nuevo evento"} onCerrar={onCerrar}>
      <form onSubmit={guardar} className="flex flex-col gap-4">
        <label className={claseEtiqueta}>
          Nombre del evento
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="off" placeholder="Masterclass de verano" className={claseCampo} />
        </label>

        <label className={claseEtiqueta}>
          Dirección
          <input value={direccion} onChange={(e) => setDireccion(e.target.value)} autoComplete="off" placeholder="Av. Rivadavia 18000, Morón" className={claseCampo} />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className={claseEtiqueta}>
            Fecha
            <input type="date" value={fecha} min={evento ? undefined : hoyISO()} onChange={(e) => setFecha(e.target.value)} className={claseCampo} />
          </label>
          <label className={claseEtiqueta}>
            Hora
            <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} className={claseCampo} />
          </label>
        </div>

        <label className={claseEtiqueta}>
          Valor
          <input inputMode="numeric" value={valor} onChange={(e) => setValor(e.target.value.replace(/[^\d]/g, ""))} placeholder="10000" className={claseCampo} />
          <span className="text-xs font-normal text-zinc-500">
            {valor.trim() === "" ? "0 si es gratis." : valorNumero > 0 ? formatearPesos(valorNumero) : "Gratis"}
            {evento && anotadas > 0 && " · Las ya anotadas mantienen su monto."}
          </span>
        </label>

        <fieldset className="flex flex-col gap-3 rounded-2xl bg-zinc-50 p-3">
          <legend className="sr-only">Transporte</legend>
          <span className="text-sm font-medium text-zinc-700">¿Hay transporte?</span>
          <div className="flex gap-2">
            {[false, true].map((opcion) => (
              <button
                key={String(opcion)}
                type="button"
                onClick={() => setTransporte(opcion)}
                aria-pressed={transporte === opcion}
                className={[
                  "flex h-11 flex-1 items-center justify-center rounded-full text-sm font-medium",
                  transporte === opcion ? "bg-marca-negro text-white" : "border border-zinc-300 bg-white text-zinc-600",
                ].join(" ")}
              >
                {opcion ? "Sí" : "No"}
              </button>
            ))}
          </div>
          {transporte && (
            <>
              <label className={claseEtiqueta}>
                Salida
                <input value={salida} onChange={(e) => setSalida(e.target.value)} autoComplete="off" placeholder="Plaza de Morón, 12:00" className={claseCampo} />
              </label>
              <div className="grid grid-cols-2 items-start gap-3">
                <label className={claseEtiqueta}>
                  Cupo
                  <input inputMode="numeric" value={cupo} onChange={(e) => setCupo(e.target.value.replace(/[^\d]/g, ""))} placeholder="15" className={claseCampo} />
                  {enTransporte > 0 && <span className="text-xs font-normal text-zinc-500">{enTransporte} ya anotadas</span>}
                </label>
                <label className={claseEtiqueta}>
                  Valor del transporte
                  <input inputMode="numeric" value={valorTransporte} onChange={(e) => setValorTransporte(e.target.value.replace(/[^\d]/g, ""))} placeholder="5000" className={claseCampo} />
                  {valorTransporteNumero > 0 && <span className="text-xs font-normal text-zinc-500">{formatearPesos(valorTransporteNumero)}</span>}
                </label>
              </div>
            </>
          )}
        </fieldset>

        {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-marca-rojo">{error}</p>}

        <button
          type="submit"
          disabled={guardando}
          className="flex h-12 items-center justify-center rounded-full bg-marca-rosa text-base font-semibold text-marca-negro disabled:opacity-60"
        >
          {guardando ? "Guardando…" : evento ? "Guardar cambios" : "Crear evento"}
        </button>

        {evento && anotadas === 0 && (
          <button type="button" onClick={borrar} disabled={guardando} className="h-11 text-sm text-zinc-500 underline">
            Borrar este evento
          </button>
        )}
      </form>
    </HojaInferior>
  );
}
