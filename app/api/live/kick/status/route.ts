import { NextResponse } from "next/server";
import { datosParaTransmitirEnKick } from "@/lib/kick-live";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Si el canal de Kick esta conectado, y de donde salen la direccion y la clave.
 *
 * Sirve para dos cosas: que la pantalla pueda decir si Kick esta listo, y para comprobar la
 * conexion **sin crear ningun vivo** (mirar el estado no deberia gastar cupo de transmisiones).
 * Nunca devuelve los valores: solo si estan.
 */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) return NextResponse.json({ error: "Entra con Google para ver el canal." }, { status: 401 });

  try {
    const datos = await datosParaTransmitirEnKick();
    return NextResponse.json({
      alAire: "alAire" in datos ? Boolean((datos as { alAire?: boolean }).alAire) : false,
      conectado: true,
      hasClave: Boolean(datos.clave),
      hasServidor: Boolean(datos.servidor),
      origen: datos.origen,
      servidorEmpiezaCon: datos.servidor.split(":")[0],
      titulo: datos.titulo
    });
  } catch (error) {
    return NextResponse.json({
      conectado: false,
      error: error instanceof Error ? error.message : "No se pudo leer el canal de Kick."
    }, { status: 200 });
  }
}
