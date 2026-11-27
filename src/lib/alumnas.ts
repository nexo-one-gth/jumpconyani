// Seguimiento de alumnas y cobros (panel de Yani).
//
// Modelo (tablas en Supabase, solo accesibles con sesión de admin):
// - `alumnas`: ficha de cada alumna, con la modalidad (mensual o libre) y el
//   monto que paga (sale del paquete elegido, pero Yani lo puede ajustar).
// - `inscripciones`: en qué días y horario viene cada alumna mensual. Una fila
//   por día+horario. Ocupan lugar del cupo de 13 (lo controla la base).
// - `cuotas`: cada período de 30 días de una alumna mensual. Empieza el día
//   que paga (o el que Yani elija) y vence 30 días después.
// - `pagos`: lo que va entrando. Una cuota puede tener varios pagos
//   (pagos parciales); lo que falta es el saldo.
//
// Registrar y borrar pagos se hace con funciones de la base
// (`registrar_pago`, `anular_pago`) para que la cuota y el pago se guarden
// juntos y los montos se validen del lado del servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { DIAS_SEMANA } from "@/lib/dias";

export type Modalidad = "mensual" | "libre";
export type MedioPago = "efectivo" | "transferencia";

export interface Inscripcion {
  id: string;
  dia: string; // "lunes"
  horario: string; // "19:30"
}

