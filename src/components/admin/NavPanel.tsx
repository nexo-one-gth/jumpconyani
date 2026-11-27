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
    <nav className="mt-4 flex flex-wrap gap-x-4 gap-y-1">
      {PANTALLAS.map((pantalla) =>
        pantalla.clave === actual ? (
          <span key={pantalla.clave} className="text-sm font-semibold text-marca-negro">
            {pantalla.etiqueta}
          </span>
        ) : (
          <Link key={pantalla.clave} href={pantalla.href} className="text-sm font-medium text-marca-rojo">
            {pantalla.etiqueta}
          </Link>
        )
      )}
    </nav>
  );
}
