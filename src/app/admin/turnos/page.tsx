"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { crearClienteSupabase } from "@/lib/supabase/client";
import { NOMBRE_MARCA } from "@/lib/contacto";
import { formatearPesos, obtenerAlumnas, ocupacionTurno, type Alumna } from "@/lib/alumnas";
import { etiquetaTurno, obtenerTurnos, type Turno } from "@/lib/turnos";
import {
  abrirMes,
  capitalizar,
  habilitarTurnoMes,
  nombreMes,
  nombreMesCorto,
  obtenerMeses,
  periodoActual,
  type MesAbierto,
} from "@/lib/meses";
import NavPanel from "@/components/admin/NavPanel";
import SelectorMes from "@/components/admin/SelectorMes";
import Icono from "@/components/admin/Icono";
import FormularioTurno from "@/components/admin/turnos/FormularioTurno";
import AlumnasDelTurno from "@/components/admin/turnos/AlumnasDelTurno";

/** `apagado`: turno que no se da este mes y sin alumnas. Se atenúa con color (no con opacidad) para no perder contraste. */
function DatosTurno({ turno, apagado = false }: { turno: Turno; apagado?: boolean }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className={`text-base font-medium ${apagado ? "text-zinc-500" : "text-marca-negro"}`}>{etiquetaTurno(turno)}</span>
      <span className="text-xs text-zinc-500">
        {turno.precio ? `${formatearPesos(turno.precio)} por mes` : <span className="font-semibold text-orange-700">Sin precio cargado</span>}
      </span>
    </span>
  );
}

/**
 * Un turno en un mes abierto: tocándolo se ven sus alumnas (y desde ahí se
 * edita); el botón de la derecha lo habilita o deshabilita solo en ese mes.
 */
