"use client";

import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cuotasPendientes,
  estadoSuscripcion,
  formatearFechaCorta,
  formatearPesos,
  gravedad,
  hoyISO,
  parsearPesos,
  registrarPagoClase,
  registrarPagoCuota,
  suscripcionesACobrar,
  type Alumna,
  type MedioPago,
  type Suscripcion,
  type TipoEstado,
} from "@/lib/alumnas";
import { registrarPagoExtra, type Extra } from "@/lib/extras";
import { etiquetaTurno, type Turno } from "@/lib/turnos";
import { capitalizar, nombreMesCorto, sumarMeses } from "@/lib/meses";
import HojaInferior from "./HojaInferior";
import CamposPago from "./CamposPago";
import InsigniaEstado from "./InsigniaEstado";

/** Qué se está cobrando. */
export type DestinoCobro = { tipo: "cuota"; suscripcionId: string } | { tipo: "extra"; extraId: string } | { tipo: "clase" };

function claveDestino(destino: DestinoCobro): string {
  if (destino.tipo === "cuota") return `cuota-${destino.suscripcionId}`;
  if (destino.tipo === "extra") return `extra-${destino.extraId}`;
  return "clase";
}

/**
 * Meses que se le pueden cobrar a una suscripción, del más viejo al más nuevo:
 * los que debe (hasta el mes que se mira), el mes que se mira si todavía no
 * tiene cuota, y el siguiente si todavía no lo pagó (pago adelantado).
 */
function mesesParaCobrar(suscripcion: Suscripcion, periodo: string): string[] {
  const meses = new Set(cuotasPendientes(suscripcion, periodo).map((c) => c.periodo));
  if (suscripcion.activa) {
    for (const mes of [periodo, sumarMeses(periodo, 1)]) {
      const cuota = suscripcion.cuotas.find((c) => c.periodo === mes);
      if (!cuota || cuota.saldo > 0) meses.add(mes);
    }
  }
  return [...meses].sort();
}

/**
 * Cobro de la cuota de un mes. Viene elegido el mes más viejo que debe. Si
 * la cuota de ese mes todavía no existe (mes sin abrir o pago adelantado), la
 * base la crea con el monto que diga acá. El monto de la cuota se puede
 * ajustar (por ejemplo, si arrancó a mitad de mes).
 */
