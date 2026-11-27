import { redirect } from "next/navigation";

// La sección Planes (paquetes semanales) se sacó del sitio. Esta ruta queda
// solo para que los links que ya se compartieron no terminen en un 404.
export default function PaginaPlanes() {
  redirect("/");
}
