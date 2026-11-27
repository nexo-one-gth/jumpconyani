"use client";

import { useState } from "react";
import {
  calcularEstado,
  formatearFechaCorta,
  formatearPesos,
  linkWhatsappAlumna,
  mensajeRecordatorio,
  type Alumna,
} from "@/lib/alumnas";
import InsigniaEstado from "./InsigniaEstado";

/**
 * Una alumna dentro de un turno. Tocando el nombre se abre la ficha
 * (teléfono, WhatsApp, historial de pagos, editar, dar de baja). El botón
 * "Cobrar" queda siempre a la vista.
 */
export default function TarjetaAlumna({
  alumna,
  detalleDias,
  ocupado,
  onCobrar,
  onEditar,
  onCambiarActiva,
  onAnularPago,
}: {
  alumna: Alumna;
  detalleDias?: string;
  ocupado: boolean;
  onCobrar: () => void;
  onEditar: () => void;
  onCambiarActiva: (activa: boolean) => void;
  onAnularPago: (pagoId: string) => void;
}) {
  const [abierta, setAbierta] = useState(false);
  const estado = calcularEstado(alumna);
  const debe = ["debe_saldo", "vencida", "sin_pagos", "por_vencer"].includes(estado.tipo);
  const linkWhatsapp = linkWhatsappAlumna(
    alumna,
    debe ? mensajeRecordatorio(alumna, estado) : `Hola ${alumna.nombre.split(" ")[0]}!`
  );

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
            <InsigniaEstado estado={estado} />
            {detalleDias && <span className="text-xs text-zinc-500">{detalleDias}</span>}
          </span>
        </button>
        {alumna.activa && (
          <button
            type="button"
            onClick={onCobrar}
            disabled={ocupado}
            className="flex h-11 shrink-0 items-center justify-center rounded-full bg-marca-rosa px-4 text-sm font-semibold text-marca-negro disabled:opacity-60"
          >
            Cobrar
          </button>
        )}
      </div>

      {abierta && (
        <div className="mb-3 flex flex-col gap-3 rounded-2xl bg-zinc-50 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-zinc-600">
            <span>{alumna.telefono || "Sin celular cargado"}</span>
            <span>
              {alumna.modalidad === "libre" ? "Por clase" : "Por mes"}: {formatearPesos(alumna.montoAcordado)}
            </span>
          </div>
          {alumna.notas && <p className="text-zinc-600">{alumna.notas}</p>}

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
            <p className="text-xs font-semibold uppercase text-zinc-500">Pagos</p>
            {alumna.pagos.length === 0 ? (
              <p className="mt-1 text-zinc-500">Todavía no tiene pagos cargados.</p>
            ) : (
              <ul className="mt-1 flex flex-col">
                {alumna.pagos.slice(0, 6).map((pago) => {
                  const cuota = alumna.cuotas.find((c) => c.id === pago.cuotaId);
                  return (
                    <li key={pago.id} className="flex items-center justify-between gap-2">
                      <span className="text-zinc-700">
                        {formatearFechaCorta(pago.fechaPago)} · {formatearPesos(pago.monto)} ·{" "}
                        {pago.medio === "efectivo" ? "Efectivo" : "Transf."}
                        {cuota && (
                          <span className="text-zinc-400">
                            {" "}
                            (cuota {formatearFechaCorta(cuota.vigenteDesde)}–{formatearFechaCorta(cuota.vence)})
                          </span>
                        )}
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
                  );
                })}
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
              onClick={() => onCambiarActiva(!alumna.activa)}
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
