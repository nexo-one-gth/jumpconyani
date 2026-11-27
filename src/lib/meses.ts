// Meses de cobro (panel de Yani).
//
// Las cuotas son por mes calendario. Un "período" es el primer día del mes en
// formato "2026-12-01". Yani abre cada mes desde Turnos eligiendo qué turnos
// se dan; al abrirlo la base genera una cuota por cada alumna de esos turnos
// (`abrir_mes`). Un turno se puede habilitar o deshabilitar después en un mes
// ya abierto (`habilitar_turno_mes`). La cuota vence el día 10.

import type { SupabaseClient } from "@supabase/supabase-js";
import { mensajeDeError } from "@/lib/errores";

const NOMBRES_MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

export interface MesAbierto {
  periodo: string; // "2026-12-01"
  turnoIds: string[]; // turnos que se dan ese mes
}

/** Período del mes en curso ("2026-11-01"), en el huso horario del dispositivo. */
export function periodoActual(): string {
  const hoy = new Date();
  return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-01`;
}

/** Período del mes de una fecha: "2026-11-27" -> "2026-11-01". */
export function periodoDeFecha(fechaISO: string): string {
  return fechaISO.slice(0, 8) + "01";
}

/** sumarMeses("2026-12-01", 1) -> "2027-01-01". */
export function sumarMeses(periodo: string, meses: number): string {
  const [anio, mes] = periodo.split("-").map(Number);
  const fecha = new Date(anio, mes - 1 + meses, 1);
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}-01`;
}

/** "2026-12-01" -> "diciembre 2026". */
export function nombreMes(periodo: string): string {
  const [anio, mes] = periodo.split("-").map(Number);
  return `${NOMBRES_MESES[mes - 1]} ${anio}`;
}

/** "2026-12-01" -> "diciembre" (con el año solo si no es el año en curso). */
export function nombreMesCorto(periodo: string): string {
  const [anio, mes] = periodo.split("-").map(Number);
  return anio === new Date().getFullYear() ? NOMBRES_MESES[mes - 1] : `${NOMBRES_MESES[mes - 1]} ${anio}`;
}

/** "diciembre 2026" -> "Diciembre 2026". */
export function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export async function obtenerMeses(supabase: SupabaseClient): Promise<MesAbierto[]> {
  const { data, error } = await supabase.from("meses").select("periodo, turnos_mes(turno_id)").order("periodo");
  if (error) throw new Error(mensajeDeError(error));
  return ((data ?? []) as { periodo: string; turnos_mes: { turno_id: string }[] | null }[]).map((m) => ({
    periodo: m.periodo,
    turnoIds: (m.turnos_mes ?? []).map((t) => t.turno_id),
  }));
}

/** Abre un mes con los turnos elegidos. Devuelve cuántas cuotas se generaron. */
export async function abrirMes(supabase: SupabaseClient, periodo: string, turnoIds: string[]): Promise<number> {
  const { data, error } = await supabase.rpc("abrir_mes", { p_periodo: periodo, p_turnos: turnoIds });
  if (error) throw new Error(mensajeDeError(error));
  return data as number;
}

/**
 * Habilita o deshabilita un turno en un mes abierto. Habilitar genera las
 * cuotas de sus alumnas; deshabilitar borra las que no tienen pagos (si alguna
 * ya tiene pagos, la base no deja). Devuelve cuántas cuotas se crearon o borraron.
 */
export async function habilitarTurnoMes(
  supabase: SupabaseClient,
  periodo: string,
  turnoId: string,
  habilitado: boolean
): Promise<number> {
  const { data, error } = await supabase.rpc("habilitar_turno_mes", {
    p_periodo: periodo,
    p_turno_id: turnoId,
    p_habilitado: habilitado,
  });
  if (error) throw new Error(mensajeDeError(error));
  return data as number;
}
