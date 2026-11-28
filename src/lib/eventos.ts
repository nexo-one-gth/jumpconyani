// Eventos (panel de Yani): masterclasses y salidas que se les cobran a las
// alumnas como extra. Son internos (no se muestran en el sitio).
//
// Cada evento tiene nombre, dirección, fecha, hora, valor y, si hay,
// transporte (salida, cupo y valor). Una alumna se anota desde su ficha
// (Agregar extra > Evento), eligiendo entre los vigentes; si va en el
// transporte, el extra suma su valor y ocupa un lugar del cupo.
//
// Tabla `eventos_cobro`; guardar/borrar con funciones de la base para
// validar el cupo del transporte. El módulo de eventos viejo (tabla `eventos`,
// con flyer, profesoras y sponsors) se ocultó; sus datos quedan en la base.

import type { SupabaseClient } from "@supabase/supabase-js";
import { mensajeDeError } from "@/lib/errores";
import { formatearPesos, hoyISO, type Alumna } from "@/lib/alumnas";

export interface Evento {
  id: string;
  nombre: string;
  direccion: string;
  fecha: string; // "2026-12-13"
  hora: string | null; // "14:30"
  valor: number;
  transporte: boolean;
  transporteSalida: string | null;
  transporteCupo: number | null;
  transporteValor: number | null;
}

export interface DatosEvento {
  nombre: string;
  direccion: string;
  fecha: string;
  hora: string | null;
  valor: number;
  transporte: boolean;
  transporteSalida: string;
  transporteCupo: number | null;
  transporteValor: number | null;
}

interface FilaEvento {
  id: string;
  nombre: string;
  direccion: string;
  fecha: string;
  hora: string | null;
  valor: number;
  transporte: boolean;
  transporte_salida: string | null;
  transporte_cupo: number | null;
  transporte_valor: number | null;
}

/** Vigente = de hoy en adelante. */
export function esVigente(evento: Evento, hoy: string = hoyISO()): boolean {
  return evento.fecha >= hoy;
}

const DIAS_SEMANA_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "sáb 13 dic · 14:30 hs" */
export function fechaEvento(evento: Pick<Evento, "fecha" | "hora">): string {
  const [anio, mes, dia] = evento.fecha.split("-").map(Number);
  const diaSemana = DIAS_SEMANA_CORTOS[new Date(anio, mes - 1, dia).getDay()];
  const texto = `${diaSemana} ${dia} ${MESES_CORTOS[mes - 1]}${anio !== new Date().getFullYear() ? ` ${anio}` : ""}`;
  return evento.hora ? `${texto} · ${evento.hora} hs` : texto;
}

/** "$10.000" o "Gratis". */
export function valorEvento(valor: number): string {
  return valor > 0 ? formatearPesos(valor) : "Gratis";
}

export interface Anotada {
  alumna: Alumna;
  extraId: string;
  conTransporte: boolean;
  monto: number;
  pagado: number;
  saldo: number;
}

/** Alumnas anotadas a cada evento (por sus extras), ordenadas por nombre. */
export function anotadasPorEvento(alumnas: Alumna[]): Map<string, Anotada[]> {
  const mapa = new Map<string, Anotada[]>();
  for (const alumna of alumnas) {
    for (const extra of alumna.extras) {
      if (!extra.eventoId) continue;
      const lista = mapa.get(extra.eventoId) ?? [];
      lista.push({
        alumna,
        extraId: extra.id,
        conTransporte: extra.conTransporte,
        monto: extra.monto,
        pagado: extra.pagado,
        saldo: extra.saldo,
      });
      mapa.set(extra.eventoId, lista);
    }
  }
  for (const lista of mapa.values()) lista.sort((a, b) => a.alumna.nombre.localeCompare(b.alumna.nombre, "es"));
  return mapa;
}

/** Lugares ocupados del transporte de un evento. */
export function ocupadosTransporte(anotadas: Anotada[] | undefined): number {
  return (anotadas ?? []).filter((a) => a.conTransporte).length;
}

export async function obtenerEventos(supabase: SupabaseClient): Promise<Evento[]> {
  const { data, error } = await supabase
    .from("eventos_cobro")
    .select("id, nombre, direccion, fecha, hora, valor, transporte, transporte_salida, transporte_cupo, transporte_valor")
    .order("fecha");
  if (error) throw new Error(mensajeDeError(error));
  return ((data ?? []) as FilaEvento[]).map((e) => ({
    id: e.id,
    nombre: e.nombre,
    direccion: e.direccion,
    fecha: e.fecha,
    hora: e.hora,
    valor: e.valor,
    transporte: e.transporte,
    transporteSalida: e.transporte_salida,
    transporteCupo: e.transporte_cupo,
    transporteValor: e.transporte_valor,
  }));
}

export async function guardarEvento(supabase: SupabaseClient, id: string | null, datos: DatosEvento): Promise<string> {
  const { data, error } = await supabase.rpc("guardar_evento_cobro", {
    p_id: id,
    p_nombre: datos.nombre.trim(),
    p_direccion: datos.direccion.trim(),
    p_fecha: datos.fecha,
    p_hora: datos.hora || null,
    p_valor: datos.valor,
    p_transporte: datos.transporte,
    p_transporte_salida: datos.transporteSalida.trim(),
    p_transporte_cupo: datos.transporteCupo,
    p_transporte_valor: datos.transporteValor,
  });
  if (error) throw new Error(mensajeDeError(error));
  return data as string;
}

export async function borrarEvento(supabase: SupabaseClient, id: string): Promise<void> {
  const { error } = await supabase.rpc("borrar_evento_cobro", { p_id: id });
  if (error) throw new Error(mensajeDeError(error));
}
