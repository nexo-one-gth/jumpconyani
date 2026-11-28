"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { crearClienteSupabase } from "@/lib/supabase/client";
import { NOMBRE_MARCA } from "@/lib/contacto";
import {
  agruparPorTurno,
  anularPago,
  calcularEstado,
  cambiarActiva,
  necesitaCobro,
  obtenerAlumnas,
  quitarCuota,
  type Alumna,
  type Suscripcion,
} from "@/lib/alumnas";
import { etiquetaTurno, obtenerTurnos, type Turno } from "@/lib/turnos";
import type { Extra } from "@/lib/extras";
import { capitalizar, nombreMes, nombreMesCorto, obtenerMeses, periodoActual, type MesAbierto } from "@/lib/meses";
import { anotadasPorEvento, obtenerEventos, ocupadosTransporte, type Evento } from "@/lib/eventos";
import NavPanel from "@/components/admin/NavPanel";
import SelectorMes from "@/components/admin/SelectorMes";
import TarjetaAlumna from "@/components/admin/alumnas/TarjetaAlumna";
import FormularioAlumna from "@/components/admin/alumnas/FormularioAlumna";
import FormularioPago, { type DestinoCobro } from "@/components/admin/alumnas/FormularioPago";
import FormularioExtra from "@/components/admin/alumnas/FormularioExtra";
import FormularioBaja from "@/components/admin/alumnas/FormularioBaja";

type Filtro = "todas" | "para_cobrar";

/** Normaliza para buscar sin importar tildes ni mayúsculas. */
function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function SeccionLista({ titulo, detalle, alerta, children }: { titulo: string; detalle?: string; alerta?: boolean; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white/85 px-3 pt-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-marca-negro">{titulo}</h2>
        {detalle && (
          <span className={`shrink-0 text-xs font-medium ${alerta ? "text-marca-rojo" : "text-zinc-500"}`}>{detalle}</span>
        )}
      </div>
      <ul className="mt-1">{children}</ul>
    </section>
  );
}

