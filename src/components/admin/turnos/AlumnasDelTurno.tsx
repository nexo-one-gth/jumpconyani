"use client";

import { useState } from "react";
import {
  diasCortos,
  estadoSuscripcion,
  formatearPesos,
  linkWhatsappAlumna,
  type Alumna,
  type Suscripcion,
} from "@/lib/alumnas";
import { DIAS_SEMANA } from "@/lib/dias";
import { etiquetaTurno, type Turno } from "@/lib/turnos";
import { nombreMesCorto } from "@/lib/meses";
import HojaInferior from "@/components/admin/alumnas/HojaInferior";
import InsigniaEstado from "@/components/admin/alumnas/InsigniaEstado";

/**
 * Las alumnas de un turno, como la hoja del cuaderno: quién viene, qué días,
 * cuánto paga y cómo está con la cuota del mes que se mira. Se puede filtrar
 * por día para ver quién viene a una clase puntual. Desde acá se edita el turno.
 */
export default function AlumnasDelTurno({
  turno,
  alumnas,
  periodo,
  onCerrar,
  onEditar,
}: {
  turno: Turno;
  alumnas: Alumna[];
  periodo: string;
  onCerrar: () => void;
  onEditar: () => void;
}) {
  const [dia, setDia] = useState<string | null>(null);

  const inscriptas: { alumna: Alumna; suscripcion: Suscripcion }[] = alumnas
    .filter((a) => a.activa && a.modalidad === "mensual")
    .flatMap((alumna) => {
      const suscripcion = alumna.suscripciones.find((s) => s.activa && s.turnoId === turno.id);
      return suscripcion ? [{ alumna, suscripcion }] : [];
    })
    .sort((a, b) => a.alumna.nombre.localeCompare(b.alumna.nombre, "es"));

  // Días del turno y días extra que tenga alguna alumna (también ocupan cupo).
  const diasConClase = DIAS_SEMANA.filter(
    (d) => turno.dias.includes(d.clave) || inscriptas.some((i) => i.suscripcion.dias.includes(d.clave))
  );
  const porDia = (clave: string) => inscriptas.filter((i) => i.suscripcion.dias.includes(clave)).length;
  const visibles = dia ? inscriptas.filter((i) => i.suscripcion.dias.includes(dia)) : inscriptas;

  return (
    <HojaInferior titulo={etiquetaTurno(turno)} onCerrar={onCerrar}>
      <p className="text-sm text-zinc-500">
        {inscriptas.length === 1 ? "1 alumna" : `${inscriptas.length} alumnas`} · cupo {turno.cupo} por clase
        {turno.precio ? ` · ${formatearPesos(turno.precio)} por mes` : ""}
      </p>

      {diasConClase.length > 1 && inscriptas.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Filtrar por día">
          <button
            type="button"
            onClick={() => setDia(null)}
            aria-pressed={dia === null}
            className={`h-11 rounded-full px-3 text-sm font-medium ${dia === null ? "bg-marca-negro text-white" : "border border-zinc-300 text-zinc-600"}`}
          >
            Todas
          </button>
          {diasConClase.map((d) => {
            const cantidad = porDia(d.clave);
            const lleno = cantidad >= turno.cupo;
            const esExtra = !turno.dias.includes(d.clave);
            return (
              <button
                key={d.clave}
                type="button"
                onClick={() => setDia(d.clave)}
                aria-pressed={dia === d.clave}
                className={[
                  "h-11 rounded-full px-3 text-sm font-medium",
                  dia === d.clave
                    ? "bg-marca-negro text-white"
                    : lleno
                      ? "border border-red-200 text-marca-rojo"
                      : esExtra
                        ? "border border-dashed border-zinc-400 text-zinc-600"
                        : "border border-zinc-300 text-zinc-600",
                ].join(" ")}
                title={esExtra ? "Día extra (no es del turno)" : undefined}
              >
                {d.etiqueta.slice(0, 3)} {cantidad}/{turno.cupo}
              </button>
            );
          })}
        </div>
      )}

      {inscriptas.length === 0 ? (
        <p className="mt-4 rounded-xl bg-zinc-50 p-4 text-sm text-zinc-500">
          Todavía no hay alumnas en este turno. Se suman desde Alumnas y cobros.
        </p>
      ) : (
        <ul className="mt-3">
          {visibles.map(({ alumna, suscripcion }) => {
            const whatsapp = linkWhatsappAlumna(alumna, `Hola ${alumna.nombre.split(" ")[0]}!`);
            const extras = suscripcion.dias.filter((d) => !turno.dias.includes(d));
            const vieneTodos = extras.length === 0 && turno.dias.every((d) => suscripcion.dias.includes(d));
            return (
              <li key={alumna.id} className="flex items-center gap-2 border-b border-zinc-100 py-2 last:border-b-0">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-base font-medium text-marca-negro">{alumna.nombre}</span>
                  <span className="text-xs text-zinc-500">
                    {vieneTodos ? "Todos los días" : diasCortos(suscripcion.dias)}
                    {extras.length > 0 && ` (${extras.length === 1 ? "1 día extra" : `${extras.length} días extra`})`} ·{" "}
                    {formatearPesos(suscripcion.monto)}/mes
                  </span>
                  <span>
                    <InsigniaEstado estado={estadoSuscripcion(suscripcion, periodo)} />
                  </span>
                </span>
                {whatsapp && (
                  <a
                    href={whatsapp}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-11 shrink-0 items-center rounded-full border border-zinc-300 px-3 text-sm font-medium text-zinc-700"
                  >
                    WhatsApp
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-3 text-xs text-zinc-500">El estado de cada una es por la cuota de {nombreMesCorto(periodo)}.</p>

      <button
        type="button"
        onClick={onEditar}
        className="mt-4 flex h-12 w-full items-center justify-center rounded-full border border-marca-negro text-base font-semibold text-marca-negro"
      >
        Editar turno (precio, cupo, días)
      </button>
    </HojaInferior>
  );
}
