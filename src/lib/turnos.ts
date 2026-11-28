// Turnos fijos de clases (la grilla del cuaderno de Yani).
//
// Un turno se repite todas las semanas: días + horario + cupo + precio.
// Yani los ajusta mes a mes desde /admin/turnos. El cupo lo controla la base
// (no deja pasar del cupo del turno en ningún día) y desactivar un turno no
// borra nada: solo deja de aparecer.

import type { SupabaseClient } from "@supabase/supabase-js";
import { DIAS_SEMANA } from "@/lib/dias";
import { mensajeDeError } from "@/lib/errores";

export interface Turno {
  id: string;
  nombre: string | null; // null en los comunes; "Kids" en los de chicos
  dias: string[]; // ["lunes", "miercoles", "viernes"]
  horario: string; // "19:30"
  cupo: number;
  precio: number | null; // null = todavía sin precio cargado
  activo: boolean;
}

export const CUPO_SUGERIDO = 13;

/** Días que se pueden elegir para un turno (lunes a sábado). */
export const DIAS_TURNO = DIAS_SEMANA.slice(0, 6);

/** ["lunes", "miercoles", "viernes"] -> "L-M-V" (como lo anota Yani: en L-M-V la M es miércoles). */
export function abreviarDias(dias: string[]): string {
  return DIAS_SEMANA.filter((d) => dias.includes(d.clave))
    .map((d) => d.etiqueta[0])
    .join("-");
}

/** "Kids · L-M-V 18:30" o "M-J 09:00". */
export function etiquetaTurno(turno: Pick<Turno, "nombre" | "dias" | "horario">): string {
  const prefijo = turno.nombre?.trim() ? `${turno.nombre.trim()} · ` : "";
  return `${prefijo}${abreviarDias(turno.dias)} ${turno.horario}`;
}

/** Orden de la lista: primero L-M-V, después M-J; dentro, por horario. */
export function compararTurnos(a: Turno, b: Turno): number {
  const primerDia = (t: Turno) => DIAS_SEMANA.findIndex((d) => t.dias.includes(d.clave));
  return primerDia(a) - primerDia(b) || a.horario.localeCompare(b.horario) || (a.nombre ?? "").localeCompare(b.nombre ?? "");
}

export async function obtenerTurnos(supabase: SupabaseClient): Promise<Turno[]> {
  const { data, error } = await supabase.from("turnos").select("id, nombre, dias, horario, cupo, precio, activo");
  if (error) throw new Error(mensajeDeError(error));
  return ((data ?? []) as Turno[]).sort(compararTurnos);
}

export interface DatosTurno {
  nombre: string;
  dias: string[];
  horario: string;
  cupo: number;
  precio: number | null;
  activo: boolean;
}

/**
 * Crea o edita un turno. Si cambia el precio y `actualizarMontos` es true, la
 * base también actualiza a las alumnas que pagaban el precio anterior (corre
 * desde su próxima cuota; las cuotas ya creadas no cambian).
 */
export async function guardarTurno(
  supabase: SupabaseClient,
  id: string | null,
  datos: DatosTurno,
  actualizarMontos: boolean
): Promise<string> {
  const { data, error } = await supabase.rpc("guardar_turno", {
    p_id: id,
    p_nombre: datos.nombre.trim(),
    p_dias: datos.dias,
    p_horario: datos.horario,
    p_cupo: datos.cupo,
    p_precio: datos.precio,
    p_activo: datos.activo,
    p_actualizar_montos: actualizarMontos,
  });
  if (error) throw new Error(mensajeDeError(error));
  return data as string;
}