function CobroCuota({
  supabase,
  suscripcion,
  periodo,
  onRegistrado,
}: {
  supabase: SupabaseClient;
  suscripcion: Suscripcion;
  periodo: string;
  onRegistrado: () => void;
}) {
  const meses = mesesParaCobrar(suscripcion, periodo);
  const [mes, setMes] = useState(meses[0] ?? periodo);
  const cuota = suscripcion.cuotas.find((c) => c.periodo === mes) ?? null;
  const pagado = cuota?.pagado ?? 0;
  const montoCuotaInicial = cuota?.monto ?? suscripcion.monto;

  const [fechaPago, setFechaPago] = useState(hoyISO());
  const [montoCuota, setMontoCuota] = useState(String(montoCuotaInicial));
  const [monto, setMonto] = useState(String(montoCuotaInicial - pagado));
  const [medio, setMedio] = useState<MedioPago>("efectivo");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const montoNumero = parsearPesos(monto);
  const montoCuotaNumero = parsearPesos(montoCuota);
  const quedaDebiendo = montoCuotaNumero - pagado - montoNumero;

  function elegirMes(nuevo: string) {
    const c = suscripcion.cuotas.find((x) => x.periodo === nuevo) ?? null;
    const montoNuevo = c?.monto ?? suscripcion.monto;
    setMes(nuevo);
    setMontoCuota(String(montoNuevo));
    setMonto(String(montoNuevo - (c?.pagado ?? 0)));
    setError(null);
  }

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    if (montoNumero <= 0) return setError("Poné cuánto pagó.");
    if (montoCuotaNumero <= 0) return setError("Poné cuánto es la cuota del mes.");
    if (montoCuotaNumero < pagado) return setError(`Ya pagó ${formatearPesos(pagado)}: la cuota no puede ser menor.`);
    if (quedaDebiendo < 0) return setError("Pagó más de lo que debía. Revisá el monto.");
    setGuardando(true);
    try {
      await registrarPagoCuota(supabase, suscripcion.id, {
        periodo: mes,
        monto: montoNumero,
        fechaPago,
        medio,
        montoCuota: montoCuotaNumero !== montoCuotaInicial || !cuota ? montoCuotaNumero : null,
      });
      onRegistrado();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo registrar el pago.");
      setGuardando(false);
    }
  }

  if (meses.length === 0) {
    return <p className="rounded-xl bg-zinc-50 p-3 text-sm text-zinc-600">No tiene cuotas para cobrar en este turno.</p>;
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-4">
      {meses.length > 1 && (
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium text-zinc-700">Mes</legend>
          <div className="flex flex-wrap gap-2">
            {meses.map((m) => {
              const c = suscripcion.cuotas.find((x) => x.periodo === m);
              const debe = c && c.saldo > 0 && m < periodo;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => elegirMes(m)}
                  aria-pressed={m === mes}
                  className={[
                    "flex h-11 items-center justify-center rounded-full px-4 text-sm font-medium",
                    m === mes ? "bg-marca-negro text-white" : debe ? "border border-red-200 text-marca-rojo" : "border border-zinc-300 text-zinc-600",
                  ].join(" ")}
                >
                  {capitalizar(nombreMesCorto(m))}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {mes > periodo && cuotasPendientes(suscripcion, periodo).length === 0 && suscripcion.cuotas.some((c) => c.periodo === periodo && c.saldo <= 0) && (
        <p className="rounded-xl bg-zinc-50 p-3 text-sm text-zinc-700">
          {capitalizar(nombreMesCorto(periodo))} ya está pago: esto queda como pago adelantado de {nombreMesCorto(mes)}.
        </p>
      )}

      {cuota && pagado > 0 && (
        <p className="rounded-xl bg-orange-50 p-3 text-sm text-orange-800">
          Ya pagó {formatearPesos(pagado)} de la cuota de {nombreMesCorto(mes)}: le quedan {formatearPesos(cuota.saldo)}.
        </p>
      )}

      <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
        Cuota de {nombreMesCorto(mes)}
        <input
          inputMode="numeric"
          value={montoCuota}
          onChange={(e) => {
            const valor = e.target.value.replace(/[^\d]/g, "");
            // Si el monto pagado venía igual a lo que faltaba, lo acompaña.
            if (parsearPesos(monto) === parsearPesos(montoCuota) - pagado) setMonto(String(Math.max(0, parsearPesos(valor) - pagado)));
            setMontoCuota(valor);
          }}
          className="h-11 rounded-xl border border-zinc-300 px-3 text-base font-normal"
        />
        <span className="text-xs font-normal text-zinc-500">
          Vence el {formatearFechaCorta(cuota?.vence ?? mes.slice(0, 8) + "10")}. Si arrancó a mitad de mes, cambiá el monto acá.
        </span>
      </label>

      <CamposPago
        monto={monto}
        onMonto={setMonto}
        medio={medio}
        onMedio={setMedio}
        fechaPago={fechaPago}
        onFechaPago={setFechaPago}
        quedaDebiendo={quedaDebiendo}
      />

      <PieFormulario error={error} guardando={guardando} montoNumero={montoNumero} />
    </form>
  );
}

/** Cobro de un extra (con saldo) o de una clase suelta (libres). */
function CobroSimple({
  supabase,
  alumna,
  extra,
  onRegistrado,
}: {
  supabase: SupabaseClient;
  alumna: Alumna;
  extra: Extra | null; // null = clase suelta
  onRegistrado: () => void;
}) {
  const [fechaPago, setFechaPago] = useState(hoyISO());
  const [monto, setMonto] = useState(String(extra ? extra.saldo : alumna.precioClase || ""));
  const [medio, setMedio] = useState<MedioPago>("efectivo");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const montoNumero = parsearPesos(monto);
  const quedaDebiendo = extra ? extra.saldo - montoNumero : 0;

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    if (montoNumero <= 0) return setError("Poné cuánto pagó.");
    if (quedaDebiendo < 0) return setError("Pagó más de lo que debía. Revisá el monto.");
    setGuardando(true);
    try {
      if (extra) await registrarPagoExtra(supabase, extra.id, { monto: montoNumero, fechaPago, medio });
      else await registrarPagoClase(supabase, alumna.id, { monto: montoNumero, fechaPago, medio });
      onRegistrado();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo registrar el pago.");
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-4">
      {extra ? (
        <p className="rounded-xl bg-orange-50 p-3 text-sm text-orange-800">
          {extra.concepto}: le quedan {formatearPesos(extra.saldo)} de {formatearPesos(extra.monto)}.
        </p>
      ) : (
        <p className="rounded-xl bg-zinc-50 p-3 text-sm text-zinc-600">Clase suelta (no vence).</p>
      )}
      <CamposPago
        monto={monto}
        onMonto={setMonto}
        medio={medio}
        onMedio={setMedio}
        fechaPago={fechaPago}
        onFechaPago={setFechaPago}
        quedaDebiendo={quedaDebiendo}
      />
      <PieFormulario error={error} guardando={guardando} montoNumero={montoNumero} />
    </form>
  );
}

function PieFormulario({ error, guardando, montoNumero }: { error: string | null; guardando: boolean; montoNumero: number }) {
  return (
    <>
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-marca-rojo">{error}</p>}
      <button
        type="submit"
        disabled={guardando}
        className="flex h-12 items-center justify-center rounded-full bg-marca-rosa text-base font-semibold text-marca-negro disabled:opacity-60"
      >
        {guardando ? "Guardando…" : `Registrar ${montoNumero > 0 ? formatearPesos(montoNumero) : "pago"}`}
      </button>
    </>
  );
}

/**
 * Registrar un pago. Si la alumna tiene más de una cosa para cobrar (varios
 * turnos, extras), primero se elige qué paga; viene preseleccionado lo más
 * urgente o lo que se tocó, así el caso común es un solo toque.
 */
export default function FormularioPago({
  supabase,
  alumna,
  periodo,
  turnosPorId,
  destinoInicial,
  onCerrar,
  onRegistrado,
}: {
  supabase: SupabaseClient;
  alumna: Alumna;
  periodo: string; // mes que se está mirando
  turnosPorId: Map<string, Turno>;
  destinoInicial?: DestinoCobro;
  onCerrar: () => void;
  onRegistrado: () => void;
}) {
  const suscripciones = alumna.modalidad === "mensual" ? suscripcionesACobrar(alumna, periodo) : [];
  const extrasConSaldo = alumna.extras.filter((e) => e.saldo > 0);

  const opciones: { destino: DestinoCobro; titulo: string; estado: { tipo: TipoEstado; texto: string } }[] = [
    ...suscripciones.map((s) => {
      const turno = turnosPorId.get(s.turnoId);
      return {
        destino: { tipo: "cuota" as const, suscripcionId: s.id },
        titulo: `Cuota ${turno ? etiquetaTurno(turno) : ""}`.trim(),
        estado: estadoSuscripcion(s, periodo),
      };
    }),
    ...extrasConSaldo.map((e) => ({
      destino: { tipo: "extra" as const, extraId: e.id },
      titulo: e.concepto,
      estado: { tipo: "debe_extras" as const, texto: `Debe ${formatearPesos(e.saldo)}` },
    })),
    ...(alumna.modalidad === "libre"
      ? [{ destino: { tipo: "clase" as const }, titulo: "Clase suelta", estado: { tipo: "libre" as const, texto: "Libre" } }]
      : []),
  ];

  const porDefecto =
    (destinoInicial && opciones.find((o) => claveDestino(o.destino) === claveDestino(destinoInicial))) ||
    [...opciones].sort((a, b) => gravedad(a.estado.tipo) - gravedad(b.estado.tipo))[0];
  const [elegida, setElegida] = useState<DestinoCobro | null>(porDefecto?.destino ?? null);

  const suscripcionElegida =
    elegida?.tipo === "cuota" ? suscripciones.find((s) => s.id === elegida.suscripcionId) ?? null : null;
  const extraElegido = elegida?.tipo === "extra" ? extrasConSaldo.find((e) => e.id === elegida.extraId) ?? null : null;

  return (
    <HojaInferior titulo={`Cobrar a ${alumna.nombre}`} onCerrar={onCerrar}>
      {opciones.length === 0 && (
        <p className="rounded-xl bg-zinc-50 p-3 text-sm text-zinc-600">
          No tiene nada para cobrar: no tiene turnos ni extras pendientes.
        </p>
      )}

      {opciones.length > 1 && (
        <fieldset className="mb-4 flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-zinc-700">Qué paga</legend>
          {opciones.map((opcion) => {
            const activa = elegida !== null && claveDestino(opcion.destino) === claveDestino(elegida);
            return (
              <button
                key={claveDestino(opcion.destino)}
                type="button"
                onClick={() => setElegida(opcion.destino)}
                aria-pressed={activa}
                className={[
                  "flex min-h-12 items-center justify-between gap-2 rounded-2xl px-3 text-left text-sm",
                  activa ? "border-2 border-marca-negro font-semibold" : "border border-zinc-200",
                ].join(" ")}
              >
                <span className="text-marca-negro">{opcion.titulo}</span>
                <InsigniaEstado estado={opcion.estado} />
              </button>
            );
          })}
        </fieldset>
      )}

      {elegida && (
        <div key={claveDestino(elegida)}>
          {elegida.tipo === "cuota" && suscripcionElegida && (
            <CobroCuota supabase={supabase} suscripcion={suscripcionElegida} periodo={periodo} onRegistrado={onRegistrado} />
          )}
          {elegida.tipo === "extra" && extraElegido && (
            <CobroSimple supabase={supabase} alumna={alumna} extra={extraElegido} onRegistrado={onRegistrado} />
          )}
          {elegida.tipo === "clase" && (
            <CobroSimple supabase={supabase} alumna={alumna} extra={null} onRegistrado={onRegistrado} />
          )}
        </div>
      )}
    </HojaInferior>
  );
}
