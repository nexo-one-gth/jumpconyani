"use client";

import Link from "next/link";
import { formatearPesos } from "@/lib/alumnas";
import { fechaEvento, valorEvento, type Anotada, type Evento } from "@/lib/eventos";
import HojaInferior from "@/components/admin/alumnas/HojaInferior";

/**
 * Las anotadas a un evento: quién va, quién va en el transporte y cuánto
 * debe cada una. Para anotar a alguien se usa su ficha (Agregar extra > Evento).
 */
export default function AnotadasEvento({
  evento,
  anotadas,
  onCerrar,
  onEditar,
}: {
  evento: Evento;
  anotadas: Anotada[];
  onCerrar: () => void;
  onEditar: () => void;
}) {
  const enTransporte = anotadas.filter((a) => a.conTransporte).length;
  const total = anotadas.reduce((suma, a) => suma + a.monto, 0);
  const cobrado = anotadas.reduce((suma, a) => suma + a.pagado, 0);

  return (
    <HojaInferior titulo={evento.nombre} onCerrar={onCerrar}>
      <div className="flex flex-col gap-4 text-sm">
        <div className="flex flex-col gap-0.5 text-zinc-600">
          <span className="font-medium text-marca-negro">{fechaEvento(evento)}</span>
          <span>{evento.direccion}</span>
          <span>{valorEvento(evento.valor)}</span>
          {evento.transporte && (
            <span>
              Transporte: {formatearPesos(evento.transporteValor ?? 0)}
              {evento.transporteSalida ? ` · sale de ${evento.transporteSalida}` : ""}
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-2xl bg-zinc-50 p-3">
          <span className="flex flex-col">
            <span className="text-xs text-zinc-500">Anotadas</span>
            <span className="text-base font-semibold text-marca-negro">{anotadas.length}</span>
          </span>
          <span className="flex flex-col">
            <span className="text-xs text-zinc-500">Transporte</span>
            <span className={`text-base font-semibold ${evento.transporte && enTransporte >= (evento.transporteCupo ?? 0) ? "text-marca-rojo" : "text-marca-negro"}`}>
              {evento.transporte ? `${enTransporte}/${evento.transporteCupo}` : "—"}
            </span>
          </span>
          <span className="flex flex-col">
            <span className="text-xs text-zinc-500">Cobrado</span>
            <span className="text-base font-semibold text-marca-negro">{formatearPesos(cobrado)}</span>
            {total > cobrado && <span className="text-xs text-marca-rojo">falta {formatearPesos(total - cobrado)}</span>}
          </span>
        </div>

        {anotadas.length === 0 ? (
          <p className="rounded-xl bg-zinc-50 p-4 text-zinc-500">
            Todavía no hay nadie anotada. Para anotar a una alumna: abrí su ficha en{" "}
            <Link href="/admin/alumnas" className="font-semibold text-marca-negro underline">
              Alumnas
            </Link>{" "}
            › Agregar extra › Evento.
          </p>
        ) : (
          <ul>
            {anotadas.map((a) => (
              <li key={a.extraId} className="flex items-center justify-between gap-2 border-b border-zinc-100 py-2 last:border-b-0">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-base font-medium text-marca-negro">{a.alumna.nombre}</span>
                  <span className="text-xs text-zinc-500">
                    {formatearPesos(a.monto)}
                    {a.conTransporte ? " · con transporte" : ""}
                    {!a.alumna.activa ? " · dada de baja" : ""}
                  </span>
                </span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${a.saldo > 0 ? "bg-red-50 text-marca-rojo" : "bg-green-50 text-green-700"}`}
                >
                  {a.saldo > 0 ? `Debe ${formatearPesos(a.saldo)}` : "Pagó"}
                </span>
              </li>
            ))}
          </ul>
        )}

        <button
          type="button"
          onClick={onEditar}
          className="flex h-12 items-center justify-center rounded-full border border-marca-negro text-base font-semibold text-marca-negro"
        >
          Editar evento
        </button>
      </div>
    </HojaInferior>
  );
}
