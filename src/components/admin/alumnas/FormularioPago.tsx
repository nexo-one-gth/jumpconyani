"use client";

import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  estadoSuscripcion,
  formatearFechaCorta,
  formatearPesos,
  gravedad,
  hoyISO,
  parsearPesos,
  registrarPagoClase,
  registrarPagoCuota,
  sumarDias,
  suscripcionesACobrar,
  type Alumna,
  type MedioPago,
  type Suscripcion,
  type TipoEstado,
} from "@/lib/alumnas";
import { registrarPagoExtra, type Extra } from "@/lib/extras";
import { etiquetaTurno, type Turno } from "@/lib/turnos";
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
 * Cobro de la cuota de una suscripción:
 * - Le queda saldo de la cuota actual → el pago se descuenta de ese saldo.
 * - No debe nada (o no tiene cuotas) → abre una cuota nueva de 30 días. Si
 *   renueva antes de que se le venza, la nueva arranca cuando vence la
 *   anterior (no pierde días); si renueva tarde, arranca el día que paga.
 */
function CobroCuota({
  supabase,
  suscripcion,
  onRegistrado,
}: {
  supabase: SupabaseClient;
  suscripcion: Suscripcion;
  onRegistrado: () => void;
}) {
  const cuotaAnterior = suscripcion.cuotas[0] ?? null;
  const cuotaConSaldo = cuotaAnterior && cuotaAnterior.saldo > 0 ? cuotaAnterior : null;
  const abreCuotaNueva = !cuotaConSaldo;

  const [fechaPago, setFechaPago] = useState(hoyISO());
  const [montoCuota, setMontoCuota] = useState(String(suscripcion.monto));
  const [monto, setMonto] = useState(String(cuotaConSaldo ? cuotaConSaldo.saldo : suscripcion.monto));
  const [medio, setMedio] = useState<MedioPago>("efectivo");
  const [desdeElegido, setDesdeElegido] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const desdeSugerido = cuotaAnterior && cuotaAnterior.vence >= fechaPago ? cuotaAnterior.vence : fechaPago;
  const vigenteDesde = desdeElegido ?? desdeSugerido;
  const montoNumero = parsearPesos(monto);
  const montoCuotaNumero = parsearPesos(montoCuota);
  const quedaDebiendo = abreCuotaNueva ? montoCuotaNumero - montoNumero : cuotaConSaldo.saldo - montoNumero;

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    if (montoNumero <= 0) return setError("Poné cuánto pagó.");
    if (abreCuotaNueva && montoCuotaNumero <= 0) return setError("Poné cuánto es la cuota del mes.");
    if (quedaDebiendo < 0) return setError("Pagó más de lo que debía. Revisá el monto.");
    setGuardando(true);
    try {
      await registrarPagoCuota(supabase, suscripcion.id, {
        monto: montoNumero,
        fechaPago,
        medio,
        vigenteDesde: abreCuotaNueva ? vigenteDesde : null,
        montoCuota: abreCuotaNueva ? montoCuotaNumero : null,
      });
      onRegistrado();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo registrar el pago.");
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-4">
      {cuotaConSaldo && (
        <p className="rounded-xl bg-orange-50 p-3 text-sm text-orange-800">
          Le quedan {formatearPesos(cuotaConSaldo.saldo)} de la cuota que vence el {formatearFechaCorta(cuotaConSaldo.vence)}.
        </p>
      )}

      {abreCuotaNueva && (
        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
          Cuota del mes
          <input
            inputMode="numeric"
            value={montoCuota}
            onChange={(e) => {
              const valor = e.target.value.replace(/[^\d]/g, "");
              // Si el monto pagado venía igual a la cuota, lo acompaña.
              if (monto === montoCuota) setMonto(valor);
              setMontoCuota(valor);
            }}
            className="h-11 rounded-xl border border-zinc-300 px-3 text-base font-normal"
          />
        </label>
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

      {abreCuotaNueva && (
        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
          La cuota corre desde
          <input
            type="date"
            required
            value={vigenteDesde}
            onChange={(e) => setDesdeElegido(e.target.value)}
            className="h-11 rounded-xl border border-zinc-300 bg-white px-3 text-base font-normal"
          />
          <span className="text-xs font-normal text-zinc-500">
            Vence el {formatearFechaCorta(sumarDias(vigenteDesde, 30))} (30 días).
          </span>
        </label>
      )}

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
  turnosPorId,
  destinoInicial,
  onCerrar,
  onRegistrado,
}: {
  supabase: SupabaseClient;
  alumna: Alumna;
  turnosPorId: Map<string, Turno>;
  destinoInicial?: DestinoCobro;
  onCerrar: () => void;
  onRegistrado: () => void;
}) {
  const suscripciones = alumna.modalidad === "mensual" ? suscripcionesACobrar(alumna) : [];
  const extrasConSaldo = alumna.extras.filter((e) => e.saldo > 0);

  const opciones: { destino: DestinoCobro; titulo: string; estado: { tipo: TipoEstado; texto: string } }[] = [
    ...suscripciones.map((s) => {
      const turno = turnosPorId.get(s.turnoId);
      return {
        destino: { tipo: "cuota" as const, suscripcionId: s.id },
        titulo: `Cuota ${turno ? etiquetaTurno(turno) : ""}`.trim(),
        estado: estadoSuscripcion(s),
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
            <CobroCuota supabase={supabase} suscripcion={suscripcionElegida} onRegistrado={onRegistrado} />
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
