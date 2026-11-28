// Extras de cada alumna: lo que paga aparte de la cuota.
// - evento: participación en un evento o masterclass
// - indumentaria: conjuntos, remeras u otros productos
//
// Cada extra tiene un monto y se puede pagar en partes (los pagos van a la
// misma tabla `pagos` que las cuotas, con `extra_id`).
//
// Un extra tipo evento puede estar vinculado a un evento de la pantalla
// Eventos (`eventoId`, ver src/lib/eventos.ts): el nombre y la fecha salen del
// evento y, si va en el transporte (`conTransporte`), ocupa un lugar del cupo.
// Esos se guardan con `guardarExtraEvento`; los sueltos, con `guardarExtra`.

import type { SupabaseClient } from "@supabase/supabase-js";
import { mensajeDeError } from "@/lib/errores";
import type { MedioPago } from "@/lib/alumnas";

export type TipoExtra = "evento" | "indumentaria";

export const ETIQUETA_TIPO_EXTRA: Record<TipoExtra, string> = {
  evento: "Evento",
  indumentaria: "Indumentaria",
};

export interface Extra {
  id: string;
  tipo: TipoExtra;
  concepto: string;
  monto: number;
  fecha: string; // "2026-11-20"
  eventoId: string | null; // vinculado a un evento de la pantalla Eventos
  conTransporte: boolean;
  pagado: number;
  saldo: number;
}

export interface DatosExtra {
  tipo: TipoExtra;
  concepto: string;
  monto: number;
  fecha: string;
}

export async function guardarExtra(
  supabase: SupabaseClient,
  id: string | null,
  alumnaId: string,
  datos: DatosExtra
): Promise<string> {
  const { data, error } = await supabase.rpc("guardar_extra", {
    p_id: id,
    p_alumna_id: alumnaId,
    p_tipo: datos.tipo,
    p_concepto: datos.concepto.trim(),
    p_monto: datos.monto,
    p_fecha: datos.fecha,
  });
  if (error) throw new Error(mensajeDeError(error));
  return data as string;
}

/**
 * Anota a una alumna a un evento (o edita su anotación). Si `monto` es null,
 * la base lo calcula: valor del evento + transporte si va.
 */
export async function guardarExtraEvento(
  supabase: SupabaseClient,
  id: string | null,
  alumnaId: string,
  datos: { eventoId: string; conTransporte: boolean; monto: number | null }
): Promise<string> {
  const { data, error } = await supabase.rpc("guardar_extra_evento", {
    p_id: id,
    p_alumna_id: alumnaId,
    p_evento_id: datos.eventoId,
    p_con_transporte: datos.conTransporte,
    p_monto: datos.monto,
  });
  if (error) throw new Error(mensajeDeError(error));
  return data as string;
}

export async function borrarExtra(supabase: SupabaseClient, id: string): Promise<void> {
  const { error } = await supabase.rpc("borrar_extra", { p_id: id });
  if (error) throw new Error(mensajeDeError(error));
}

export async function registrarPagoExtra(
  supabase: SupabaseClient,
  extraId: string,
  datos: { monto: number; fechaPago: string; medio: MedioPago }
): Promise<void> {
  const { error } = await supabase.rpc("registrar_pago_extra", {
    p_extra_id: extraId,
    p_monto: datos.monto,
    p_fecha_pago: datos.fechaPago,
    p_medio: datos.medio,
  });
  if (error) throw new Error(mensajeDeError(error));
}
