// Cierres mensuales (tablero del panel de Yani).
//
// Para cada mes se miran dos cosas distintas:
// - Las cuotas DEL mes: cuánto había que cobrar (esperado), cuánto se cobró de
//   esas cuotas (aunque se haya pagado después) y cuánto falta.
// - La caja del mes: todo lo que entró con fecha de pago en ese mes (cuotas de
//   cualquier mes, clases sueltas y extras), separado por medio de pago.
//
// Se calcula en el navegador con lo que ya trae obtenerAlumnas (incluye las
// dadas de baja, porque su deuda y sus pagos cuentan para el cierre).

import type { Alumna } from "@/lib/alumnas";
import { periodoDeFecha, type MesAbierto } from "@/lib/meses";

export interface CierreTurno {
  turnoId: string;
  esperado: number;
  cobrado: number;
  cuotas: number;
  pagas: number;
}

export interface Deudora {
  alumnaId: string;
  nombre: string;
  saldo: number;
}

export interface CierreMes {
  periodo: string;
  abierto: boolean;
  esperado: number;
  cobrado: number;
  pendiente: number;
  cuotas: number;
  pagas: number; // cuotas con saldo 0
  porTurno: CierreTurno[];
  deudoras: Deudora[]; // de mayor a menor deuda
  caja: {
    total: number;
    efectivo: number;
    transferencia: number;
    cuotas: number;
    clases: number;
    extras: number;
  };
}

function cierreVacio(periodo: string, abierto: boolean): CierreMes {
  return {
    periodo,
    abierto,
    esperado: 0,
    cobrado: 0,
    pendiente: 0,
    cuotas: 0,
    pagas: 0,
    porTurno: [],
    deudoras: [],
    caja: { total: 0, efectivo: 0, transferencia: 0, cuotas: 0, clases: 0, extras: 0 },
  };
}

/** Un cierre por cada mes abierto, con cuotas o con pagos; del más nuevo al más viejo. */
export function calcularCierres(alumnas: Alumna[], meses: MesAbierto[]): CierreMes[] {
  const cierres = new Map<string, CierreMes>();
  const abiertos = new Set(meses.map((m) => m.periodo));
  const cierre = (periodo: string) => {
    let c = cierres.get(periodo);
    if (!c) {
      c = cierreVacio(periodo, abiertos.has(periodo));
      cierres.set(periodo, c);
    }
    return c;
  };
  for (const periodo of abiertos) cierre(periodo);

  for (const alumna of alumnas) {
    const deudaPorMes = new Map<string, number>();

    for (const suscripcion of alumna.suscripciones) {
      for (const cuota of suscripcion.cuotas) {
        const c = cierre(cuota.periodo);
        c.esperado += cuota.monto;
        c.cobrado += cuota.pagado;
        c.cuotas += 1;
        if (cuota.saldo <= 0) c.pagas += 1;
        else deudaPorMes.set(cuota.periodo, (deudaPorMes.get(cuota.periodo) ?? 0) + cuota.saldo);

        let t = c.porTurno.find((x) => x.turnoId === suscripcion.turnoId);
        if (!t) {
          t = { turnoId: suscripcion.turnoId, esperado: 0, cobrado: 0, cuotas: 0, pagas: 0 };
          c.porTurno.push(t);
        }
        t.esperado += cuota.monto;
        t.cobrado += cuota.pagado;
        t.cuotas += 1;
        if (cuota.saldo <= 0) t.pagas += 1;
      }
    }

    for (const [periodo, saldo] of deudaPorMes) {
      cierre(periodo).deudoras.push({ alumnaId: alumna.id, nombre: alumna.nombre, saldo });
    }

    for (const pago of alumna.pagos) {
      const caja = cierre(periodoDeFecha(pago.fechaPago)).caja;
      caja.total += pago.monto;
      caja[pago.medio] += pago.monto;
      if (pago.extraId) caja.extras += pago.monto;
      else if (pago.cuotaId) caja.cuotas += pago.monto;
      else caja.clases += pago.monto;
    }
  }

  for (const c of cierres.values()) {
    c.pendiente = c.esperado - c.cobrado;
    c.deudoras.sort((a, b) => b.saldo - a.saldo || a.nombre.localeCompare(b.nombre, "es"));
  }
  return [...cierres.values()].sort((a, b) => b.periodo.localeCompare(a.periodo));
}
