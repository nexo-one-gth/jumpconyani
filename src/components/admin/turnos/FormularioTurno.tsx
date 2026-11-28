"use client";

import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatearPesos, parsearPesos, type Alumna } from "@/lib/alumnas";
import { CUPO_SUGERIDO, DIAS_TURNO, etiquetaTurno, guardarTurno, type Turno } from "@/lib/turnos";
import ChipsDias from "@/components/admin/ChipsDias";
import HojaInferior from "@/components/admin/alumnas/HojaInferior";

/**
 * Crear o editar un turno: días, horario, cupo y precio. Si se cambia el
 * precio de un turno que ya tiene alumnas, ofrece actualizarles el monto
 * (cambian sus cuotas sin pagar desde el mes en curso; solo a las que pagaban
 * el precio anterior). Qué turnos se dan cada mes se elige en la lista, no acá.
 */
export default function FormularioTurno({
  supabase,
  turno,
  alumnas,
  onCerrar,
  onGuardado,
}: {
  supabase: SupabaseClient;
  turno: Turno | null; // null = nuevo
  alumnas: Alumna[];
  onCerrar: () => void;
  onGuardado: (mensaje: string) => void;
}) {
  const [nombre, setNombre] = useState(turno?.nombre ?? "");
  const [dias, setDias] = useState<string[]>(turno?.dias ?? []);
  const [horario, setHorario] = useState(turno?.horario ?? "");
  const [cupo, setCupo] = useState(String(turno?.cupo ?? CUPO_SUGERIDO));
  const [precio, setPrecio] = useState(turno?.precio ? String(turno.precio) : "");
  const [activo, setActivo] = useState(turno?.activo ?? true);
  const [actualizarMontos, setActualizarMontos] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const precioNumero = parsearPesos(precio);
  const cambiaPrecio = !!turno?.precio && precioNumero > 0 && precioNumero !== turno.precio;
  // Mismo criterio que la base: suscripciones activas del turno que pagan el precio anterior.
  const alumnasConPrecioAnterior = turno
    ? alumnas.filter((a) => a.suscripciones.some((s) => s.activa && s.turnoId === turno.id && s.monto === turno.precio))
    : [];

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    if (dias.length === 0) return setError("Elegí qué días se da el turno.");
    if (!/^\d{2}:\d{2}$/.test(horario)) return setError("Poné el horario, por ejemplo 19:30.");
    const cupoNumero = Number(cupo);
    if (!Number.isInteger(cupoNumero) || cupoNumero < 1 || cupoNumero > 50) {
      return setError("El cupo tiene que ser un número entre 1 y 50.");
    }

    setGuardando(true);
    try {
      await guardarTurno(
        supabase,
        turno?.id ?? null,
        { nombre, dias, horario, cupo: cupoNumero, precio: precioNumero > 0 ? precioNumero : null, activo },
        cambiaPrecio && actualizarMontos
      );
      const etiqueta = etiquetaTurno({ nombre, dias, horario });
      onGuardado(turno ? `${etiqueta} actualizado.` : `${etiqueta} creado.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar el turno.");
      setGuardando(false);
    }
  }

  return (
    <HojaInferior titulo={turno ? `Editar ${etiquetaTurno(turno)}` : "Nuevo turno"} onCerrar={onCerrar}>
      <form onSubmit={guardar} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium text-zinc-700">Días</span>
          <ChipsDias opciones={DIAS_TURNO} elegidos={dias} onCambiar={setDias} />
        </div>

        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
          Horario
          <input
            type="time"
            required
            value={horario}
            onChange={(e) => setHorario(e.target.value)}
            className="h-11 rounded-xl border border-zinc-300 bg-white px-3 text-base font-normal"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
          Nombre (opcional)
          <input
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            autoComplete="off"
            placeholder="Kids"
            className="h-11 rounded-xl border border-zinc-300 px-3 text-base font-normal"
          />
          <span className="text-xs font-normal text-zinc-500">Para distinguirlo, como los de chicos.</span>
        </label>

        <div className="grid grid-cols-[1fr_2fr] items-start gap-3">
          <label className="flex min-w-0 flex-col gap-1 text-sm font-medium text-zinc-700">
            Cupo
            <input
              inputMode="numeric"
              required
              value={cupo}
              onChange={(e) => setCupo(e.target.value.replace(/[^\d]/g, ""))}
              className="h-11 w-full rounded-xl border border-zinc-300 px-3 text-base font-normal"
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-sm font-medium text-zinc-700">
            Precio por mes
            <input
              inputMode="numeric"
              value={precio}
              onChange={(e) => setPrecio(e.target.value.replace(/[^\d]/g, ""))}
              placeholder="Sin precio"
              className="h-11 w-full rounded-xl border border-zinc-300 px-3 text-base font-normal"
            />
            {precioNumero > 0 && <span className="text-xs font-normal text-zinc-500">{formatearPesos(precioNumero)} por mes</span>}
          </label>
        </div>

        {cambiaPrecio && alumnasConPrecioAnterior.length > 0 && (
          <label className="flex items-start gap-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
            <input
              type="checkbox"
              checked={actualizarMontos}
              onChange={(e) => setActualizarMontos(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0"
            />
            <span>
              Actualizar también a {alumnasConPrecioAnterior.length === 1 ? "la alumna" : `las ${alumnasConPrecioAnterior.length} alumnas`} que
              pagan {formatearPesos(turno!.precio!)}. Cambian sus cuotas sin pagar desde este mes; las que tienen otro precio no cambian.
            </span>
          </label>
        )}

        {turno && (
          <label className="flex min-h-11 items-center gap-3 text-sm text-zinc-700">
            <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} className="h-5 w-5" />
            Sigue en la grilla (si lo apagás sale de todos los meses que vienen; no se pierde nada)
          </label>
        )}

        {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-marca-rojo">{error}</p>}

        <button
          type="submit"
          disabled={guardando}
          className="flex h-12 items-center justify-center rounded-full bg-marca-rosa text-base font-semibold text-marca-negro disabled:opacity-60"
        >
          {guardando ? "Guardando…" : turno ? "Guardar cambios" : "Crear turno"}
        </button>
      </form>
    </HojaInferior>
  );
}
