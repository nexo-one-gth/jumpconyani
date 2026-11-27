import { redirect } from "next/navigation";

// La pantalla Horarios (clases fechadas del sitio público) se descartó: la
// grilla vive en Turnos. /admin queda como entrada al panel y manda a cobros.
export default function InicioPanel() {
  redirect("/admin/alumnas");
}
