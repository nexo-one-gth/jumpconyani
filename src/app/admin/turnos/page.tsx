"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { crearClienteSupabase } from "@/lib/supabase/client";
import { NOMBRE_MARCA } from "@/lib/contacto";
import { formatearPesos, obtenerAlumnas, ocupacionTurno, type Alumna } from "@/lib/alumnas";
import { etiquetaTurno, obtenerTurnos, type Turno } from "@/lib/turnos";
import NavPanel from "@/components/admin/NavPanel";
import FormularioTurno from "@/components/admin/turnos/FormularioTurno";

function FilaTurno({ turno, ocupacion, onEditar }: { turno: Turno; ocupacion: number; onEditar: () => void }) {
  return (
    <li className="border-b border-zinc-100 last:border-b-0">
      <button type="button" onClick={onEditar} className="flex min-h-14 w-full items-center justify-between gap-3 py-2 text-left">
        <span className="flex flex-col">
          <span className="text-base font-medium text-marca-negro">{etiquetaTurno(turno)}</span>
          <span className="text-xs text-zinc-500">
            {turno.precio ? `${formatearPesos(turno.precio)} por mes` : <span className="font-semibold text-orange-700">Sin precio cargado</span>}
          </span>
        </span>
        <span className={`shrink-0 text-sm font-medium ${ocupacion >= turno.cupo ? "text-marca-rojo" : "text-zinc-600"}`}>
          {turno.activo ? `${ocupacion}/${turno.cupo}` : "No se da"}
        </span>
      </button>
    </li>
  );
}

/** Grilla de turnos de cobros: Yani la ajusta mes a mes (cupo, precio, días y horario). */
export default function PanelTurnos() {
  const supabase = useMemo(() => crearClienteSupabase(), []);
  const [turnos, setTurnos] = useState<Turno[] | null>(null);
  const [alumnas, setAlumnas] = useState<Alumna[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [editando, setEditando] = useState<Turno | "nuevo" | null>(null);
  const [verInactivos, setVerInactivos] = useState(false);
  const [claveRecarga, setClaveRecarga] = useState(0);
  const recargar = useCallback(() => setClaveRecarga((c) => c + 1), []);

  useEffect(() => {
    let vigente = true;
    Promise.all([obtenerTurnos(supabase), obtenerAlumnas(supabase)])
      .then(([listaTurnos, listaAlumnas]) => {
        if (!vigente) return;
        setTurnos(listaTurnos);
        setAlumnas(listaAlumnas);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!vigente) return;
        setTurnos((actual) => actual ?? []);
        setError("No se pudieron cargar los turnos. Revisá la conexión y recargá la página. (" + (e instanceof Error ? e.message : "error") + ")");
      });
    return () => {
      vigente = false;
    };
  }, [supabase, claveRecarga]);

  const activos = (turnos ?? []).filter((t) => t.activo);
  const inactivos = (turnos ?? []).filter((t) => !t.activo);
  const sinPrecio = activos.filter((t) => !t.precio).length;

  return (
    <main className="min-h-full px-4 pb-28 pt-6">
      <h1 className="font-titulo text-xl uppercase text-marca-negro">Panel de {NOMBRE_MARCA}</h1>
      <p className="text-sm text-zinc-500">Turnos: la grilla con cupo y precio</p>

      <NavPanel actual="turnos" />

      {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-marca-rojo">{error}</p>}
      {aviso && <p className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-700">{aviso}</p>}
      {sinPrecio > 0 && (
        <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          {sinPrecio === 1 ? "Hay 1 turno sin precio" : `Hay ${sinPrecio} turnos sin precio`}. Tocalo para cargarlo: es lo que se
          precarga al sumar una alumna.
        </p>
      )}

      {turnos === null && <p className="mt-6 text-sm text-zinc-500">Cargando…</p>}

      {turnos !== null && (
        <ul className="mt-4 rounded-2xl border border-zinc-200 px-3">
          {activos.length === 0 && <li className="py-3 text-sm text-zinc-500">Todavía no hay turnos. Creá el primero.</li>}
          {activos.map((turno) => (
            <FilaTurno key={turno.id} turno={turno} ocupacion={ocupacionTurno(turno, alumnas)} onEditar={() => setEditando(turno)} />
          ))}
        </ul>
      )}

      {inactivos.length > 0 && (
        <section className="mt-4">
          <button
            type="button"
            onClick={() => setVerInactivos((v) => !v)}
            aria-expanded={verInactivos}
            className="h-11 text-sm text-zinc-500 underline"
          >
            {verInactivos ? "Ocultar" : "Ver"} turnos que ya no se dan ({inactivos.length})
          </button>
          {verInactivos && (
            <ul className="rounded-2xl border border-zinc-200 px-3">
              {inactivos.map((turno) => (
                <FilaTurno key={turno.id} turno={turno} ocupacion={0} onEditar={() => setEditando(turno)} />
              ))}
            </ul>
          )}
        </section>
      )}

      <div className="fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-white via-white to-transparent px-4 pb-4 pt-6">
        <button
          type="button"
          onClick={() => setEditando("nuevo")}
          className="mx-auto flex h-12 w-full max-w-lg items-center justify-center rounded-full bg-marca-negro text-base font-semibold text-white"
        >
          + Nuevo turno
        </button>
      </div>

      {editando && (
        <FormularioTurno
          supabase={supabase}
          turno={editando === "nuevo" ? null : editando}
          alumnas={alumnas}
          onCerrar={() => setEditando(null)}
          onGuardado={(mensaje) => {
            setAviso(mensaje);
            setEditando(null);
            recargar();
          }}
        />
      )}
    </main>
  );
}
