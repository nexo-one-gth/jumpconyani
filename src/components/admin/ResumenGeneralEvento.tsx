interface ResumenProfesoras {
  profesoras: number;
  alumnas: number;
  recaudado: number;
}

interface ResumenSponsors {
  sponsors: number;
  colaboradores: number;
}

interface Props {
  profesoras: ResumenProfesoras | null;
  sponsors: ResumenSponsors | null;
}

/**
 * Tarjeta con el total de gente involucrada en el evento (profesoras +
 * alumnas + sponsors + sus colaboradores) y el desglose por categoría.
 * No consulta la base: recibe los números ya calculados por
 * SeccionProfesoras y SeccionSponsorsEvento (evita repetir las mismas
 * consultas a Supabase para el mismo dato).
 *
 * El monto que se muestra es solo lo recaudado de alumnas: el aporte de
 * los sponsors es texto libre (puede ser plata o puede ser "10 remeras"),
 * así que no se suma como número.
 */
export default function ResumenGeneralEvento({ profesoras, sponsors }: Props) {
  const cargando = profesoras === null || sponsors === null;

  const desglose = [
    { etiqueta: "Profesoras", valor: profesoras?.profesoras ?? 0 },
    { etiqueta: "Alumnas", valor: profesoras?.alumnas ?? 0 },
    { etiqueta: "Sponsors", valor: sponsors?.sponsors ?? 0 },
    { etiqueta: "Colaboradores", valor: sponsors?.colaboradores ?? 0 },
  ];

  const total = desglose.reduce((suma, item) => suma + item.valor, 0);

  return (
    <div className="mt-6 rounded-2xl bg-marca-negro p-4 text-white">
      <p className="text-xs uppercase tracking-wide text-marca-rosa">Gente en este evento</p>

      {cargando ? (
        <p className="mt-2 text-sm text-zinc-300">Cargando resumen…</p>
      ) : (
        <>
          <p className="mt-1 font-titulo text-3xl uppercase">{total} personas</p>

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {desglose.map((item) => (
              <div key={item.etiqueta} className="rounded-xl bg-white/10 px-3 py-2">
                <p className="text-lg font-semibold">{item.valor}</p>
                <p className="text-xs text-zinc-300">{item.etiqueta}</p>
              </div>
            ))}
          </div>

          <p className="mt-3 text-sm text-zinc-300">
            ${profesoras!.recaudado.toLocaleString("es-AR")} recaudado de alumnas
          </p>
        </>
      )}
    </div>
  );
}
