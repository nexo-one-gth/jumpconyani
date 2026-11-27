"use client";

import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cambiarActiva, type Alumna } from "@/lib/alumnas";
import HojaInferior from "./HojaInferior";

/** Dar de baja a una alumna, con un motivo opcional. Se conserva todo y se puede reactivar. */
export default function FormularioBaja({
  supabase,
  alumna,
  onCerrar,
  onListo,
}: {
  supabase: SupabaseClient;
  alumna: Alumna;
  onCerrar: () => void;
  onListo: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      await cambiarActiva(supabase, alumna.id, false, motivo);
      onListo();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo dar de baja.");
      setGuardando(false);
    }
  }

  return (
    <HojaInferior titulo={`Dar de baja a ${alumna.nombre}`} onCerrar={onCerrar}>
      <form onSubmit={guardar} className="flex flex-col gap-4">
        <p className="text-sm text-zinc-600">
          Libera su lugar en los turnos. Sus pagos quedan guardados y la podés reactivar cuando vuelva.
        </p>
        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
          Por qué (opcional)
          <textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            rows={2}
            placeholder="Cerró el turno de martes y jueves 19:30"
            className="rounded-xl border border-zinc-300 px-3 py-2 text-base font-normal"
          />
        </label>
        {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-marca-rojo">{error}</p>}
        <button
          type="submit"
          disabled={guardando}
          className="flex h-12 items-center justify-center rounded-full bg-marca-negro text-base font-semibold text-white disabled:opacity-60"
        >
          {guardando ? "Guardando…" : "Dar de baja"}
        </button>
      </form>
    </HojaInferior>
  );
}