export interface Pago {
  id: string;
  cuotaId: string | null;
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

export interface Alumna {
  id: string;
  nombre: string;
  telefono: string;
  notas: string;
  modalidad: Modalidad;
  paqueteId: string | null;
  montoAcordado: number;
  activa: boolean;
  inscripciones: Inscripcion[];
  cuotas: Cuota[]; // de la más nueva a la más vieja
  pagos: Pago[]; // del más nuevo al más viejo
}

export type TipoEstado = "al_dia" | "por_vencer" | "debe_saldo" | "vencida" | "sin_pagos" | "libre";

export interface EstadoAlumna {
  tipo: TipoEstado;
  texto: string;
  cuotaActual: Cuota | null;
}

/** Días antes del vencimiento en que la alumna pasa a "por vencer". */
export const DIAS_AVISO_VENCIMIENTO = 5;
export const CUPO_POR_CLASE = 13;

// ---------- Fechas y montos ----------

/** Fecha de hoy en formato "2026-11-27", en el huso horario del dispositivo. */
export function hoyISO(): string {
  const hoy = new Date();
  return aISO(hoy);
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

/** "$25.000" o "25000" -> 25000. Los precios de los paquetes están guardados como texto libre. */
export function parsearPesos(texto: string): number {
  const soloDigitos = texto.replace(/[^\d]/g, "");
  return soloDigitos ? Number(soloDigitos) : 0;
}

// ---------- Estado de cada alumna ----------

export function calcularEstado(alumna: Alumna, hoy: string = hoyISO()): EstadoAlumna {
  if (alumna.modalidad === "libre") {
    return { tipo: "libre", texto: "Libre", cuotaActual: null };
  }

  const cuotaActual = alumna.cuotas[0] ?? null;
  if (!cuotaActual) {
    return { tipo: "sin_pagos", texto: "Sin pagos cargados", cuotaActual: null };
  }

  if (cuotaActual.saldo > 0) {
    return {
      tipo: "debe_saldo",
      texto: `Debe ${formatearPesos(cuotaActual.saldo)}`,
      cuotaActual,
    };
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

// ---------- Agrupado por turno (como el cuaderno de Yani) ----------

const GRUPOS_DE_DIAS = [
  { clave: "lmv", etiqueta: "Lunes, miércoles y viernes", dias: ["lunes", "miercoles", "viernes"] },
  { clave: "mj", etiqueta: "Martes y jueves", dias: ["martes", "jueves"] },
  { clave: "finde", etiqueta: "Sábado y domingo", dias: ["sabado", "domingo"] },
] as const;

export interface Turno {
  clave: string; // "lmv-19:30"
  etiqueta: string; // "Lunes, miércoles y viernes · 19:30 hs"
  horario: string;
  alumnas: Alumna[];
  /** Lugares ocupados por alumnas mensuales en el día más lleno del turno. */
  ocupacionMaxima: number;
}

function grupoDelDia(dia: string) {
  return GRUPOS_DE_DIAS.find((grupo) => (grupo.dias as readonly string[]).includes(dia)) ?? GRUPOS_DE_DIAS[0];
}

/**
 * Arma los turnos a partir de las inscripciones. Una alumna que va, por
 * ejemplo, lunes 19:30 y jueves 19:30 aparece en los dos turnos (como en
 * el cuaderno). Las que no tienen días cargados van a "Sin turno asignado".
 */
export function agruparPorTurno(alumnas: Alumna[]): { turnos: Turno[]; sinTurno: Alumna[] } {
  const porClave = new Map<string, Turno & { conteoPorDia: Map<string, number> }>();
  const sinTurno: Alumna[] = [];

  for (const alumna of alumnas) {
    if (alumna.inscripciones.length === 0) {
      sinTurno.push(alumna);
      continue;
    }
    const clavesDeEstaAlumna = new Set<string>();
    for (const inscripcion of alumna.inscripciones) {
      const grupo = grupoDelDia(inscripcion.dia);
      const clave = `${grupo.clave}-${inscripcion.horario}`;
      let turno = porClave.get(clave);
      if (!turno) {
        turno = {
          clave,
          etiqueta: `${grupo.etiqueta} · ${inscripcion.horario} hs`,
          horario: inscripcion.horario,
          alumnas: [],
          ocupacionMaxima: 0,
          conteoPorDia: new Map(),
        };
        porClave.set(clave, turno);
      }
      if (!clavesDeEstaAlumna.has(clave)) {
        turno.alumnas.push(alumna);
        clavesDeEstaAlumna.add(clave);
      }
      if (alumna.modalidad === "mensual") {
        turno.conteoPorDia.set(inscripcion.dia, (turno.conteoPorDia.get(inscripcion.dia) ?? 0) + 1);
      }
    }
  }

  const ordenGrupo = (clave: string) => GRUPOS_DE_DIAS.findIndex((g) => clave.startsWith(g.clave + "-"));
  const turnos = [...porClave.values()]
    .map(({ conteoPorDia, ...turno }) => ({
      ...turno,
      ocupacionMaxima: Math.max(0, ...conteoPorDia.values()),
      alumnas: turno.alumnas.sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    }))
    .sort((a, b) => ordenGrupo(a.clave) - ordenGrupo(b.clave) || a.horario.localeCompare(b.horario));

  return { turnos, sinTurno: sinTurno.sort((a, b) => a.nombre.localeCompare(b.nombre, "es")) };
}

/** Días de una alumna dentro de un turno, abreviados: "L, M, V". */
export function diasDeLaAlumnaEnTurno(alumna: Alumna, turno: Turno): string {
  const dias = alumna.inscripciones.filter((i) => `${grupoDelDia(i.dia).clave}-${i.horario}` === turno.clave);
  return DIAS_SEMANA.filter((d) => dias.some((i) => i.dia === d.clave))
    .map((d) => d.etiqueta.slice(0, 3))
    .join(", ");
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

/** Recordatorio de pago listo para mandar, según el estado de la alumna. */
export function mensajeRecordatorio(alumna: Alumna, estado: EstadoAlumna): string {
  const nombre = alumna.nombre.split(" ")[0];
  const cuota = estado.cuotaActual;
  if (estado.tipo === "debe_saldo" && cuota) {
    return `Hola ${nombre}! Te escribo por la cuota de Jumping: te quedan ${formatearPesos(cuota.saldo)} por pagar. Cualquier cosa avisame 😊`;
  }
  if (estado.tipo === "vencida" && cuota) {
    return `Hola ${nombre}! Te recuerdo que la cuota de Jumping venció el ${formatearFechaCorta(cuota.vence)}. Son ${formatearPesos(alumna.montoAcordado)}. Cualquier cosa avisame 😊`;
  }
  if (estado.tipo === "por_vencer" && cuota) {
    return `Hola ${nombre}! Te aviso que la cuota de Jumping vence el ${formatearFechaCorta(cuota.vence)}. Son ${formatearPesos(alumna.montoAcordado)}. Gracias!`;
  }
  return `Hola ${nombre}! Te escribo por la cuota de Jumping: son ${formatearPesos(alumna.montoAcordado)}. Gracias!`;
}

// ---------- Acceso a datos ----------

interface FilaAlumnaConRelaciones {
  id: string;
  nombre: string;
  telefono: string | null;
  notas: string | null;
  modalidad: Modalidad;
  paquete_id: string | null;
  monto_acordado: number;
  activa: boolean;
  inscripciones: { id: string; dia: string; horario: string }[] | null;
  cuotas: { id: string; vigente_desde: string; vence: string; monto: number }[] | null;
  pagos: { id: string; cuota_id: string | null; monto: number; fecha_pago: string; medio: MedioPago }[] | null;
}

function aAlumna(fila: FilaAlumnaConRelaciones): Alumna {
  const pagos: Pago[] = (fila.pagos ?? [])
    .map((p) => ({ id: p.id, cuotaId: p.cuota_id, monto: p.monto, fechaPago: p.fecha_pago, medio: p.medio }))
    .sort((a, b) => b.fechaPago.localeCompare(a.fechaPago));

  const cuotas: Cuota[] = (fila.cuotas ?? [])
    .map((c) => {
      const pagado = pagos.filter((p) => p.cuotaId === c.id).reduce((total, p) => total + p.monto, 0);
      return { id: c.id, vigenteDesde: c.vigente_desde, vence: c.vence, monto: c.monto, pagado, saldo: c.monto - pagado };
    })
    .sort((a, b) => b.vigenteDesde.localeCompare(a.vigenteDesde));

  return {
    id: fila.id,
    nombre: fila.nombre,
    telefono: fila.telefono ?? "",
    notas: fila.notas ?? "",
    modalidad: fila.modalidad,
    paqueteId: fila.paquete_id,
    montoAcordado: fila.monto_acordado,
    activa: fila.activa,
    inscripciones: (fila.inscripciones ?? []).map((i) => ({ id: i.id, dia: i.dia, horario: i.horario })),
    cuotas,
    pagos,
  };
}

export async function obtenerAlumnas(supabase: SupabaseClient): Promise<Alumna[]> {
  const { data, error } = await supabase
    .from("alumnas")
    .select(
      "id, nombre, telefono, notas, modalidad, paquete_id, monto_acordado, activa, " +
        "inscripciones(id, dia, horario), cuotas(id, vigente_desde, vence, monto), " +
        "pagos(id, cuota_id, monto, fecha_pago, medio)"
    )
    .order("nombre");
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as FilaAlumnaConRelaciones[]).map(aAlumna);
}

export interface DatosAlumna {
  nombre: string;
  telefono: string;
  notas: string;
  modalidad: Modalidad;
  paqueteId: string | null;
  montoAcordado: number;
  inscripciones: { dia: string; horario: string }[];
}

/** Traduce los errores de la base a algo que Yani entienda. */
export function mensajeDeError(error: { message: string }): string {
  // Los errores propios (cupo lleno, montos) ya vienen escritos para Yani desde la base.
  if (error.message.startsWith("JCY:")) return error.message.slice(4).trim();
  if (error.message.includes("Failed to fetch") || error.message.includes("NetworkError")) {
    return "No hay conexión. Revisá internet y probá de nuevo.";
  }
  return "Algo falló al guardar (" + error.message + "). Probá de nuevo.";
}

/**
 * Crea o actualiza la alumna y reemplaza sus días/horarios. Lo hace la
 * función `guardar_alumna` de la base, en una sola transacción: si un
 * turno está lleno no queda nada guardado a medias.
 */
export async function guardarAlumna(
  supabase: SupabaseClient,
  id: string | null,
  datos: DatosAlumna
): Promise<string> {
  const { data, error } = await supabase.rpc("guardar_alumna", {
    p_id: id,
    p_nombre: datos.nombre.trim(),
    p_telefono: datos.telefono.trim(),
    p_notas: datos.notas.trim(),
    p_modalidad: datos.modalidad,
    p_paquete_id: datos.paqueteId,
    p_monto_acordado: datos.montoAcordado,
    p_inscripciones: datos.inscripciones,
  });
  if (error) throw new Error(mensajeDeError(error));
  return data as string;
}

export async function cambiarActiva(supabase: SupabaseClient, id: string, activa: boolean): Promise<void> {
  const { error } = await supabase.from("alumnas").update({ activa, actualizada_en: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(mensajeDeError(error));
}

export interface DatosPago {
  monto: number;
  fechaPago: string;
  medio: MedioPago;
  /** Solo si el pago abre una cuota nueva: desde cuándo corre y cuánto es. */
  vigenteDesde: string | null;
  montoCuota: number | null;
}

export async function registrarPago(supabase: SupabaseClient, alumnaId: string, datos: DatosPago): Promise<void> {
  const { error } = await supabase.rpc("registrar_pago", {
    p_alumna_id: alumnaId,
    p_monto: datos.monto,
    p_fecha_pago: datos.fechaPago,
    p_medio: datos.medio,
    p_vigente_desde: datos.vigenteDesde,
    p_monto_cuota: datos.montoCuota,
  });
  if (error) throw new Error(mensajeDeError(error));
}

export async function anularPago(supabase: SupabaseClient, pagoId: string): Promise<void> {
  const { error } = await supabase.rpc("anular_pago", { p_pago_id: pagoId });
  if (error) throw new Error(mensajeDeError(error));
}
