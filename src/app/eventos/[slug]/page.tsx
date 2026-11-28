import { redirect } from "next/navigation";

// Las páginas públicas de cada evento se sacaron del sitio (los eventos ahora
// son internos, para cobrar extras). La ruta queda para que los links que ya
// se compartieron no terminen en un 404.
export default function PaginaEvento() {
  redirect("/");
}
