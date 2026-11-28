"use client";

import { useEffect, useMemo, useState } from "react";
import { crearClienteSupabase } from "@/lib/supabase/client";
import { NOMBRE_MARCA } from "@/lib/contacto";
import { formatearPesos, obtenerAlumnas, type Alumna } from "@/lib/alumnas";
import { compararTurnos, etiquetaTurno, obtenerTurnos, type Turno } from "@/lib/turnos";
import { capitalizar, nombreMes, obtenerMeses, periodoActual, type MesAbierto } from "@/lib/meses";
import { calcularCierres, type CierreMes } from "@/lib/cierres";
import NavPanel from "@/components/admin/NavPanel";
import Icono from "@/components/admin/Icono";

function Cifra({ titulo, valor, destacado }: { titulo: string; valor: number; destacado?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="text-xs text-zinc-500">{titulo}</span>
      <span className={`truncate text-base font-semibold ${destacado ? "text-marca-rojo" : "text-marca-negro"}`}>
        {formatearPesos(valor)}
      </span>
    </div>
  );
}

/** Barra de avance: cuánto de lo esperado ya se cobró. El porcentaje va escrito al lado (no depende del color). */
function Avance({ cobrado, esperado }: { cobrado: number; esperado: number }) {
  const porcentaje = esperado > 0 ? Math.round((cobrado / esperado) * 100) : 0;
  return (
    <div className="flex items-center gap-2">
      <div
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={porcentaje}
        aria-label="Cobrado sobre lo esperado"
        className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-100"
      >
        <div className="h-full rounded-full bg-marca-negro" style={{ width: `${Math.min(100, porcentaje)}%` }} />
      </div>
      <span className="w-10 shrink-0 text-right text-xs font-medium text-zinc-600">{porcentaje}%</span>
    </div>
  );
}

