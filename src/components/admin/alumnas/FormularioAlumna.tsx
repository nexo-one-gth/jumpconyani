"use client";

import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DIAS_SEMANA } from "@/lib/dias";
import { formatearPesos, guardarAlumna, ocupacionTurno, parsearPesos, type Alumna, type Modalidad } from "@/lib/alumnas";
import { etiquetaTurno, type Turno } from "@/lib/turnos";
import ChipsDias from "@/components/admin/ChipsDias";
import Icono from "@/components/admin/Icono";
import HojaInferior from "./HojaInferior";

interface SuscripcionEnEdicion {
  dias: string[];
  monto: string; // texto del input, solo dígitos
}

function suscripcionesIniciales(alumna: Alumna | null): Record<string, SuscripcionEnEdicion> {
  const resultado: Record<string, SuscripcionEnEdicion> = {};
  for (const s of alumna?.suscripciones ?? []) {
    if (s.activa) resultado[s.turnoId] = { dias: s.dias, monto: String(s.monto) };
  }
  return resultado;
}

// Días que se pueden sumar como extra (fuera del turno, al mismo horario). Domingo no.
const DIAS_POSIBLES = DIAS_SEMANA.filter((d) => d.clave !== "domingo");

/**
 * Un turno de la grilla para sumar o sacar de la ficha. Al elegirlo se abren
 * los días y el monto. Además de los días del turno, se pueden sumar días
 * extra al mismo horario (ocupan un lugar del cupo de ese día).
 */
function OpcionTurno({
  turno,
  ocupacion,
  elegida,
  onCambiar,
}: {
  turno: Turno;
  ocupacion: number;
  elegida: SuscripcionEnEdicion | null;
  onCambiar: (valor: SuscripcionEnEdicion | null) => void;
}) {
  const completo = ocupacion >= turno.cupo && !elegida;
  const diasDelTurno = DIAS_SEMANA.filter((d) => turno.dias.includes(d.clave));
  const diasFueraDelTurno = DIAS_POSIBLES.filter((d) => !turno.dias.includes(d.clave));
  const extrasElegidos = (elegida?.dias ?? []).filter((d) => !turno.dias.includes(d));
  const [verExtra, setVerExtra] = useState(extrasElegidos.length > 0);

  return (
    <div className={`rounded-2xl border ${elegida ? "border-marca-negro" : "border-zinc-200"}`}>
      <button
        type="button"
        onClick={() =>
          onCambiar(elegida ? null : { dias: [...turno.dias], monto: turno.precio ? String(turno.precio) : "" })
        }
        aria-pressed={!!elegida}
        className="flex min-h-12 w-full items-center justify-between gap-2 px-3 text-left"
      >
        <span className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`flex h-5 w-5 items-center justify-center rounded-md border text-xs ${
              elegida ? "border-marca-negro bg-marca-negro text-white" : "border-zinc-300"
            }`}
          >
            {elegida && <Icono nombre="tilde" className="h-3.5 w-3.5" />}
          </span>
          <span className="text-sm font-semibold text-marca-negro">{etiquetaTurno(turno)}</span>
        </span>
        <span className={`text-xs ${completo ? "font-semibold text-marca-rojo" : "text-zinc-500"}`}>
          {completo ? "Completo" : `${ocupacion}/${turno.cupo}`}
        </span>
      </button>

      {elegida && (
        <div className="flex flex-col gap-2 px-3 pb-3">
          {diasDelTurno.length > 1 && (
            <ChipsDias
              opciones={diasDelTurno}
              elegidos={elegida.dias.filter((d) => turno.dias.includes(d))}
              onCambiar={(dias) => onCambiar({ ...elegida, dias: [...dias, ...extrasElegidos] })}
            />
          )}
          {diasFueraDelTurno.length > 0 &&
            (verExtra ? (
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-zinc-600">
                  Días extra a las {turno.horario} (ocupan un lugar ese día)
                </span>
                <ChipsDias
                  extra
                  opciones={diasFueraDelTurno}
                  elegidos={extrasElegidos}
                  onCambiar={(extras) =>
                    onCambiar({ ...elegida, dias: [...elegida.dias.filter((d) => turno.dias.includes(d)), ...extras] })
                  }
                />
              </div>
            ) : (
              <button type="button" onClick={() => setVerExtra(true)} className="h-11 self-start text-sm font-medium text-zinc-600 underline">
                + Día extra
              </button>
            ))}
          <label className="flex flex-col gap-1 text-xs font-medium text-zinc-600">
            Cuánto paga por mes
            <input
              inputMode="numeric"
              value={elegida.monto}
              onChange={(e) => onCambiar({ ...elegida, monto: e.target.value.replace(/[^\d]/g, "") })}
              placeholder={turno.precio ? String(turno.precio) : "Este turno no tiene precio cargado"}
              className="h-11 rounded-xl border border-zinc-300 px-3 text-base font-normal text-zinc-900"
            />
            {parsearPesos(elegida.monto) > 0 && (
              <span className="font-normal text-zinc-500">
                {formatearPesos(parsearPesos(elegida.monto))}
                {turno.precio && parsearPesos(elegida.monto) !== turno.precio ? ` (el turno sale ${formatearPesos(turno.precio)})` : ""}
              </span>
            )}
          </label>
        </div>
      )}
    </div>
  );
}

