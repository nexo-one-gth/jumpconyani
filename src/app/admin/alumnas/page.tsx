"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { crearClienteSupabase } from "@/lib/supabase/client";
import { NOMBRE_MARCA } from "@/lib/contacto";
import {
  agruparPorTurno,
  anularPago,
  calcularEstado,
  cambiarActiva,
  CUPO_POR_CLASE,
  diasDeLaAlumnaEnTurno,
  obtenerAlumnas,
  type Alumna,
} from "@/lib/alumnas";
import NavPanel from "@/components/admin/NavPanel";
import TarjetaAlumna from "@/components/admin/alumnas/TarjetaAlumna";
import FormularioAlumna, { type OpcionPaquete } from "@/components/admin/alumnas/FormularioAlumna";
import FormularioPago from "@/components/admin/alumnas/FormularioPago";

type Filtro = "todas" | "para_cobrar";

/** Normaliza para buscar sin importar tildes ni mayúsculas. */
function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export default function PanelAlumnas() {
  const router = useRouter();
  const supabase = useMemo(() => crearClienteSupabase(), []);

  const [alumnas, setAlumnas] = useState<Alumna[] | null>(null);
  const [paquetes, setPaquetes] = useState<OpcionPaquete[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [verBajas, setVerBajas] = useState(false);

  const [editando, setEditando] = useState<Alumna | "nueva" | null>(null);
  const [cobrando, setCobrando] = useState<Alumna | null>(null);

  const [claveRecarga, setClaveRecarga] = useState(0);
  const recargar = useCallback(() => setClaveRecarga((c) => c + 1), []);

  useEffect(() => {
    let vigente = true;
    Promise.all([
      obtenerAlumnas(supabase),
      supabase.from("paquetes_semanales").select("id, clases_por_semana, precio, horarios").order("clases_por_semana"),
    ])
      .then(([listaAlumnas, respuestaPaquetes]) => {
        if (!vigente) return;
        setAlumnas(listaAlumnas);
        setPaquetes(
          (respuestaPaquetes.data ?? []).map((p) => ({
            id: p.id,
            clasesPorSemana: p.clases_por_semana,
            precio: p.precio,
            horarios: p.horarios ?? [],
          }))
        );
        setError(null);
      })
      .catch((e: unknown) => {
        if (!vigente) return;
        setAlumnas((actual) => actual ?? []);
        setError(
          "No se pudo cargar la lista de alumnas. Revisá la conexión y recargá la página. (" +
            (e instanceof Error ? e.message : "error desconocido") +
            ")"
        );
      });
    return () => {
      vigente = false;
    };
  }, [supabase, claveRecarga]);

  const activas = useMemo(() => (alumnas ?? []).filter((a) => a.activa), [alumnas]);
  const bajas = useMemo(() => (alumnas ?? []).filter((a) => !a.activa), [alumnas]);

  const visibles = useMemo(() => {
    const texto = normalizar(busqueda.trim());
    return activas.filter((alumna) => {
      if (texto && !normalizar(alumna.nombre).includes(texto)) return false;
      if (filtro === "para_cobrar") {
        const tipo = calcularEstado(alumna).tipo;
        return tipo === "debe_saldo" || tipo === "vencida" || tipo === "sin_pagos" || tipo === "por_vencer";
      }
      return true;
    });
  }, [activas, busqueda, filtro]);

  const { turnos, sinTurno } = useMemo(() => agruparPorTurno(visibles), [visibles]);
  const cantidadParaCobrar = useMemo(
    () =>
      activas.filter((a) => ["debe_saldo", "vencida", "sin_pagos", "por_vencer"].includes(calcularEstado(a).tipo)).length,
    [activas]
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

  function alCambiarActiva(alumna: Alumna, activa: boolean) {
    if (!activa && !confirm(`¿Dar de baja a ${alumna.nombre}? Libera su lugar. Sus pagos quedan guardados y la podés reactivar.`)) return;
    ejecutar(
      () => cambiarActiva(supabase, alumna.id, activa),
      activa ? `${alumna.nombre} volvió a estar activa.` : `${alumna.nombre} quedó dada de baja.`
    );
  }

  function alAnularPago(alumna: Alumna, pagoId: string) {
    if (!confirm(`¿Borrar este pago de ${alumna.nombre}? Usalo solo si lo cargaste por error.`)) return;
    ejecutar(() => anularPago(supabase, pagoId), "Pago borrado.");
  }

  function propsTarjeta(alumna: Alumna) {
    return {
      alumna,
      ocupado,
      onCobrar: () => setCobrando(alumna),
      onEditar: () => setEditando(alumna),
      onCambiarActiva: (activa: boolean) => alCambiarActiva(alumna, activa),
      onAnularPago: (pagoId: string) => alAnularPago(alumna, pagoId),
    };
  }

  async function cerrarSesion() {
    await supabase.auth.signOut();
    router.push("/admin/login");
    router.refresh();
  }

  return (
    <main className="min-h-full px-4 pb-28 pt-6">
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

      <input
        type="search"
        value={busqueda}
        onChange={(e) => setBusqueda(e.target.value)}
        placeholder="Buscar alumna"
        aria-label="Buscar alumna por nombre"
        className="mt-4 h-11 w-full rounded-full border border-zinc-300 px-4 text-base"
      />

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => setFiltro("todas")}
          aria-pressed={filtro === "todas"}
          className={[
            "flex h-11 flex-1 items-center justify-center rounded-full text-sm font-medium",
            filtro === "todas" ? "bg-marca-negro text-white" : "border border-zinc-300 text-zinc-600",
          ].join(" ")}
        >
          Todas ({activas.length})
        </button>
        <button
          type="button"
          onClick={() => setFiltro("para_cobrar")}
          aria-pressed={filtro === "para_cobrar"}
          className={[
            "flex h-11 flex-1 items-center justify-center rounded-full text-sm font-medium",
            filtro === "para_cobrar" ? "bg-marca-negro text-white" : "border border-zinc-300 text-zinc-600",
          ].join(" ")}
        >
          Para cobrar ({cantidadParaCobrar})
        </button>
      </div>

      {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-marca-rojo">{error}</p>}
      {aviso && <p className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-700">{aviso}</p>}

      {alumnas === null && <p className="mt-6 text-sm text-zinc-500">Cargando…</p>}

      {alumnas !== null && activas.length === 0 && !error && (
        <p className="mt-6 rounded-xl bg-zinc-50 p-4 text-sm text-zinc-500">
          Todavía no cargaste alumnas. Tocá &quot;Nueva alumna&quot; para empezar.
        </p>
      )}

      {alumnas !== null && activas.length > 0 && visibles.length === 0 && (
        <p className="mt-6 rounded-xl bg-zinc-50 p-4 text-sm text-zinc-500">
          {filtro === "para_cobrar" && !busqueda ? "Nadie debe nada. 🎉" : "No hay alumnas que coincidan."}
        </p>
      )}

      <div className="mt-4 flex flex-col gap-4">
        {turnos.map((turno) => (
          <section key={turno.clave} className="rounded-2xl border border-zinc-200 px-3 pt-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-marca-negro">{turno.etiqueta}</h2>
              <span
                className={`shrink-0 text-xs font-medium ${turno.ocupacionMaxima >= CUPO_POR_CLASE ? "text-marca-rojo" : "text-zinc-500"}`}
              >
                {turno.ocupacionMaxima}/{CUPO_POR_CLASE} lugares
              </span>
            </div>
            <ul className="mt-1">
              {turno.alumnas.map((alumna) => (
                <TarjetaAlumna
                  key={alumna.id}
                  {...propsTarjeta(alumna)}
                  detalleDias={diasDeLaAlumnaEnTurno(alumna, turno)}
                />
              ))}
            </ul>
          </section>
        ))}

        {sinTurno.length > 0 && (
          <section className="rounded-2xl border border-dashed border-zinc-300 px-3 pt-3">
            <h2 className="text-sm font-semibold text-zinc-600">Sin días asignados</h2>
            <ul className="mt-1">
              {sinTurno.map((alumna) => (
                <TarjetaAlumna key={alumna.id} {...propsTarjeta(alumna)} />
              ))}
            </ul>
          </section>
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
            {verBajas && (
              <ul className="rounded-2xl border border-zinc-200 px-3">
                {bajas.map((alumna) => (
                  <TarjetaAlumna key={alumna.id} {...propsTarjeta(alumna)} />
                ))}
              </ul>
            )}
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
          paquetes={paquetes}
          onCerrar={() => setEditando(null)}
          onGuardada={() => {
            setAviso(editando === "nueva" ? "Alumna agregada." : "Cambios guardados.");
            setEditando(null);
            recargar();
          }}
        />
      )}

      {cobrando && (
        <FormularioPago
          supabase={supabase}
          alumna={cobrando}
          onCerrar={() => setCobrando(null)}
          onRegistrado={() => {
            setAviso(`Pago de ${cobrando.nombre} registrado.`);
            setCobrando(null);
            recargar();
          }}
        />
      )}
    </main>
  );
}
