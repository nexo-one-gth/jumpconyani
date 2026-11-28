"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import Icono from "@/components/admin/Icono";

// Ventanas abiertas, de la más vieja a la más nueva: Escape cierra solo la de arriba.
const pilaAbiertas: string[] = [];

/**
 * Panel que sube desde abajo (el formulario queda al alcance del pulgar).
 * Se cierra con el botón, tocando afuera o con Escape. Puede abrirse una
 * encima de otra (por ejemplo, cobrar desde la ficha). Sin librerías.
 */
export default function HojaInferior({
  titulo,
  onCerrar,
  children,
}: {
  titulo: string;
  onCerrar: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Foco: entra a la ventana al abrirla y vuelve a donde estaba al cerrarla.
    const enfocadoAntes = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.focus({ preventScroll: true });
    pilaAbiertas.push(id);
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      pilaAbiertas.splice(pilaAbiertas.indexOf(id), 1);
      document.body.style.overflow = overflowAnterior;
      if (enfocadoAntes?.isConnected) enfocadoAntes.focus({ preventScroll: true });
    };
  }, [id]);

  useEffect(() => {
    function alApretarTecla(evento: KeyboardEvent) {
      if (evento.key === "Escape" && pilaAbiertas[pilaAbiertas.length - 1] === id) onCerrar();
    }
    document.addEventListener("keydown", alApretarTecla);
    return () => document.removeEventListener("keydown", alApretarTecla);
  }, [id, onCerrar]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onClick={onCerrar}>
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white px-4 pb-6 pt-3 focus:outline-none"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-marca-negro">{titulo}</h2>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className="flex h-11 w-11 items-center justify-center rounded-full text-zinc-500 active:bg-zinc-100"
          >
            <Icono nombre="cerrar" />
          </button>
        </div>
        <div className="mt-2">{children}</div>
      </div>
    </div>
  );
}
