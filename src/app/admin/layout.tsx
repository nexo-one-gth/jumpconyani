import Image from "next/image";
import type { ReactNode } from "react";

/**
 * Layout del panel: la foto de Yani queda fija de fondo, casi transparente,
 * para que se vea sin quitarle legibilidad a las listas y los montos. Las
 * ventanas (HojaInferior) y los bloques con fondo propio la tapan.
 * Para cambiar la foto, reemplazar public/panel/fondo-yani.webp.
 */
export default function LayoutPanel({ children }: { children: ReactNode }) {
  return (
    <>
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0">
        <Image
          src="/panel/fondo-yani.webp"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover object-[50%_25%] opacity-[0.10]"
        />
      </div>
      <div className="relative z-[1] flex flex-1 flex-col tabular-nums">{children}</div>
    </>
  );
}