function TarjetaCierre({ cierre, turnosPorId }: { cierre: CierreMes; turnosPorId: Map<string, Turno> }) {
  const [abierta, setAbierta] = useState(cierre.periodo === periodoActual());
  const enCurso = cierre.periodo === periodoActual();
  // Mismo orden que en Turnos y Alumnas.
  const porTurno = [...cierre.porTurno].sort((a, b) => {
    const ta = turnosPorId.get(a.turnoId);
    const tb = turnosPorId.get(b.turnoId);
    if (!ta || !tb) return ta ? -1 : tb ? 1 : 0;
    return compararTurnos(ta, tb);
  });

  return (
    <li className="rounded-2xl border border-zinc-200 bg-white/85 p-3">
      <button type="button" onClick={() => setAbierta((a) => !a)} aria-expanded={abierta} className="flex w-full flex-col gap-2 text-left">
        <span className="flex flex-col gap-0.5">
          <span className="flex items-center gap-1.5 text-base font-semibold text-marca-negro">
            <Icono nombre="derecha" className={`h-4 w-4 text-zinc-400 transition-transform duration-150 ${abierta ? "rotate-90" : ""}`} />
            {capitalizar(nombreMes(cierre.periodo))}
          </span>
          <span className="pl-[22px] text-xs text-zinc-500">
            {[
              enCurso ? "En curso" : !cierre.abierto ? "Sin abrir" : null,
              cierre.cuotas > 0 ? `${cierre.pagas}/${cierre.cuotas} cuotas pagas` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
        {cierre.cuotas > 0 ? (
          <>
            <span className="grid grid-cols-3 gap-2">
              <Cifra titulo="Esperado" valor={cierre.esperado} />
              <Cifra titulo="Cobrado" valor={cierre.cobrado} />
              <Cifra titulo="Falta" valor={cierre.pendiente} destacado={cierre.pendiente > 0} />
            </span>
            <Avance cobrado={cierre.cobrado} esperado={cierre.esperado} />
          </>
        ) : (
          <span className="text-sm text-zinc-500">Sin cuotas este mes.</span>
        )}
      </button>

      {abierta && (
        <div className="mt-3 flex flex-col gap-4 border-t border-zinc-100 pt-3 text-sm">
          <div>
            <p className="text-xs font-semibold uppercase text-zinc-500">Entró en el mes</p>
            <p className="mt-0.5 text-xs text-zinc-500">Todo lo cobrado con fecha de este mes, sea de la cuota que sea.</p>
            <p className="mt-2 flex justify-between font-semibold text-marca-negro">
              <span>Total</span>
              <span>{formatearPesos(cierre.caja.total)}</span>
            </p>
            <div className="mt-3 grid items-start gap-3 text-zinc-700 sm:grid-cols-2 sm:gap-6">
              <dl className="grid grid-cols-[1fr_auto] content-start gap-x-2 gap-y-1">
                <dt className="col-span-2 text-xs text-zinc-500">Cómo pagaron</dt>
                <dt>Efectivo</dt>
                <dd className="text-right">{formatearPesos(cierre.caja.efectivo)}</dd>
                <dt>Transferencia</dt>
                <dd className="text-right">{formatearPesos(cierre.caja.transferencia)}</dd>
              </dl>
              <dl className="grid grid-cols-[1fr_auto] content-start gap-x-2 gap-y-1">
                <dt className="col-span-2 text-xs text-zinc-500">Qué pagaron</dt>
                <dt>Cuotas</dt>
                <dd className="text-right">{formatearPesos(cierre.caja.cuotas)}</dd>
                <dt>Clases</dt>
                <dd className="text-right">{formatearPesos(cierre.caja.clases)}</dd>
                <dt>Extras</dt>
                <dd className="text-right">{formatearPesos(cierre.caja.extras)}</dd>
              </dl>
            </div>
          </div>

          {porTurno.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase text-zinc-500">Cuotas por turno</p>
              <ul className="mt-2 flex flex-col gap-3">
                {porTurno.map((t) => {
                  const turno = turnosPorId.get(t.turnoId);
                  return (
                    <li key={t.turnoId} className="flex flex-col gap-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="font-medium text-marca-negro">{turno ? etiquetaTurno(turno) : "Turno"}</span>
                        <span className="text-xs text-zinc-500">
                          {t.pagas}/{t.cuotas} pagas · {formatearPesos(t.cobrado)} de {formatearPesos(t.esperado)}
                        </span>
                      </span>
                      <Avance cobrado={t.cobrado} esperado={t.esperado} />
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {cierre.deudoras.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase text-zinc-500">Deben de este mes ({cierre.deudoras.length})</p>
              <ul className="mt-1 flex flex-col">
                {cierre.deudoras.map((d) => (
                  <li key={d.alumnaId} className="flex justify-between gap-2 py-0.5 text-zinc-700">
                    <span className="truncate">{d.nombre}</span>
                    <span className="shrink-0 font-medium text-marca-rojo">{formatearPesos(d.saldo)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/** Tablero de cierres: cómo cerró (o va cerrando) cada mes. */
export default function PanelCierres() {
  const supabase = useMemo(() => crearClienteSupabase(), []);
  const [alumnas, setAlumnas] = useState<Alumna[] | null>(null);
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [meses, setMeses] = useState<MesAbierto[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    Promise.all([obtenerAlumnas(supabase), obtenerTurnos(supabase), obtenerMeses(supabase)])
      .then(([listaAlumnas, listaTurnos, listaMeses]) => {
        if (!vigente) return;
        setAlumnas(listaAlumnas);
        setTurnos(listaTurnos);
        setMeses(listaMeses);
      })
      .catch((e: unknown) => {
        if (!vigente) return;
        setAlumnas([]);
        setError("No se pudieron cargar los cierres. Revisá la conexión y recargá la página. (" + (e instanceof Error ? e.message : "error") + ")");
      });
    return () => {
      vigente = false;
    };
  }, [supabase]);

  const turnosPorId = useMemo(() => new Map(turnos.map((t) => [t.id, t])), [turnos]);
  const cierres = useMemo(() => (alumnas ? calcularCierres(alumnas, meses) : []), [alumnas, meses]);

  return (
    <main className="mx-auto w-full max-w-2xl min-h-full px-4 pb-10 pt-6">
      <h1 className="font-titulo text-xl uppercase text-marca-negro">Panel de {NOMBRE_MARCA}</h1>
      <p className="text-sm text-zinc-500">Cierres: cuánto se esperaba, cuánto entró y quién debe, mes a mes</p>

      <NavPanel actual="cierres" />

      {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-marca-rojo">{error}</p>}
      {alumnas === null && <p className="mt-6 text-sm text-zinc-500">Cargando…</p>}
      {alumnas !== null && cierres.length === 0 && !error && (
        <p className="mt-6 rounded-xl bg-zinc-50 p-4 text-sm text-zinc-500">
          Todavía no hay meses abiertos ni pagos. Abrí el primer mes en Turnos.
        </p>
      )}

      <ul className="mt-4 flex flex-col gap-3">
        {cierres.map((cierre) => (
          <TarjetaCierre key={cierre.periodo} cierre={cierre} turnosPorId={turnosPorId} />
        ))}
      </ul>
    </main>
  );
}
