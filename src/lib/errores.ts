// Traducción de errores de Supabase a mensajes que Yani entienda.
// Se usa en alumnas, turnos y extras.

export function mensajeDeError(error: { message: string }): string {
  // Los errores propios (cupo lleno, montos, etc.) ya vienen escritos para Yani desde la base.
  if (error.message.startsWith("JCY:")) return error.message.slice(4).trim();
  if (error.message.includes("Failed to fetch") || error.message.includes("NetworkError")) {
    return "No hay conexión. Revisá internet y probá de nuevo.";
  }
  return "Algo falló al guardar (" + error.message + "). Probá de nuevo.";
}
