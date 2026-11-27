// Extras de cada alumna: lo que paga aparte de la cuota.
// - evento: participación en un evento o masterclass
// - indumentaria: conjuntos, remeras u otros productos
//
// Cada extra tiene un monto y se puede pagar en partes (los pagos van a la
// misma tabla `pagos` que las cuotas, con `extra_id`). No está conectado al
// módulo de eventos del sitio.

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
