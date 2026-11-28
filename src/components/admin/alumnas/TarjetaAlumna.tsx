"use client";

import { useState } from "react";
import {
  calcularEstado,
  deudaExtras,
  diasCortos,
  estadoSuscripcion,
  formatearFechaCorta,
  formatearPesos,
  linkWhatsappAlumna,
  mensajeRecordatorio,
  necesitaCobro,
  suscripcionesACobrar,
  type Alumna,
  type Pago,
  type Suscripcion,
} from "@/lib/alumnas";
import { etiquetaTurno, type Turno } from "@/lib/turnos";
import { nombreMesCorto } from "@/lib/meses";
import type { Extra } from "@/lib/extras";
import InsigniaEstado from "./InsigniaEstado";
import SeccionExtras from "./SeccionExtras";
import type { DestinoCobro } from "./FormularioPago";

/**
 * Una alumna en la lista. Dentro de un turno muestra el estado de ESA cuota
 * en el mes que se mira (más lo que deba de meses anteriores de ese turno) y,
 * si debe extras, una etiqueta aparte.
 * Tocando el nombre se abre la ficha: WhatsApp, turnos, extras, pagos,
 * editar y dar de baja. El botón "Cobrar" queda siempre a la vista (relleno solo
 * si hay algo pendiente; si está al día queda con contorno, para pagos adelantados).
 */
