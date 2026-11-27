"use client";

import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DIAS_SEMANA } from "@/lib/dias";
import { guardarAlumna, parsearPesos, formatearPesos, type Alumna, type Modalidad } from "@/lib/alumnas";
import HojaInferior from "./HojaInferior";

export interface OpcionPaquete {
  id: string;
  clasesPorSemana: number;
  precio: string;
  horarios: string[];
}

interface BloqueTurno {
  horario: string;
  dias: string[];
}

/** Pasa las inscripciones (una fila por día) a bloques "horario + días" para editarlas. */
function bloquesDesdeInscripciones(alumna: Alumna | null): BloqueTurno[] {
  if (!alumna || alumna.inscripciones.length === 0) return [{ horario: "", dias: [] }];
  const porHorario = new Map<string, string[]>();
  for (const inscripcion of alumna.inscripciones) {
    porHorario.set(inscripcion.horario, [...(porHorario.get(inscripcion.horario) ?? []), inscripcion.dia]);
  }
  return [...porHorario.entries()].sort().map(([horario, dias]) => ({ horario, dias }));
}

function ChipsDias({ elegidos, onCambiar }: { elegidos: string[]; onCambiar: (clave: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {DIAS_SEMANA.slice(0, 6).map((dia) => {
        const activo = elegidos.includes(dia.clave);
        return (
          <button
            key={dia.clave}
            type="button"
            onClick={() => onCambiar(dia.clave)}
            aria-pressed={activo}
            aria-label={dia.etiqueta}
            className={[
              "flex h-11 min-w-11 items-center justify-center rounded-full px-3 text-sm font-medium",
              activo ? "bg-marca-rosa font-semibold text-marca-negro" : "border border-zinc-300 text-zinc-500",
            ].join(" ")}
          >
            {dia.etiqueta.slice(0, 2)}
          </button>
        );
      })}
    </div>
  );
}

function SelectorHorario({
  valor,
  horariosConocidos,
  onCambiar,
}: {
  valor: string;
  horariosConocidos: string[];
  onCambiar: (horario: string) => void;
}) {
  const [otro, setOtro] = useState(valor !== "" && !horariosConocidos.includes(valor));
  return (
    <div className="flex flex-wrap items-center gap-1">
      {horariosConocidos.map((horario) => (
        <button
          key={horario}
          type="button"
          onClick={() => {
            setOtro(false);
            onCambiar(horario);
          }}
          aria-pressed={!otro && valor === horario}
          className={[
            "flex h-11 items-center justify-center rounded-full px-3 text-sm font-medium",
            !otro && valor === horario ? "bg-marca-negro text-white" : "border border-zinc-300 text-zinc-600",
          ].join(" ")}
        >
          {horario}
        </button>
      ))}
      {otro ? (
        <input
          type="time"
          value={valor}
          onChange={(e) => onCambiar(e.target.value)}
          aria-label="Otro horario"
          className="h-11 rounded-lg border border-zinc-300 px-2 text-sm"
        />
      ) : (
        <button
          type="button"
          onClick={() => {
            setOtro(true);
            onCambiar("");
          }}
          className="flex h-11 items-center justify-center rounded-full border border-dashed border-zinc-300 px-3 text-sm text-zinc-500"
        >
          Otro
        </button>
      )}
    </div>
  );
}

export default function FormularioAlumna({
  supabase,
  alumna,
  paquetes,
  onCerrar,
  onGuardada,
}: {
  supabase: SupabaseClient;
  alumna: Alumna | null; // null = alta
  paquetes: OpcionPaquete[];
  onCerrar: () => void;
  onGuardada: () => void;
}) {
  const [nombre, setNombre] = useState(alumna?.nombre ?? "");
  const [telefono, setTelefono] = useState(alumna?.telefono ?? "");
  const [notas, setNotas] = useState(alumna?.notas ?? "");
  const [modalidad, setModalidad] = useState<Modalidad>(alumna?.modalidad ?? "mensual");
  const [paqueteId, setPaqueteId] = useState<string | null>(alumna?.paqueteId ?? null);
  const [monto, setMonto] = useState(alumna ? String(alumna.montoAcordado || "") : "");
  const [bloques, setBloques] = useState<BloqueTurno[]>(() => bloquesDesdeInscripciones(alumna));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Los horarios de los paquetes son los turnos reales; "Otro" cubre cualquier excepción.
  const horariosConocidos = [...new Set(paquetes.flatMap((p) => p.horarios))].sort();

  function elegirPaquete(id: string) {
    setPaqueteId(id || null);
    const paquete = paquetes.find((p) => p.id === id);
    if (paquete) setMonto(String(parsearPesos(paquete.precio)));
  }

  function actualizarBloque(indice: number, cambios: Partial<BloqueTurno>) {
    setBloques((actual) => actual.map((b, i) => (i === indice ? { ...b, ...cambios } : b)));
  }

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);

    const bloquesCompletos = bloques.filter((b) => b.horario && b.dias.length > 0);
    if (bloques.some((b) => (b.horario && b.dias.length === 0) || (!b.horario && b.dias.length > 0))) {
      setError("A cada horario le falta elegir los días (o al revés). Completalo o sacalo.");
      return;
    }
    if (modalidad === "mensual" && bloquesCompletos.length === 0) {
      setError("Elegí qué días y a qué hora viene.");
      return;
    }

    setGuardando(true);
    try {
      await guardarAlumna(supabase, alumna?.id ?? null, {
        nombre,
        telefono,
        notas,
        modalidad,
        paqueteId: modalidad === "mensual" ? paqueteId : null,
        montoAcordado: parsearPesos(monto),
        inscripciones: bloquesCompletos.flatMap((b) => b.dias.map((dia) => ({ dia, horario: b.horario }))),
      });
      onGuardada();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
      setGuardando(false);
    }
  }

  return (
    <HojaInferior titulo={alumna ? `Editar a ${alumna.nombre}` : "Nueva alumna"} onCerrar={onCerrar}>
      <form onSubmit={guardar} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
          Nombre
          <input
            required
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            autoComplete="off"
            autoCapitalize="words"
            placeholder="ej: Flor Gómez"
            className="h-11 rounded-xl border border-zinc-300 px-3 text-base font-normal"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
          Celular
          <input
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            placeholder="ej: 11 5064 6411"
            className="h-11 rounded-xl border border-zinc-300 px-3 text-base font-normal"
          />
          <span className="text-xs font-normal text-zinc-500">Para mandarle el recordatorio por WhatsApp.</span>
        </label>

        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium text-zinc-700">Cómo paga</span>
          <div className="flex gap-2">
            {(["mensual", "libre"] as const).map((opcion) => (
              <button
                key={opcion}
                type="button"
                onClick={() => setModalidad(opcion)}
                aria-pressed={modalidad === opcion}
                className={[
                  "flex h-11 flex-1 items-center justify-center rounded-full text-sm font-medium",
                  modalidad === opcion ? "bg-marca-negro text-white" : "border border-zinc-300 text-zinc-600",
                ].join(" ")}
              >
                {opcion === "mensual" ? "Cuota mensual" : "Libre (por clase)"}
              </button>
            ))}
          </div>
        </div>

        {modalidad === "mensual" && (
          <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
            Plan
            <select
              value={paqueteId ?? ""}
              onChange={(e) => elegirPaquete(e.target.value)}
              className="h-11 rounded-xl border border-zinc-300 bg-white px-3 text-base font-normal"
            >
              <option value="">Sin plan / a medida</option>
              {paquetes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.clasesPorSemana} clases por semana · {p.precio}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
          {modalidad === "mensual" ? "Cuánto paga por mes" : "Cuánto paga por clase"}
          <input
            inputMode="numeric"
            value={monto}
            onChange={(e) => setMonto(e.target.value.replace(/[^\d]/g, ""))}
            placeholder="ej: 25000"
            className="h-11 rounded-xl border border-zinc-300 px-3 text-base font-normal"
          />
          {parsearPesos(monto) > 0 && (
            <span className="text-xs font-normal text-zinc-500">{formatearPesos(parsearPesos(monto))}</span>
          )}
        </label>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium text-zinc-700">
            {modalidad === "mensual" ? "Días y horario" : "Días que suele venir (opcional, no ocupa cupo)"}
          </span>
          {bloques.map((bloque, indice) => (
            <div key={indice} className="flex flex-col gap-2 rounded-2xl border border-zinc-200 p-3">
              <SelectorHorario
                valor={bloque.horario}
                horariosConocidos={horariosConocidos}
                onCambiar={(horario) => actualizarBloque(indice, { horario })}
              />
              <ChipsDias
                elegidos={bloque.dias}
                onCambiar={(clave) =>
                  actualizarBloque(indice, {
                    dias: bloque.dias.includes(clave) ? bloque.dias.filter((d) => d !== clave) : [...bloque.dias, clave],
                  })
                }
              />
              {bloques.length > 1 && (
                <button
                  type="button"
                  onClick={() => setBloques((actual) => actual.filter((_, i) => i !== indice))}
                  className="h-11 self-start text-sm text-zinc-500 underline"
                >
                  Sacar este horario
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={() => setBloques((actual) => [...actual, { horario: "", dias: [] }])}
            className="flex h-11 items-center justify-center rounded-full border border-dashed border-zinc-300 text-sm text-zinc-600"
          >
            + Viene también en otro horario
          </button>
        </div>

        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
          Notas (opcional)
          <textarea
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            rows={2}
            className="rounded-xl border border-zinc-300 px-3 py-2 text-base font-normal"
          />
        </label>

        {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-marca-rojo">{error}</p>}

        <button
          type="submit"
          disabled={guardando}
          className="flex h-12 items-center justify-center rounded-full bg-marca-rosa text-base font-semibold text-marca-negro disabled:opacity-60"
        >
          {guardando ? "Guardando…" : alumna ? "Guardar cambios" : "Agregar alumna"}
        </button>
      </form>
    </HojaInferior>
  );
}