export default function PanelAlumnas() {
  const router = useRouter();
  const supabase = useMemo(() => crearClienteSupabase(), []);

  const [alumnas, setAlumnas] = useState<Alumna[] | null>(null);
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [meses, setMeses] = useState<MesAbierto[]>([]);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [periodo, setPeriodo] = useState(periodoActual);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [verBajas, setVerBajas] = useState(false);

  const [editando, setEditando] = useState<Alumna | "nueva" | null>(null);
  const [cobrando, setCobrando] = useState<{ alumna: Alumna; destino?: DestinoCobro } | null>(null);
  const [extraEnEdicion, setExtraEnEdicion] = useState<{ alumna: Alumna; extra: Extra | null } | null>(null);
  const [dandoDeBaja, setDandoDeBaja] = useState<Alumna | null>(null);

  const [claveRecarga, setClaveRecarga] = useState(0);
  const recargar = useCallback(() => setClaveRecarga((c) => c + 1), []);

  useEffect(() => {
    let vigente = true;
    Promise.all([obtenerAlumnas(supabase), obtenerTurnos(supabase), obtenerMeses(supabase), obtenerEventos(supabase)])
      .then(([listaAlumnas, listaTurnos, listaMeses, listaEventos]) => {
        if (!vigente) return;
        setAlumnas(listaAlumnas);
        setTurnos(listaTurnos);
        setMeses(listaMeses);
        setEventos(listaEventos);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!vigente) return;
        setAlumnas((actual) => actual ?? []);
        setError(
          "No se pudo cargar la lista. Revisá la conexión y recargá la página. (" +
            (e instanceof Error ? e.message : "error desconocido") +
            ")"
        );
      });
    return () => {
      vigente = false;
    };
  }, [supabase, claveRecarga]);

  const turnosPorId = useMemo(() => new Map(turnos.map((t) => [t.id, t])), [turnos]);
  // Lugares ocupados del transporte de cada evento (sobre todas las alumnas, para el cupo).
  const ocupadosPorEvento = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const [eventoId, anotadas] of anotadasPorEvento(alumnas ?? [])) mapa.set(eventoId, ocupadosTransporte(anotadas));
    return mapa;
  }, [alumnas]);
  const mesAbierto = meses.find((m) => m.periodo === periodo) ?? null;
  const turnosDelMes = useMemo(() => (mesAbierto ? new Set(mesAbierto.turnoIds) : null), [mesAbierto]);
  const activas = useMemo(() => (alumnas ?? []).filter((a) => a.activa), [alumnas]);
  const bajas = useMemo(() => (alumnas ?? []).filter((a) => !a.activa), [alumnas]);
  const hayFiltro = busqueda.trim() !== "" || filtro === "para_cobrar";

  const visibles = useMemo(() => {
    const texto = normalizar(busqueda.trim());
    return activas.filter((alumna) => {
      if (texto && !normalizar(alumna.nombre).includes(texto)) return false;
      if (filtro === "para_cobrar") return necesitaCobro(calcularEstado(alumna, periodo).tipo);
      return true;
    });
  }, [activas, busqueda, filtro, periodo]);

  // Alumnas con turno que este mes no se da: no tienen cuota y no aparecen en "Para cobrar".
  // Se cuenta sobre todas (no solo las filtradas) para avisar arriba aunque haya búsqueda.
  const sinCuotaPorTurno = useMemo(
    () => (turnosDelMes ? agruparPorTurno(turnos, activas, activas, turnosDelMes).fueraDelMes.length : 0),
    [turnos, activas, turnosDelMes]
  );

  const { grupos, libres, sinTurno, fueraDelMes } = useMemo(
    () => agruparPorTurno(turnos, activas, visibles, turnosDelMes),
    [turnos, activas, visibles, turnosDelMes]
  );
  const cantidadParaCobrar = useMemo(
    () => activas.filter((a) => necesitaCobro(calcularEstado(a, periodo).tipo)).length,
    [activas, periodo]
  );

  async function ejecutar(accion: () => Promise<void>, textoOk: string) {
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      await accion();
      setAviso(textoOk);
      recargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo completar la acción.");
    } finally {
      setOcupado(false);
    }
  }

  function alAnularPago(alumna: Alumna, pagoId: string) {
    if (!confirm(`¿Borrar este pago de ${alumna.nombre}? Usalo solo si lo cargaste por error.`)) return;
    ejecutar(() => anularPago(supabase, pagoId), "Pago borrado.");
  }

  function alQuitarCuota(alumna: Alumna, cuotaId: string, detalle: string) {
    if (!confirm(`¿No cobrarle a ${alumna.nombre} ${detalle}? Se saca la cuota (por ejemplo, si ese mes no viene).`)) return;
    ejecutar(() => quitarCuota(supabase, cuotaId), `Listo: a ${alumna.nombre} no se le cobra ${detalle}.`);
  }

  function tarjeta(alumna: Alumna, suscripcion?: Suscripcion) {
    return (
      <TarjetaAlumna
        key={alumna.id + (suscripcion?.id ?? "")}
        alumna={alumna}
        suscripcion={suscripcion}
        periodo={periodo}
        turnosPorId={turnosPorId}
        ocupado={ocupado}
        onCobrar={(destino) => setCobrando({ alumna, destino })}
        onQuitarCuota={(cuotaId, detalle) => alQuitarCuota(alumna, cuotaId, detalle)}
        onEditar={() => setEditando(alumna)}
        onDarDeBaja={() => setDandoDeBaja(alumna)}
        onReactivar={() => ejecutar(() => cambiarActiva(supabase, alumna.id, true), `${alumna.nombre} volvió a estar activa.`)}
        onAnularPago={(pagoId) => alAnularPago(alumna, pagoId)}
        onAgregarExtra={() => setExtraEnEdicion({ alumna, extra: null })}
        onEditarExtra={(extra) => setExtraEnEdicion({ alumna, extra })}
      />
    );
  }

  async function cerrarSesion() {
    await supabase.auth.signOut();
    router.push("/admin/login");
    router.refresh();
  }

  function alTerminar(mensaje: string, esError = false) {
    if (esError) {
      setAviso(null);
      setError(mensaje);
    } else {
      setError(null);
      setAviso(mensaje);
    }
    recargar();
  }

  return (
    <main className="mx-auto w-full max-w-2xl min-h-full px-4 pb-28 pt-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-titulo text-xl uppercase text-marca-negro">Panel de {NOMBRE_MARCA}</h1>
          <p className="text-sm text-zinc-500">Alumnas y cobros</p>
        </div>
        <button
          type="button"
          onClick={cerrarSesion}
          className="flex h-11 items-center justify-center rounded-full border border-zinc-300 px-4 text-sm font-medium text-zinc-600 active:bg-zinc-100"
        >
          Cerrar sesión
        </button>
      </div>

      <NavPanel actual="alumnas" />

      <SelectorMes periodo={periodo} onCambiar={setPeriodo} detalle={mesAbierto ? "Abierto" : "Sin abrir"} />

      {alumnas !== null && !mesAbierto && (
        <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          {capitalizar(nombreMes(periodo))} todavía no está abierto: las cuotas del mes se generan cuando lo abrís en{" "}
          <Link href="/admin/turnos" className="font-semibold underline">
            Turnos
          </Link>
          . Igual podés cobrar: la cuota se crea en el momento.
        </p>
      )}

      {sinCuotaPorTurno > 0 && (
        <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          {sinCuotaPorTurno === 1 ? "1 alumna tiene" : `${sinCuotaPorTurno} alumnas tienen`} un turno que en {nombreMesCorto(periodo)}{" "}
          figura como que no se da: no tienen cuota y no aparecen en “Para cobrar”. Si sí se da, habilitalo en{" "}
          <Link href="/admin/turnos" className="font-semibold underline">
            Turnos
          </Link>
          .
        </p>
      )}

      <input
        type="search"
        value={busqueda}
        onChange={(e) => setBusqueda(e.target.value)}
        placeholder="Buscar alumna"
        aria-label="Buscar alumna por nombre"
        className="mt-4 h-11 w-full rounded-full border border-zinc-300 bg-white px-4 text-base"
      />

      <div className="mt-3 flex gap-2">
        {(
          [
            ["todas", `Todas (${activas.length})`],
            ["para_cobrar", `Para cobrar (${cantidadParaCobrar})`],
          ] as const
        ).map(([valor, texto]) => (
          <button
            key={valor}
            type="button"
            onClick={() => setFiltro(valor)}
            aria-pressed={filtro === valor}
            className={[
              "flex h-11 flex-1 items-center justify-center rounded-full text-sm font-medium",
              filtro === valor ? "bg-marca-negro text-white" : "border border-zinc-300 text-zinc-600",
            ].join(" ")}
          >
            {texto}
          </button>
        ))}
      </div>

      {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-marca-rojo">{error}</p>}
      {aviso && <p className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-700">{aviso}</p>}

      {alumnas === null && <p className="mt-6 text-sm text-zinc-500">Cargando…</p>}

      {alumnas !== null && turnos.length === 0 && !error && (
        <p className="mt-6 rounded-xl bg-zinc-50 p-4 text-sm text-zinc-500">
          No hay turnos cargados. Armá la grilla en la pantalla Turnos y después sumá alumnas.
        </p>
      )}

      {alumnas !== null && activas.length > 0 && visibles.length === 0 && (
        <p className="mt-6 rounded-xl bg-zinc-50 p-4 text-sm text-zinc-500">
          {filtro === "para_cobrar" && !busqueda ? "Nadie debe nada." : "No hay alumnas que coincidan."}
        </p>
      )}

      <div className="mt-4 flex flex-col gap-4">
        {alumnas !== null &&
          grupos
            .filter((g) => !hayFiltro || g.filas.length > 0)
            .map(({ turno, filas, ocupacion }) => (
              <SeccionLista
                key={turno.id}
                titulo={etiquetaTurno(turno)}
                detalle={`${ocupacion}/${turno.cupo} lugares`}
                alerta={ocupacion >= turno.cupo}
              >
                {filas.length === 0 && <li className="pb-3 text-sm text-zinc-400">Sin alumnas todavía.</li>}
                {filas.map(({ alumna, suscripcion }) => tarjeta(alumna, suscripcion))}
              </SeccionLista>
            ))}

        {libres.length > 0 && (
          <SeccionLista titulo="Libres (pagan por clase)" detalle="No ocupan lugar">
            {libres.map((alumna) => tarjeta(alumna))}
          </SeccionLista>
        )}

        {fueraDelMes.length > 0 && (
          <SeccionLista titulo={`Sus turnos no se dan en ${nombreMesCorto(periodo)}`} detalle="No se les cobra este mes">
            {fueraDelMes.map((alumna) => tarjeta(alumna))}
          </SeccionLista>
        )}

        {sinTurno.length > 0 && (
          <SeccionLista titulo="Sin turno asignado" detalle="Editalas y elegí un turno" alerta>
            {sinTurno.map((alumna) => tarjeta(alumna))}
          </SeccionLista>
        )}

        {bajas.length > 0 && (
          <section>
            <button
              type="button"
              onClick={() => setVerBajas((v) => !v)}
              aria-expanded={verBajas}
              className="h-11 text-sm text-zinc-500 underline"
            >
              {verBajas ? "Ocultar" : "Ver"} alumnas dadas de baja ({bajas.length})
            </button>
            {verBajas && <ul className="rounded-2xl border border-zinc-200 bg-white/85 px-3">{bajas.map((alumna) => tarjeta(alumna))}</ul>}
          </section>
        )}
      </div>

      {/* Acción principal al alcance del pulgar */}
      <div className="fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-white via-white to-transparent px-4 pb-4 pt-6">
        <button
          type="button"
          onClick={() => setEditando("nueva")}
          className="mx-auto flex h-12 w-full max-w-lg items-center justify-center rounded-full bg-marca-negro text-base font-semibold text-white"
        >
          + Nueva alumna
        </button>
      </div>

      {editando && (
        <FormularioAlumna
          supabase={supabase}
          alumna={editando === "nueva" ? null : editando}
          turnos={turnos}
          todasLasAlumnas={alumnas ?? []}
          onCerrar={() => setEditando(null)}
          onGuardada={() => {
            alTerminar(editando === "nueva" ? "Alumna agregada." : "Cambios guardados.");
            setEditando(null);
          }}
        />
      )}

      {cobrando && (
        <FormularioPago
          supabase={supabase}
          alumna={cobrando.alumna}
          periodo={periodo}
          turnosPorId={turnosPorId}
          destinoInicial={cobrando.destino}
          onCerrar={() => setCobrando(null)}
          onRegistrado={() => {
            alTerminar(`Pago de ${cobrando.alumna.nombre} registrado.`);
            setCobrando(null);
          }}
        />
      )}

      {extraEnEdicion && (
        <FormularioExtra
          supabase={supabase}
          alumnaId={extraEnEdicion.alumna.id}
          nombreAlumna={extraEnEdicion.alumna.nombre}
          extra={extraEnEdicion.extra}
          eventos={eventos}
          ocupadosTransporte={ocupadosPorEvento}
          eventosDeLaAlumna={new Set(extraEnEdicion.alumna.extras.flatMap((x) => (x.eventoId ? [x.eventoId] : [])))}
          onCerrar={() => setExtraEnEdicion(null)}
          onListo={(mensaje, esError) => {
            alTerminar(mensaje, esError);
            setExtraEnEdicion(null);
          }}
        />
      )}

      {dandoDeBaja && (
        <FormularioBaja
          supabase={supabase}
          alumna={dandoDeBaja}
          onCerrar={() => setDandoDeBaja(null)}
          onListo={() => {
            alTerminar(`${dandoDeBaja.nombre} quedó dada de baja.`);
            setDandoDeBaja(null);
          }}
        />
      )}
    </main>
  );
}