export default function TarjetaAlumna({
  alumna,
  suscripcion,
  periodo,
  turnosPorId,
  ocupado,
  onCobrar,
  onQuitarCuota,
  onEditar,
  onDarDeBaja,
  onReactivar,
  onAnularPago,
  onAgregarExtra,
  onEditarExtra,
}: {
  alumna: Alumna;
  suscripcion?: Suscripcion; // cuando se muestra dentro de un turno
  periodo: string; // mes que se está mirando
  turnosPorId: Map<string, Turno>;
  ocupado: boolean;
  onCobrar: (destino?: DestinoCobro) => void;
  onQuitarCuota: (cuotaId: string, detalle: string) => void;
  onEditar: () => void;
  onDarDeBaja: () => void;
  onReactivar: () => void;
  onAnularPago: (pagoId: string) => void;
  onAgregarExtra: () => void;
  onEditarExtra: (extra: Extra) => void;
}) {
  const [abierta, setAbierta] = useState(false);
  const estadoGeneral = calcularEstado(alumna, periodo);
  const estadoFila = suscripcion ? estadoSuscripcion(suscripcion, periodo) : estadoGeneral;
  const deuda = deudaExtras(alumna);
  const debe = necesitaCobro(estadoGeneral.tipo);
  // El botón se destaca solo si en esta fila hay algo para cobrar (o es libre: paga cada clase).
  const cobroPendiente = suscripcion
    ? necesitaCobro(estadoFila.tipo) || deuda > 0
    : debe || estadoGeneral.tipo === "libre";
  const linkWhatsapp = linkWhatsappAlumna(
    alumna,
    debe ? mensajeRecordatorio(alumna, turnosPorId, periodo) : `Hola ${alumna.nombre.split(" ")[0]}!`
  );

  function describirPago(pago: Pago): string {
    if (pago.extraId) return alumna.extras.find((e) => e.id === pago.extraId)?.concepto ?? "Extra";
    if (pago.cuotaId) {
      const s = alumna.suscripciones.find((x) => x.cuotas.some((c) => c.id === pago.cuotaId));
      const cuota = s?.cuotas.find((c) => c.id === pago.cuotaId);
      const turno = s ? turnosPorId.get(s.turnoId) : undefined;
      return `Cuota${cuota ? " " + nombreMesCorto(cuota.periodo) : ""}${turno ? " · " + etiquetaTurno(turno) : ""}`;
    }
    return "Clase suelta";
  }

  return (
    <li className="border-b border-zinc-100 last:border-b-0">
      <div className="flex items-center gap-2 py-2">
        <button
          type="button"
          onClick={() => setAbierta((a) => !a)}
          aria-expanded={abierta}
          className="flex min-h-11 min-w-0 flex-1 flex-col items-start justify-center text-left"
        >
          <span className="truncate text-base font-medium text-marca-negro">
            {alumna.nombre}
            {!alumna.activa && <span className="ml-1 text-xs font-normal text-zinc-400">(baja)</span>}
          </span>
          <span className="flex flex-wrap items-center gap-1">
            {alumna.activa && <InsigniaEstado estado={estadoFila} />}
            {alumna.activa && suscripcion && deuda > 0 && (
              <InsigniaEstado estado={{ tipo: "debe_extras", texto: `Extras ${formatearPesos(deuda)}` }} />
            )}
            {suscripcion && suscripcion.dias.length > 0 && (
              <span className="text-xs text-zinc-500">{diasCortos(suscripcion.dias)}</span>
            )}
            {!alumna.activa && alumna.motivoBaja && <span className="text-xs text-zinc-500">{alumna.motivoBaja}</span>}
          </span>
        </button>
        {alumna.activa && (
          <button
            type="button"
            onClick={() => onCobrar(suscripcion ? { tipo: "cuota", suscripcionId: suscripcion.id } : undefined)}
            disabled={ocupado}
            className={[
              "flex h-11 shrink-0 items-center justify-center rounded-full px-4 text-sm font-semibold disabled:opacity-60",
              cobroPendiente ? "bg-marca-rosa text-marca-negro" : "border border-zinc-300 text-zinc-600",
            ].join(" ")}
          >
            Cobrar
          </button>
        )}
      </div>

      {abierta && (
        <div className="mb-3 flex flex-col gap-4 rounded-2xl bg-zinc-50 p-3 text-sm">
          <div className="flex flex-col gap-1 text-zinc-600">
            <span>{alumna.telefono}</span>
            {alumna.notas && <span>{alumna.notas}</span>}
            {!alumna.activa && (
              <span className="text-zinc-500">Baja{alumna.motivoBaja ? `: ${alumna.motivoBaja}` : " (sin motivo)"}</span>
            )}
          </div>

          {linkWhatsapp && (
            <a
              href={linkWhatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-11 items-center justify-center rounded-full bg-green-600 px-4 text-sm font-semibold text-white"
            >
              {debe ? "Mandar recordatorio por WhatsApp" : "Escribirle por WhatsApp"}
            </a>
          )}

          <div>
            <p className="text-xs font-semibold uppercase text-zinc-500">
              {alumna.modalidad === "libre" ? "Libre" : "Turnos"}
            </p>
            {alumna.modalidad === "libre" ? (
              <p className="mt-1 text-zinc-700">
                Paga por clase{alumna.precioClase > 0 ? `: ${formatearPesos(alumna.precioClase)}` : ""}. No ocupa lugar.
              </p>
            ) : (
              <ul className="mt-1 flex flex-col gap-1">
                {suscripcionesACobrar(alumna, periodo).map((s) => {
                  const turno = turnosPorId.get(s.turnoId);
                  const etiqueta = turno ? etiquetaTurno(turno) : "Turno";
                  // "No viene este mes": solo la cuota del mes que se mira, si todavía no pagó nada.
                  const cuotaDelMes = s.cuotas.find((c) => c.periodo === periodo);
                  const sePuedeQuitar = alumna.activa && cuotaDelMes && cuotaDelMes.pagado === 0;
                  return (
                    <li key={s.id} className="flex flex-col gap-0.5">
                      <span className="flex flex-wrap items-center justify-between gap-1">
                        <span className="text-zinc-700">
                          {etiqueta} · {diasCortos(s.dias)} · {formatearPesos(s.monto)}/mes
                          {!s.activa && <span className="text-zinc-400"> (ya no va)</span>}
                        </span>
                        <InsigniaEstado estado={estadoSuscripcion(s, periodo)} />
                      </span>
                      {sePuedeQuitar && (
                        <button
                          type="button"
                          disabled={ocupado}
                          onClick={() =>
                            onQuitarCuota(cuotaDelMes.id, `la cuota de ${nombreMesCorto(periodo)} de ${etiqueta}`)
                          }
                          className="h-9 self-start text-xs text-zinc-500 underline disabled:opacity-60"
                        >
                          No viene en {nombreMesCorto(periodo)}: no cobrar esta cuota
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <SeccionExtras
            alumna={alumna}
            ocupado={ocupado}
            onAgregar={onAgregarExtra}
            onEditar={onEditarExtra}
            onCobrar={(extra) => onCobrar({ tipo: "extra", extraId: extra.id })}
          />

          <div>
            <p className="text-xs font-semibold uppercase text-zinc-500">Pagos</p>
            {alumna.pagos.length === 0 ? (
              <p className="mt-1 text-zinc-500">Todavía no tiene pagos cargados.</p>
            ) : (
              <ul className="mt-1 flex flex-col">
                {alumna.pagos.slice(0, 8).map((pago) => (
                  <li key={pago.id} className="flex items-center justify-between gap-2">
                    <span className="text-zinc-700">
                      {formatearFechaCorta(pago.fechaPago)} · {formatearPesos(pago.monto)} ·{" "}
                      {pago.medio === "efectivo" ? "Efectivo" : "Transf."}
                      <span className="text-zinc-400"> · {describirPago(pago)}</span>
                    </span>
                    <button
                      type="button"
                      disabled={ocupado}
                      onClick={() => onAnularPago(pago.id)}
                      className="h-11 shrink-0 px-2 text-xs text-zinc-500 underline disabled:opacity-60"
                    >
                      Borrar
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onEditar}
              className="flex h-11 flex-1 items-center justify-center rounded-full border border-zinc-300 bg-white text-sm font-medium text-zinc-700"
            >
              Editar
            </button>
            <button
              type="button"
              disabled={ocupado}
              onClick={alumna.activa ? onDarDeBaja : onReactivar}
              className="flex h-11 flex-1 items-center justify-center rounded-full border border-zinc-300 bg-white text-sm font-medium text-zinc-700 disabled:opacity-60"
            >
              {alumna.activa ? "Dar de baja" : "Reactivar"}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
