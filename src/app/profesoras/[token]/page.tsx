import { redirect } from "next/navigation";

// El formulario de profesoras de los eventos viejos se sacó junto con ese
// módulo (los datos quedan en la base). La ruta queda para no dar 404.
export default function PaginaProfesora() {
  redirect("/");
}
