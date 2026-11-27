// Seguimiento de alumnas y cobros (panel de Yani).
//
// Modelo (tablas en Supabase, solo accesibles con sesión de admin):
// - `alumnas`: ficha de cada alumna (nombre, celular, notas), modalidad
//   (mensual o libre) y, si es libre, cuánto paga la clase suelta.
// - `turnos`: la grilla fija (ver src/lib/turnos.ts).
// - `suscripciones`: a qué turno va cada alumna mensual, qué días y cuánto
//   paga por mes. Una alumna puede tener varias y cada una vence por separado.
// - `cuotas`: cada período de 30 días de una suscripción. Una cuota puede
//   tener varios pagos (parciales); lo que falta es el saldo.
// - `extras`: eventos e indumentaria (ver src/lib/extras.ts).
// - `pagos`: todo lo que entra (cuotas, extras y clases sueltas).
//
// Guardar y cobrar se hace con funciones de la base (`guardar_alumna`,
// `registrar_pago_cuota`, `registrar_pago_clase`, `anular_pago`) para que
// todo se guarde junto y los montos y el cupo se validen del lado del servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { mensajeDeError } from "@/lib/errores";
import { abreviarDias, etiquetaTurno, type Turno } from "@/lib/turnos";
import type { Extra, TipoExtra } from "@/lib/extras";

export type Modalidad = "mensual" | "libre";
export type MedioPago = "efectivo" | "transferencia";

export interface Pago {
  id: string;
  cuotaId: string | null;
  extraId: string | null;
  monto: number;
  fechaPago: string; // "2026-11-11"
  medio: MedioPago;
}

export interface Cuota {
  id: string;
  vigenteDesde: string;
  vence: string;
  monto: number;
  pagado: number;
  saldo: number;
}

export interface Suscripcion {
  id: string;
  turnoId: string;
  dias: string[];
  monto: number;
  activa: boolean;
  cuotas: Cuota[]; // de la más nueva a la más vieja
}

export interface Alumna {
  id: string;
  nombre: string;
  telefono: string;
  notas: string;
  modalidad: Modalidad;
  precioClase: number; // solo libres
  activa: boolean;
  motivoBaja: string;
  suscripciones: Suscripcion[];
  extras: Extra[]; // del más nuevo al más viejo
  pagos: Pago[]; // del más nuevo al más viejo
}

export type TipoEstado = "al_dia" | "por_vencer" | "debe_saldo" | "vencida" | "sin_pagos" | "debe_extras" | "libre";

export interface EstadoCobro {
  tipo: TipoEstado;
  texto: string;
  cuotaActual: Cuota | null;
}

/** Días antes del vencimiento en que la cuota pasa a "por vencer". */
export const DIAS_AVISO_VENCIMIENTO = 5;

/** Del más grave al más tranquilo: el estado general de una alumna es el peor de los suyos. */
const GRAVEDAD: TipoEstado[] = ["vencida", "debe_saldo", "debe_extras", "sin_pagos", "por_vencer", "al_dia", "libre"];

const ESTADOS_PARA_COBRAR: TipoEstado[] = ["vencida", "debe_saldo", "debe_extras", "sin_pagos", "por_vencer"];

/** Para ordenar de más urgente a menos urgente. */
export function gravedad(tipo: TipoEstado): number {
  return GRAVEDAD.indexOf(tipo);
}

export function necesitaCobro(tipo: TipoEstado): boolean {
  return ESTADOS_PARA_COBRAR.includes(tipo);
}

// ---------- Fechas y montos ----------

/** Fecha de hoy en formato "2026-11-27", en el huso horario del dispositivo. */
export function hoyISO(): string {
  return aISO(new Date());
}

