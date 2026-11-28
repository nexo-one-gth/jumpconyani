import Link from "next/link";

const PANTALLAS = [
  { href: "/admin/alumnas", clave: "alumnas", etiqueta: "Alumnas y cobros" },
  { href: "/admin/turnos", clave: "turnos", etiqueta: "Turnos" },
  { href: "/admin/cierres", clave: "cierres", etiqueta: "Cierres" },
  { href: "/admin/eventos", clave: "eventos", etiqueta: "Eventos" },
] as const;

/**
 * Nav simple entre las pantallas del panel.
 *
 * "Precios y textos" (/admin/precios-textos) quedó fuera del menú porque por
 * ahora no se usa, pero la página sigue existiendo: la landing todavía lee esa
 * configuración (Hero y Tienda). Para volver a mostrarla, sumarla acá.
 */
/** `actual` puede ser una pantalla que no está en el menú (queda sin marcar). */
export default function NavPanel({ actual }: { actual: string }) {
  return (
    <nav aria-label="Pantallas del panel" className="mt-4 flex gap-x-4 overflow-x-auto border-b border-zinc-200">
      {PANTALLAS.map((pantalla) =>
        pantalla.clave === actual ? (
          <span
            key={pantalla.clave}
            aria-current="page"
            className="-mb-px flex h-11 shrink-0 items-center border-b-2 border-marca-negro px-1 text-sm font-semibold text-marca-negro"
          >
            {pantalla.etiqueta}
          </span>
        ) : (
          <Link
            key={pantalla.clave}
            href={pantalla.href}
            className="-mb-px flex h-11 shrink-0 items-center rounded-md border-b-2 border-transparent px-1 text-sm font-medium text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-marca-negro active:text-marca-negro"
          >
            {pantalla.etiqueta}
          </Link>
        )
      )}
    </nav>
  );
}