function FilaTurnoMes({
  turno,
  ocupacion,
  seDa,
  ocupado,
  onVer,
  onCambiarSeDa,
}: {
  turno: Turno;
  ocupacion: number;
  seDa: boolean;
  ocupado: boolean;
  onVer: () => void;
  onCambiarSeDa: () => void;
}) {
  return (
    <li className="flex items-center gap-2 border-b border-zinc-100 py-2 last:border-b-0">
      <button
        type="button"
        onClick={onVer}
        className="flex min-h-12 min-w-0 flex-1 items-center justify-between gap-2 text-left"
      >
        <span className="sr-only">Ver alumnas de </span>
        <span className="flex min-w-0 flex-col">
          <DatosTurno turno={turno} apagado={!seDa && ocupacion === 0} />
          {!seDa && ocupacion > 0 && (
            <span className="text-xs font-medium text-amber-700">Tiene alumnas: este mes no se les cobra</span>
          )}
        </span>
        <span
          className={`flex shrink-0 items-center gap-0.5 text-sm font-medium ${ocupacion >= turno.cupo ? "text-marca-rojo" : seDa || ocupacion > 0 ? "text-zinc-600" : "text-zinc-500"}`}
        >
          {ocupacion}/{turno.cupo}
          <Icono nombre="derecha" className="h-4 w-4 text-zinc-400" />
        </span>
      </button>
      <button
        type="button"
        role="switch"
        onClick={onCambiarSeDa}
        disabled={ocupado}
        aria-checked={seDa}
        aria-label={`${etiquetaTurno(turno)} se da este mes`}
        className="flex h-11 shrink-0 items-center gap-2 pl-1 text-xs font-medium text-zinc-600 disabled:opacity-60"
      >
        <span className="whitespace-nowrap">{seDa ? "Se da" : "No se da"}</span>
        <span
          aria-hidden="true"
          className={`relative h-6 w-10 rounded-full transition-colors duration-150 ${seDa ? "bg-marca-negro" : "bg-zinc-300"}`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] duration-150 ${seDa ? "left-[18px]" : "left-0.5"}`}
          />
        </span>
      </button>
    </li>
  );
}

/** Mes sin abrir: Yani elige qué turnos se dan y lo abre (se generan las cuotas). */
function AbrirMes({
  periodo,
  turnos,
  sugeridos,
  ocupado,
  onAbrir,
  onVer,
}: {
  periodo: string;
  turnos: Turno[];
  sugeridos: string[];
  ocupado: boolean;
  onAbrir: (turnoIds: string[]) => void;
  onVer: (turno: Turno) => void;
}) {
  const [elegidos, setElegidos] = useState<string[]>(sugeridos);
  const sinPrecio = turnos.filter((t) => elegidos.includes(t.id) && !t.precio).length;

  function alternar(id: string) {
    setElegidos((actual) => (actual.includes(id) ? actual.filter((x) => x !== id) : [...actual, id]));
  }

  return (
    <section className="mt-4 rounded-2xl border border-zinc-200 bg-white/85 p-3">
      <h2 className="text-sm font-semibold text-marca-negro">¿Qué turnos se dan en {nombreMesCorto(periodo)}?</h2>
      <p className="mt-1 text-xs text-zinc-500">
        Al abrir el mes se le genera la cuota a cada alumna de estos turnos (vence el día 10). Después podés sumar o sacar turnos.
      </p>
      <ul className="mt-2">
        {turnos.map((turno) => (
          <li key={turno.id} className="flex items-center gap-2 border-b border-zinc-100 py-1 last:border-b-0">
            <label className="flex min-h-12 min-w-0 flex-1 items-center gap-3">
              <input
                type="checkbox"
                checked={elegidos.includes(turno.id)}
                onChange={() => alternar(turno.id)}
                className="h-5 w-5 shrink-0"
              />
              <DatosTurno turno={turno} />
            </label>
            <button type="button" onClick={() => onVer(turno)} className="h-11 shrink-0 px-2 text-sm text-marca-rojo underline">
              Ver alumnas
            </button>
          </li>
        ))}
      </ul>
      {sinPrecio > 0 && (
        <p className="mt-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          {sinPrecio === 1 ? "Un turno elegido no tiene precio" : `${sinPrecio} turnos elegidos no tienen precio`}. No frena nada: la
          cuota sale de lo que paga cada alumna, pero conviene cargarlo.
        </p>
      )}
      <button
        type="button"
        disabled={ocupado || elegidos.length === 0}
        onClick={() => onAbrir(elegidos)}
        className="mt-3 flex h-12 w-full items-center justify-center rounded-full bg-marca-rosa text-base font-semibold text-marca-negro disabled:opacity-60"
      >
        {ocupado ? "Abriendo…" : `Abrir ${nombreMesCorto(periodo)}`}
      </button>
    </section>
  );
}

/**
 * Turnos por mes. Cada mes se abre eligiendo qué turnos se dan; en un mes
 * abierto cada turno se puede habilitar o deshabilitar. El precio, el cupo y
 * los días son del turno (valen para todos los meses).
 */
export default function PanelTurnos() {
  const supabase = useMemo(() => crearClienteSupabase(), []);
  const [turnos, setTurnos] = useState<Turno[] | null>(null);
  const [alumnas, setAlumnas] = useState<Alumna[]>([]);
  const [meses, setMeses] = useState<MesAbierto[]>([]);
  const [periodo, setPeriodo] = useState(periodoActual);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [editando, setEditando] = useState<Turno | "nuevo" | null>(null);
  const [viendo, setViendo] = useState<Turno | null>(null);
  const [verInactivos, setVerInactivos] = useState(false);
  const [claveRecarga, setClaveRecarga] = useState(0);
  const recargar = useCallback(() => setClaveRecarga((c) => c + 1), []);

  useEffect(() => {
    let vigente = true;
    Promise.all([obtenerTurnos(supabase), obtenerAlumnas(supabase), obtenerMeses(supabase)])
      .then(([listaTurnos, listaAlumnas, listaMeses]) => {
        if (!vigente) return;
        setTurnos(listaTurnos);
        setAlumnas(listaAlumnas);
        setMeses(listaMeses);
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
  const mesAbierto = meses.find((m) => m.periodo === periodo) ?? null;
  // Para abrir un mes se sugieren los turnos del último mes abierto antes que este (o todos, si no hay).
  const mesAnterior = [...meses].reverse().find((m) => m.periodo < periodo) ?? null;
  const sugeridos = mesAnterior
    ? activos.filter((t) => mesAnterior.turnoIds.includes(t.id)).map((t) => t.id)
    : activos.map((t) => t.id);

  async function ejecutar(accion: () => Promise<string>) {
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      setAviso(await accion());
      recargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo completar la acción.");
    } finally {
      setOcupado(false);
    }
  }

  function alAbrir(turnoIds: string[]) {
    ejecutar(async () => {
      const cuotas = await abrirMes(supabase, periodo, turnoIds);
      return `${capitalizar(nombreMes(periodo))} abierto. ${cuotas === 1 ? "Se generó 1 cuota" : `Se generaron ${cuotas} cuotas`}.`;
    });
  }

  function alCambiarSeDa(turno: Turno, seDa: boolean) {
    const mes = nombreMesCorto(periodo);
    if (seDa && !confirm(`¿${etiquetaTurno(turno)} no se da en ${mes}? Se sacan las cuotas de ${mes} de sus alumnas (si alguna ya pagó, no se puede).`)) {
      return;
    }
    ejecutar(async () => {
      const cuotas = await habilitarTurnoMes(supabase, periodo, turno.id, !seDa);
      if (seDa) return `${etiquetaTurno(turno)} no se da en ${mes}.${cuotas > 0 ? ` Se sacaron ${cuotas} cuota(s).` : ""}`;
      return `${etiquetaTurno(turno)} se da en ${mes}.${cuotas > 0 ? ` Se generaron ${cuotas} cuota(s).` : ""}`;
    });
  }

  return (
    <main className="mx-auto w-full max-w-2xl min-h-full px-4 pb-28 pt-6">
      <h1 className="font-titulo text-xl uppercase text-marca-negro">Panel de {NOMBRE_MARCA}</h1>
      <p className="text-sm text-zinc-500">Turnos: qué se da cada mes, con cupo y precio</p>

      <NavPanel actual="turnos" />

      <SelectorMes
        periodo={periodo}
        onCambiar={(p) => {
          setPeriodo(p);
          setAviso(null);
          setError(null);
        }}
        detalle={mesAbierto ? `Abierto · ${mesAbierto.turnoIds.length} turnos` : "Sin abrir"}
      />

      {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-marca-rojo">{error}</p>}
      {aviso && <p className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-700">{aviso}</p>}

      {turnos === null && <p className="mt-6 text-sm text-zinc-500">Cargando…</p>}

      {turnos !== null && activos.length === 0 && (
        <p className="mt-4 rounded-xl bg-zinc-50 p-4 text-sm text-zinc-500">Todavía no hay turnos. Creá el primero.</p>
      )}

      {turnos !== null && activos.length > 0 && !mesAbierto && (
        <AbrirMes
          key={periodo + sugeridos.join()}
          periodo={periodo}
          turnos={activos}
          sugeridos={sugeridos}
          ocupado={ocupado}
          onAbrir={alAbrir}
          onVer={setViendo}
        />
      )}

      {turnos !== null && mesAbierto && (
        <ul className="mt-4 rounded-2xl border border-zinc-200 bg-white/85 px-3">
          {activos.map((turno) => {
            const seDa = mesAbierto.turnoIds.includes(turno.id);
            return (
              <FilaTurnoMes
                key={turno.id}
                turno={turno}
                ocupacion={ocupacionTurno(turno, alumnas)}
                seDa={seDa}
                ocupado={ocupado}
                onVer={() => setViendo(turno)}
                onCambiarSeDa={() => alCambiarSeDa(turno, seDa)}
              />
            );
          })}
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
            <ul className="rounded-2xl border border-zinc-200 bg-white/85 px-3">
              {inactivos.map((turno) => (
                <li key={turno.id} className="border-b border-zinc-100 last:border-b-0">
                  <button type="button" onClick={() => setEditando(turno)} className="flex min-h-14 w-full items-center py-2 text-left">
                    <DatosTurno turno={turno} />
                  </button>
                </li>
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

      {viendo && (
        <AlumnasDelTurno
          turno={viendo}
          alumnas={alumnas}
          periodo={periodo}
          onCerrar={() => setViendo(null)}
          onEditar={() => {
            setViendo(null);
            setEditando(viendo);
          }}
        />
      )}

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
