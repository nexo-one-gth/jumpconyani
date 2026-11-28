"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { crearClienteSupabase } from "@/lib/supabase/client";
import { NOMBRE_MARCA } from "@/lib/contacto";
import { formatearPesos, obtenerAlumnas, type Alumna } from "@/lib/alumnas";
import {
  anotadasPorEvento,
  esVigente,
  fechaEvento,
  obtenerEventos,
  ocupadosTransporte,
  valorEvento,
  type Anotada,
  type Evento,
} from "@/lib/eventos";
import NavPanel from "@/components/admin/NavPanel";
import FormularioEvento from "@/components/admin/eventos/FormularioEvento";
import AnotadasEvento from "@/components/admin/eventos/AnotadasEvento";

function TarjetaEvento({ evento, anotadas, onVer }: { evento: Evento; anotadas: Anotada[]; onVer: () => void }) {
  const total = anotadas.reduce((suma, a) => suma + a.monto, 0);
  const cobrado = anotadas.reduce((suma, a) => suma + a.pagado, 0);
  const enTransporte = ocupadosTransporte(anotadas);
  const transporteLleno = evento.transporte && enTransporte >= (evento.transporteCupo ?? 0);

  return (
    <li>
      <button type="button" onClick={onVer} className="flex w-full flex-col gap-1 rounded-2xl border border-zinc-200 bg-white/85 p-3 text-left">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-base font-semibold text-marca-negro">{evento.nombre}</span>
          <span className="shrink-0 text-sm font-medium text-zinc-700">{valorEvento(evento.valor)}</span>
        </span>
        <span className="text-sm text-zinc-700">{fechaEvento(evento)}</span>
        <span className="text-sm text-zinc-500">{evento.direccion}</span>
        {evento.transporte && (
          <span className="text-sm text-zinc-500">
            Transporte{" "}
            <span className={transporteLleno ? "font-semibold text-marca-rojo" : "font-medium text-zinc-700"}>
              {enTransporte}/{evento.transporteCupo}
            </span>{" "}
            · {formatearPesos(evento.transporteValor ?? 0)}
            {evento.transporteSalida ? ` · ${evento.transporteSalida}` : ""}
          </span>
        )}
        <span className="mt-1 flex items-baseline justify-between gap-2 border-t border-zinc-100 pt-2 text-sm">
          <span className="text-zinc-600">{anotadas.length === 1 ? "1 anotada" : `${anotadas.length} anotadas`}</span>
          {anotadas.length > 0 && (
            <span className="text-zinc-600">
              {formatearPesos(cobrado)} de {formatearPesos(total)}
              {total > cobrado && <span className="text-marca-rojo"> · falta {formatearPesos(total - cobrado)}</span>}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

/**
 * Eventos internos para cobrar a las alumnas. Se crean acá (nombre, dirección,
 * fecha, hora, valor, transporte) y cada alumna se anota desde su ficha.
 */
export default function PanelEventos() {
  const supabase = useMemo(() => crearClienteSupabase(), []);
  const [eventos, setEventos] = useState<Evento[] | null>(null);
  const [alumnas, setAlumnas] = useState<Alumna[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [viendo, setViendo] = useState<string | null>(null);
  const [editando, setEditando] = useState<Evento | "nuevo" | null>(null);
  const [verPasados, setVerPasados] = useState(false);
  const [claveRecarga, setClaveRecarga] = useState(0);
  const recargar = useCallback(() => setClaveRecarga((c) => c + 1), []);

  useEffect(() => {
    let vigente = true;
    Promise.all([obtenerEventos(supabase), obtenerAlumnas(supabase)])
      .then(([listaEventos, listaAlumnas]) => {
        if (!vigente) return;
        setEventos(listaEventos);
        setAlumnas(listaAlumnas);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!vigente) return;
        setEventos((actual) => actual ?? []);
        setError("No se pudieron cargar los eventos. Revisá la conexión y recargá la página. (" + (e instanceof Error ? e.message : "error") + ")");
      });
    return () => {
      vigente = false;
    };
  }, [supabase, claveRecarga]);

  const anotadas = useMemo(() => anotadasPorEvento(alumnas), [alumnas]);
  const proximos = (eventos ?? []).filter((e) => esVigente(e));
  const pasados = (eventos ?? []).filter((e) => !esVigente(e)).reverse();
  const eventoViendo = eventos?.find((e) => e.id === viendo) ?? null;
  const eventoEditando = editando && editando !== "nuevo" ? editando : null;

  return (
    <main className="mx-auto w-full max-w-2xl min-h-full px-4 pb-28 pt-6">
      <h1 className="font-titulo text-xl uppercase text-marca-negro">Panel de {NOMBRE_MARCA}</h1>
      <p className="text-sm text-zinc-500">Eventos: masterclasses y salidas que se cobran como extra</p>

      <NavPanel actual="eventos" />

      {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-marca-rojo">{error}</p>}
      {aviso && <p className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-700">{aviso}</p>}
      {eventos === null && <p className="mt-6 text-sm text-zinc-500">Cargando…</p>}

      {eventos !== null && (
        <section className="mt-4">
          <h2 className="text-sm font-semibold text-marca-negro">Próximos</h2>
          {proximos.length === 0 ? (
            <p className="mt-2 rounded-xl bg-zinc-50 p-4 text-sm text-zinc-500">
              No hay eventos próximos. Creá uno y después anotá a las alumnas desde su ficha (Agregar extra › Evento).
            </p>
          ) : (
            <ul className="mt-2 flex flex-col gap-3">
              {proximos.map((evento) => (
                <TarjetaEvento key={evento.id} evento={evento} anotadas={anotadas.get(evento.id) ?? []} onVer={() => setViendo(evento.id)} />
              ))}
            </ul>
          )}
        </section>
      )}

      {pasados.length > 0 && (
        <section className="mt-4">
          <button type="button" onClick={() => setVerPasados((v) => !v)} aria-expanded={verPasados} className="h-11 text-sm text-zinc-500 underline">
            {verPasados ? "Ocultar" : "Ver"} eventos pasados ({pasados.length})
          </button>
          {verPasados && (
            <ul className="flex flex-col gap-3">
              {pasados.map((evento) => (
                <TarjetaEvento key={evento.id} evento={evento} anotadas={anotadas.get(evento.id) ?? []} onVer={() => setViendo(evento.id)} />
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
          + Nuevo evento
        </button>
      </div>

      {eventoViendo && (
        <AnotadasEvento
          evento={eventoViendo}
          anotadas={anotadas.get(eventoViendo.id) ?? []}
          onCerrar={() => setViendo(null)}
          onEditar={() => setEditando(eventoViendo)}
        />
      )}

      {editando && (
        <FormularioEvento
          supabase={supabase}
          evento={eventoEditando}
          anotadas={eventoEditando ? (anotadas.get(eventoEditando.id) ?? []).length : 0}
          enTransporte={eventoEditando ? ocupadosTransporte(anotadas.get(eventoEditando.id)) : 0}
          onCerrar={() => setEditando(null)}
          onListo={(mensaje, borrado) => {
            setAviso(mensaje);
            setEditando(null);
            if (borrado) setViendo(null);
            recargar();
          }}
        />
      )}
    </main>
  );
}
