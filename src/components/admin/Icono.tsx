/**
 * Íconos del panel, dibujados en SVG con el mismo trazo (antes eran
 * caracteres sueltos como ‹ › × ✓, cada uno de un tamaño y grosor distinto).
 * Toman el color del texto (currentColor). Decorativos: el botón que los
 * contiene lleva su propio aria-label.
 */
const TRAZOS = {
  izquierda: "M15 18l-6-6 6-6",
  derecha: "M9 18l6-6-6-6",
  cerrar: "M18 6L6 18M6 6l12 12",
  tilde: "M5 12l5 5L20 7",
} as const;

export type NombreIcono = keyof typeof TRAZOS;

export default function Icono({ nombre, className = "h-5 w-5" }: { nombre: NombreIcono; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={TRAZOS[nombre]} />
    </svg>
  );
}
