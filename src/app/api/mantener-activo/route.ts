import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";

// Supabase (plan gratis) pausa el proyecto si pasa 7 días sin actividad, y
// mientras está pausado el sitio no muestra horarios y el panel no anda.
// Vercel llama a esta ruta una vez por día (ver vercel.json) y hace una
// consulta mínima a una tabla pública para que eso no pase.
//
// Si en Vercel está definida la variable CRON_SECRET, Vercel la manda sola
// en el header Authorization y acá se exige; si no está, la ruta igual es
// inofensiva (solo lee un dato que ya es público en la home).

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const secreto = process.env.CRON_SECRET;
  if (secreto && request.headers.get("authorization") !== `Bearer ${secreto}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  const { error } = await supabase.from("configuracion_home").select("id").limit(1);

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, revisado: new Date().toISOString() });
}