function aISO(fecha: Date): string {
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}-${String(fecha.getDate()).padStart(2, "0")}`;
}

/** Suma días a una fecha "AAAA-MM-DD" sin que el huso horario la corra. */
export function sumarDias(fechaISO: string, dias: number): string {
  const [anio, mes, dia] = fechaISO.split("-").map(Number);
  return aISO(new Date(anio, mes - 1, dia + dias));
}

/** "2026-11-11" -> "11/11". */
export function formatearFechaCorta(fechaISO: string): string {
  const [, mes, dia] = fechaISO.split("-");
  return `${Number(dia)}/${Number(mes)}`;
}

/** 25000 -> "$25.000". */
export function formatearPesos(monto: number): string {
  return "$" + monto.toLocaleString("es-AR", { maximumFractionDigits: 0 });
}

/** "$25.000" o "25000" -> 25000. */
export function parsearPesos(texto: string): number {
  const soloDigitos = texto.replace(/[^\d]/g, "");
  return soloDigitos ? Number(soloDigitos) : 0;
}

// ---------- Estado de cobro ----------

/** Estado de una suscripción según su última cuota. */
export function estadoSuscripcion(suscripcion: Suscripcion, hoy: string = hoyISO()): EstadoCobro {
  const cuotaActual = suscripcion.cuotas[0] ?? null;
  if (!cuotaActual) {
    return { tipo: "sin_pagos", texto: "Sin pagos cargados", cuotaActual: null };
  }
  if (cuotaActual.saldo > 0) {
    return { tipo: "debe_saldo", texto: `Debe ${formatearPesos(cuotaActual.saldo)}`, cuotaActual };
  }
  if (cuotaActual.vence < hoy) {
    return { tipo: "vencida", texto: `Venció el ${formatearFechaCorta(cuotaActual.vence)}`, cuotaActual };
  }
  if (cuotaActual.vence <= sumarDias(hoy, DIAS_AVISO_VENCIMIENTO)) {
    return {
      tipo: "por_vencer",
      texto: cuotaActual.vence === hoy ? "Vence hoy" : `Vence el ${formatearFechaCorta(cuotaActual.vence)}`,
      cuotaActual,
    };
  }
  return { tipo: "al_dia", texto: `Al día hasta el ${formatearFechaCorta(cuotaActual.vence)}`, cuotaActual };
}

/**
 * Suscripciones que cuentan para cobrar: las activas, y las que se dieron de
 * baja dejando saldo pendiente (esa deuda no desaparece por cambiar de turno).
 */
export function suscripcionesACobrar(alumna: Alumna): Suscripcion[] {
  return alumna.suscripciones.filter((s) => s.activa || (s.cuotas[0]?.saldo ?? 0) > 0);
}

export function deudaExtras(alumna: Alumna): number {
  return alumna.extras.reduce((total, extra) => total + extra.saldo, 0);
}

/** Estado general de la alumna: el peor entre sus cuotas y sus extras. */
export function calcularEstado(alumna: Alumna, hoy: string = hoyISO()): EstadoCobro {
  const estados: EstadoCobro[] = [];
  const deuda = deudaExtras(alumna);
  if (deuda > 0) {
    estados.push({ tipo: "debe_extras", texto: `Debe ${formatearPesos(deuda)} de extras`, cuotaActual: null });
  }

  if (alumna.modalidad === "libre") {
    estados.push({ tipo: "libre", texto: "Libre", cuotaActual: null });
  } else {
    const suscripciones = suscripcionesACobrar(alumna);
    if (suscripciones.length === 0) {
      estados.push({ tipo: "sin_pagos", texto: "Sin turno asignado", cuotaActual: null });
    }
    estados.push(...suscripciones.map((s) => estadoSuscripcion(s, hoy)));
  }

  return estados.sort((a, b) => gravedad(a.tipo) - gravedad(b.tipo))[0];
}

// ---------- Agrupado por turno (como el cuaderno de Yani) ----------

export interface FilaTurno {
  alumna: Alumna;
  suscripcion: Suscripcion;
}

export interface GrupoTurno {
  turno: Turno;
  filas: FilaTurno[];
  /** Lugares ocupados en el día más lleno del turno (sobre todas las alumnas, no solo las filtradas). */
  ocupacion: number;
}

/** Lugares ocupados en el día más lleno de un turno: solo alumnas mensuales activas con suscripción activa. */
export function ocupacionTurno(turno: Turno, alumnas: Alumna[]): number {
  const conteo = new Map<string, number>();
  for (const alumna of alumnas) {
    if (!alumna.activa || alumna.modalidad !== "mensual") continue;
    const suscripcion = alumna.suscripciones.find((s) => s.activa && s.turnoId === turno.id);
    if (!suscripcion) continue;
    for (const dia of suscripcion.dias) conteo.set(dia, (conteo.get(dia) ?? 0) + 1);
  }
  return Math.max(0, ...conteo.values());
}

/**
 * Arma la lista por turno. Una alumna que va a dos turnos aparece en los dos
 * (como en el cuaderno). `visibles` son las que pasan el buscador y el filtro;
 * la ocupación se calcula siempre sobre todas.
 */
export function agruparPorTurno(
  turnos: Turno[],
  todas: Alumna[],
  visibles: Alumna[]
): { grupos: GrupoTurno[]; libres: Alumna[]; sinTurno: Alumna[] } {
  const ordenarPorNombre = (a: Alumna, b: Alumna) => a.nombre.localeCompare(b.nombre, "es");

  const grupos = turnos
    .filter((t) => t.activo)
    .map((turno) => ({
      turno,
      ocupacion: ocupacionTurno(turno, todas),
      filas: visibles
        .filter((a) => a.modalidad === "mensual")
        .flatMap((alumna) =>
          alumna.suscripciones
            .filter((s) => s.activa && s.turnoId === turno.id)
            .map((suscripcion) => ({ alumna, suscripcion }))
        )
        .sort((a, b) => ordenarPorNombre(a.alumna, b.alumna)),
    }));

  const libres = visibles.filter((a) => a.modalidad === "libre").sort(ordenarPorNombre);
  const idsTurnosActivos = new Set(turnos.filter((t) => t.activo).map((t) => t.id));
  const sinTurno = visibles
    .filter((a) => a.modalidad === "mensual" && !a.suscripciones.some((s) => s.activa && idsTurnosActivos.has(s.turnoId)))
    .sort(ordenarPorNombre);

  return { grupos, libres, sinTurno };
}

/** Días de una suscripción, abreviados: "L, V". */
export function diasCortos(dias: string[]): string {
  return abreviarDias(dias).replaceAll("-", ", ");
}

// ---------- WhatsApp a la alumna ----------

/**
 * Pasa un teléfono como lo carga Yani ("11 5064-6411", "011 15 5064 6411",
 * "+54 9 11...") al formato de wa.me (5491150646411). Pensado para celulares
 * de Argentina; si no lo puede interpretar devuelve null y no se muestra el botón.
 */
export function telefonoParaWhatsapp(telefono: string): string | null {
  let digitos = telefono.replace(/[^\d]/g, "");
  if (!digitos) return null;
  if (digitos.startsWith("549") && digitos.length === 13) return digitos;
  if (digitos.startsWith("54") && digitos.length === 12) return "549" + digitos.slice(2);
  if (digitos.startsWith("0")) digitos = digitos.slice(1);
  // "11 15 5064 6411" -> se saca el 15 que va después del código de área de Buenos Aires.
  if (digitos.length === 12 && digitos.startsWith("1115")) digitos = "11" + digitos.slice(4);
  if (digitos.length === 10) return "549" + digitos;
  return null;
}

export function linkWhatsappAlumna(alumna: Alumna, mensaje: string): string | null {
  const numero = telefonoParaWhatsapp(alumna.telefono);
  if (!numero) return null;
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`;
}