export default function FormularioAlumna({
  supabase,
  alumna,
  turnos,
  todasLasAlumnas,
  onCerrar,
  onGuardada,
}: {
  supabase: SupabaseClient;
  alumna: Alumna | null; // null = alta
  turnos: Turno[];
  todasLasAlumnas: Alumna[];
  onCerrar: () => void;
  onGuardada: () => void;
}) {
  const [nombre, setNombre] = useState(alumna?.nombre ?? "");
  const [telefono, setTelefono] = useState(alumna?.telefono ?? "");
  const [notas, setNotas] = useState(alumna?.notas ?? "");
  const [modalidad, setModalidad] = useState<Modalidad>(alumna?.modalidad ?? "mensual");
  const [precioClase, setPrecioClase] = useState(alumna?.precioClase ? String(alumna.precioClase) : "");
  const [suscripciones, setSuscripciones] = useState(() => suscripcionesIniciales(alumna));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Turnos que se ofrecen: los activos, más alguno inactivo que la alumna todavía tenga.
  const turnosVisibles = turnos.filter((t) => t.activo || suscripciones[t.id]);

  function cambiarSuscripcion(turnoId: string, valor: SuscripcionEnEdicion | null) {
    setSuscripciones((actual) => {
      const copia = { ...actual };
      if (valor) copia[turnoId] = valor;
      else delete copia[turnoId];
      return copia;
    });
  }

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);

    const elegidas = Object.entries(suscripciones);
    if (!telefono.trim()) {
      setError("Falta el celular.");
      return;
    }
    if (modalidad === "mensual") {
      if (elegidas.length === 0) {
        setError("Elegí al menos un turno.");
        return;
      }
      const sinDias = elegidas.find(([, s]) => s.dias.length === 0);
      const sinMonto = elegidas.find(([, s]) => parsearPesos(s.monto) <= 0);
      const nombreTurno = (id: string) => etiquetaTurno(turnos.find((t) => t.id === id)!);
      if (sinDias) {
        setError(`Elegí qué días viene a ${nombreTurno(sinDias[0])}.`);
        return;
      }
      if (sinMonto) {
        setError(`Poné cuánto paga por mes en ${nombreTurno(sinMonto[0])}.`);
        return;
      }
    }

    setGuardando(true);
    try {
      await guardarAlumna(supabase, alumna?.id ?? null, {
        nombre,
        telefono,
        notas,
        modalidad,
        precioClase: parsearPesos(precioClase),
        suscripciones: elegidas.map(([turnoId, s]) => ({ turnoId, dias: s.dias, monto: parsearPesos(s.monto) })),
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
          Nombre y apellido
          <input
            required
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            autoComplete="off"
            autoCapitalize="words"
            placeholder="Flor Gómez"
            className="h-11 rounded-xl border border-zinc-300 px-3 text-base font-normal"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
          Celular
          <input
            type="tel"
            inputMode="tel"
            required
            autoComplete="off"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            placeholder="11 5064 6411"
            className="h-11 rounded-xl border border-zinc-300 px-3 text-base font-normal"
          />
          <span className="text-xs font-normal text-zinc-500">Para el WhatsApp. En Kids, el de la mamá o el papá.</span>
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

        {modalidad === "mensual" ? (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-zinc-700">Turnos (uno o varios)</span>
            {turnosVisibles.length === 0 && (
              <p className="rounded-xl bg-zinc-50 p-3 text-sm text-zinc-500">
                No hay turnos cargados. Crealos primero en la pantalla Turnos.
              </p>
            )}
            {turnosVisibles.map((turno) => (
              <OpcionTurno
                key={turno.id}
                turno={turno}
                ocupacion={ocupacionTurno(turno, todasLasAlumnas)}
                elegida={suscripciones[turno.id] ?? null}
                onCambiar={(valor) => cambiarSuscripcion(turno.id, valor)}
              />
            ))}
          </div>
        ) : (
          <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
            Cuánto paga por clase
            <input
              inputMode="numeric"
              value={precioClase}
              onChange={(e) => setPrecioClase(e.target.value.replace(/[^\d]/g, ""))}
              placeholder="5000"
              className="h-11 rounded-xl border border-zinc-300 px-3 text-base font-normal"
            />
            <span className="text-xs font-normal text-zinc-500">Las libres no ocupan lugar en los turnos.</span>
          </label>
        )}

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
