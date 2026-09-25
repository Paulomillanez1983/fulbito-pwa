import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import { pushDiagnostic, resolvePushConfig } from "@/lib/push-notifications";

/**
 * Alta y baja del dispositivo para recibir notificaciones.
 *
 * El navegador no puede suscribirse sin la clave publica VAPID, y despues hay
 * que guardar la suscripcion en algun lado: aca.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Devuelve la clave publica VAPID y si el envio esta configurado.
 *
 * La clave publica no es un secreto — el navegador la necesita para suscribirse
 * — pero se la damos por API y no con un `NEXT_PUBLIC_`: asi la privada no puede
 * filtrarse por accidente al bundle del cliente.
 */
export async function GET() {
  const config = resolvePushConfig(process.env);
  return NextResponse.json({
    configured: Boolean(config),
    publicKey: config?.publicKey ?? null,
    missing: pushDiagnostic(process.env).missing
  });
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Falta la configuracion de Supabase." }, { status: 503 });
  }

  const { data: userData, error: userError } = await supabase.auth.getUser();
  const user = userData?.user;
  if (userError || !user) {
    return NextResponse.json({ error: "Entra con Google para activar las notificaciones." }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown };
  };

  const endpoint = typeof body.endpoint === "string" ? body.endpoint.trim() : "";
  const p256dh = typeof body.keys?.p256dh === "string" ? body.keys.p256dh.trim() : "";
  const auth = typeof body.keys?.auth === "string" ? body.keys.auth.trim() : "";

  if (!endpoint.startsWith("https://") || !p256dh || !auth) {
    return NextResponse.json({ error: "La suscripcion del navegador vino incompleta." }, { status: 400 });
  }

  /**
   * LA ESCRITURA VA CON EL CLIENTE DE SERVICIO, Y ESTO ES EL ARREGLO MAS IMPORTANTE
   * DE TODA LA CADENA.
   *
   * Medido en la app instalada del telefono: guardar la suscripcion fallaba con
   *
   *   400 · new row violates row-level security policy for table "push_subscriptions"
   *
   * El `upsert` por `endpoint` necesita poder reclamar un dispositivo que YA EXISTE a
   * nombre de otra cuenta (el telefono cambio de usuario, o la fila quedo de una version
   * anterior). Con la politica de fila (`user_id = auth.uid()`) eso es un UPDATE sobre una
   * fila ajena: se rechaza, el error vuelve, y la fila NUNCA se guarda.
   *
   * La consecuencia era invisible y total: la persona daba el permiso, la app le decia
   * "ya recibis los avisos", y del lado del servidor no habia a donde mandarle nada. Por
   * eso el push no le llego a nadie nunca.
   *
   * Es seguro porque la persona ya esta autenticada arriba (`auth.getUser()`), y el
   * `endpoint` es la direccion de SU dispositivo: reclamarla es exactamente lo que
   * corresponde. Primero se borra esa direccion y despues se inserta, para que no queden
   * dos filas peleando por el mismo telefono.
   */
  const servicio = createSupabaseServiceClient();
  const escritor = servicio ?? supabase;

  if (servicio) {
    const { error: borradoError } = await servicio.from("push_subscriptions").delete().eq("endpoint", endpoint);
    if (borradoError) return NextResponse.json({ error: borradoError.message }, { status: 400 });
  }

  const { error } = await escritor.from("push_subscriptions").insert({
    user_id: user.id,
    endpoint,
    p256dh,
    auth,
    user_agent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
    last_seen_at: new Date().toISOString(),
    failed_at: null,
    failure_count: 0
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ subscribed: true });
}

/** Baja del dispositivo: se usa cuando la persona desactiva los avisos. */
export async function DELETE(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Falta la configuracion de Supabase." }, { status: 503 });
  }

  const { data: userData, error: userError } = await supabase.auth.getUser();
  const user = userData?.user;
  if (userError || !user) {
    return NextResponse.json({ error: "Entra con Google para desactivar las notificaciones." }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as { endpoint?: unknown };
  const endpoint = typeof body.endpoint === "string" ? body.endpoint.trim() : "";
  if (!endpoint) {
    return NextResponse.json({ error: "Falta el endpoint del dispositivo." }, { status: 400 });
  }

  // El filtro por user_id es explicito ademas de la politica de fila: asi una
  // sola condicion mal escrita no puede borrar el dispositivo de otra persona.
  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint).eq("user_id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ removed: true });
}