function unirConY(partes: string[]): string {
  if (partes.length <= 1) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}`;
}

/** Recordatorio listo para mandar, con todo lo que tiene pendiente (cuotas y extras). */
export function mensajeRecordatorio(alumna: Alumna, turnosPorId: Map<string, Turno>): string {
  const nombre = alumna.nombre.split(" ")[0];
  const suscripciones = alumna.modalidad === "mensual" ? suscripcionesACobrar(alumna) : [];
  const nombrarTurno = suscripciones.length > 1;
  const partes: string[] = [];

  for (const suscripcion of suscripciones) {
    const estado = estadoSuscripcion(suscripcion);
    const turno = turnosPorId.get(suscripcion.turnoId);
    const deTurno = nombrarTurno && turno ? ` de ${etiquetaTurno(turno)}` : "";
    const cuota = estado.cuotaActual;
    if (estado.tipo === "debe_saldo" && cuota) {
      partes.push(`te quedan ${formatearPesos(cuota.saldo)} de la cuota${deTurno}`);
    } else if (estado.tipo === "vencida" && cuota) {
      partes.push(`la cuota${deTurno} venció el ${formatearFechaCorta(cuota.vence)} (${formatearPesos(suscripcion.monto)})`);
    } else if (estado.tipo === "por_vencer" && cuota) {
      partes.push(`la cuota${deTurno} vence el ${formatearFechaCorta(cuota.vence)} (${formatearPesos(suscripcion.monto)})`);
    } else if (estado.tipo === "sin_pagos") {
      partes.push(`la cuota${deTurno} es de ${formatearPesos(suscripcion.monto)}`);
    }
  }
  for (const extra of alumna.extras) {
    if (extra.saldo > 0) partes.push(`te quedan ${formatearPesos(extra.saldo)} de ${extra.concepto}`);
  }

  if (partes.length === 0) return `Hola ${nombre}!`;
  return `Hola ${nombre}! Te escribo por Jumping: ${unirConY(partes)}. Cualquier cosa avisame 😊`;
}

// ---------- Acceso a datos ----------

interface FilaAlumnaConRelaciones {
  id: string;
  nombre: string;
  telefono: string;
  notas: string | null;
  modalidad: Modalidad;
  monto_acordado: number;
  activa: boolean;
  motivo_baja: string | null;
  suscripciones:
    | {
        id: string;
        turno_id: string;
        dias: string[];
        monto: number;
        activa: boolean;
        cuotas: { id: string; vigente_desde: string; vence: string; monto: number }[] | null;
      }[]
    | null;
  extras: { id: string; tipo: TipoExtra; concepto: string; monto: number; fecha: string }[] | null;
  pagos:
    | { id: string; cuota_id: string | null; extra_id: string | null; monto: number; fecha_pago: string; medio: MedioPago }[]
    | null;
}

function aAlumna(fila: FilaAlumnaConRelaciones): Alumna {
  const pagos: Pago[] = (fila.pagos ?? [])
    .map((p) => ({
      id: p.id,
      cuotaId: p.cuota_id,
      extraId: p.extra_id,
      monto: p.monto,
      fechaPago: p.fecha_pago,
      medio: p.medio,
    }))
    .sort((a, b) => b.fechaPago.localeCompare(a.fechaPago));

  const pagadoPor = (clave: "cuotaId" | "extraId", id: string) =>
    pagos.filter((p) => p[clave] === id).reduce((total, p) => total + p.monto, 0);

  const suscripciones: Suscripcion[] = (fila.suscripciones ?? []).map((s) => ({
    id: s.id,
    turnoId: s.turno_id,
    dias: s.dias,
    monto: s.monto,
    activa: s.activa,
    cuotas: (s.cuotas ?? [])
      .map((c) => {
        const pagado = pagadoPor("cuotaId", c.id);
        return { id: c.id, vigenteDesde: c.vigente_desde, vence: c.vence, monto: c.monto, pagado, saldo: c.monto - pagado };
      })
      .sort((a, b) => b.vigenteDesde.localeCompare(a.vigenteDesde)),
  }));

  const extras: Extra[] = (fila.extras ?? [])
    .map((e) => {
      const pagado = pagadoPor("extraId", e.id);
      return { id: e.id, tipo: e.tipo, concepto: e.concepto, monto: e.monto, fecha: e.fecha, pagado, saldo: e.monto - pagado };
    })
    .sort((a, b) => b.fecha.localeCompare(a.fecha));

  return {
    id: fila.id,
    nombre: fila.nombre,
    telefono: fila.telefono,
    notas: fila.notas ?? "",
    modalidad: fila.modalidad,
    precioClase: fila.monto_acordado,
    activa: fila.activa,
    motivoBaja: fila.motivo_baja ?? "",
    suscripciones,
    extras,
    pagos,
  };
}

export async function obtenerAlumnas(supabase: SupabaseClient): Promise<Alumna[]> {
  const { data, error } = await supabase
    .from("alumnas")
    .select(
      "id, nombre, telefono, notas, modalidad, monto_acordado, activa, motivo_baja, " +
        "suscripciones(id, turno_id, dias, monto, activa, cuotas(id, vigente_desde, vence, monto)), " +
        "extras(id, tipo, concepto, monto, fecha), " +
        "pagos(id, cuota_id, extra_id, monto, fecha_pago, medio)"
    )
    .order("nombre");
  if (error) throw new Error(mensajeDeError(error));
  return ((data ?? []) as unknown as FilaAlumnaConRelaciones[]).map(aAlumna);
}

export interface DatosSuscripcion {
  turnoId: string;
  dias: string[];
  monto: number;
}

export interface DatosAlumna {
  nombre: string;
  telefono: string;
  notas: string;
  modalidad: Modalidad;
  precioClase: number;
  suscripciones: DatosSuscripcion[];
}

/**
 * Crea o actualiza la alumna y sus suscripciones. Lo hace la función
 * `guardar_alumna` de la base, en una sola transacción: si un turno está
 * lleno no queda nada guardado a medias. Las suscripciones que se sacan no se
 * borran: se desactivan y conservan sus cuotas.
 */
export async function guardarAlumna(supabase: SupabaseClient, id: string | null, datos: DatosAlumna): Promise<string> {
  const { data, error } = await supabase.rpc("guardar_alumna", {
    p_id: id,
    p_nombre: datos.nombre.trim(),
    p_telefono: datos.telefono.trim(),
    p_notas: datos.notas.trim(),
    p_modalidad: datos.modalidad,
    p_monto_clase: datos.modalidad === "libre" ? datos.precioClase : 0,
    p_suscripciones:
      datos.modalidad === "mensual"
        ? datos.suscripciones.map((s) => ({ turno_id: s.turnoId, dias: s.dias, monto: s.monto }))
        : [],
  });
  if (error) throw new Error(mensajeDeError(error));
  return data as string;
}

/** Baja (con motivo opcional) o reactivación. Al reactivar, la base revisa que haya cupo. */
export async function cambiarActiva(
  supabase: SupabaseClient,
  id: string,
  activa: boolean,
  motivoBaja: string = ""
): Promise<void> {
  const { error } = await supabase
    .from("alumnas")
    .update({
      activa,
      motivo_baja: activa ? null : motivoBaja.trim() || null,
      actualizada_en: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) throw new Error(mensajeDeError(error));
}

export interface DatosPago {
  monto: number;
  fechaPago: string;
  medio: MedioPago;
}

export interface DatosPagoCuota extends DatosPago {
  /** Solo si el pago abre una cuota nueva: desde cuándo corre y cuánto es. */
  vigenteDesde: string | null;
  montoCuota: number | null;
}

export async function registrarPagoCuota(
  supabase: SupabaseClient,
  suscripcionId: string,
  datos: DatosPagoCuota
): Promise<void> {
  const { error } = await supabase.rpc("registrar_pago_cuota", {
    p_suscripcion_id: suscripcionId,
    p_monto: datos.monto,
    p_fecha_pago: datos.fechaPago,
    p_medio: datos.medio,
    p_vigente_desde: datos.vigenteDesde,
    p_monto_cuota: datos.montoCuota,
  });
  if (error) throw new Error(mensajeDeError(error));
}

export async function registrarPagoClase(supabase: SupabaseClient, alumnaId: string, datos: DatosPago): Promise<void> {
  const { error } = await supabase.rpc("registrar_pago_clase", {
    p_alumna_id: alumnaId,
    p_monto: datos.monto,
    p_fecha_pago: datos.fechaPago,
    p_medio: datos.medio,
  });
  if (error) throw new Error(mensajeDeError(error));
}

export async function anularPago(supabase: SupabaseClient, pagoId: string): Promise<void> {
  const { error } = await supabase.rpc("anular_pago", { p_pago_id: pagoId });
  if (error) throw new Error(mensajeDeError(error));
}
