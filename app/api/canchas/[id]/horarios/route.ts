import { NextResponse } from "next/server";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";

/**
 * LOS TURNOS DE UNA CANCHA.
 *
 * GET  devuelve los turnos NO disponibles de los proximos 21 dias. Lo que no viene, esta libre:
 *      el dueno solo carga lo que ocupa, no mantiene una grilla entera.
 * PUT  marca o libera un turno. Solo el dueno de esa cancha (se valida contra la sesion, no
 *      contra el body: el cliente no decide de quien es la cancha).
 *
 * Se usa el cliente de servicio para escribir y para leer: la lectura publica ya la permite la
 * politica de RLS, pero la escritura necesita comprobar la propiedad y no queremos que un error
 * de politica se confunda con un error de permisos de la app.
 */

export const runtime = "nodejs";

const DIAS = 21;

function fechaISO(dia: Date) {
  return dia.toISOString().slice(0, 10);
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = createSupabaseServiceClient();
  if (!supabase) return NextResponse.json({ error: "sin_configuracion" }, { status: 503 });

  const hoy = new Date();
  const hasta = new Date(hoy);
  hasta.setDate(hasta.getDate() + DIAS);

  const { data: cancha, error: errorCancha } = await supabase
    .from("venues")
    .select("id, slot_minutes, open_hours, phone")
    .eq("id", id)
    .maybeSingle();

  if (errorCancha || !cancha) {
    return NextResponse.json({ error: "cancha_inexistente" }, { status: 404 });
  }

  const { data: turnos, error } = await supabase
    .from("venue_slots")
    .select("dia, hora, estado")
    .eq("venue_id", id)
    .gte("dia", fechaISO(hoy))
    .lte("dia", fechaISO(hasta))
    .order("dia", { ascending: true })
    .order("hora", { ascending: true });

  if (error) {
    /* Si la tabla todavia no existe, la pantalla no se rompe: se comporta como "sin datos" y
       el jugador consulta por WhatsApp como hasta ahora. */
    return NextResponse.json({
      slotMinutes: cancha.slot_minutes ?? 60,
      openHours: cancha.open_hours ?? null,
      ocupados: [],
      listo: false
    });
  }

  return NextResponse.json({
    slotMinutes: cancha.slot_minutes ?? 60,
    openHours: cancha.open_hours ?? null,
    ocupados: turnos ?? [],
    listo: true
  });
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const sesion = await createSupabaseServerClient();
  const { data: usuario } = sesion ? await sesion.auth.getUser() : { data: { user: null } };
  if (!usuario?.user) return NextResponse.json({ error: "sin_sesion" }, { status: 401 });

  const supabase = createSupabaseServiceClient();
  if (!supabase) return NextResponse.json({ error: "sin_configuracion" }, { status: 503 });

  const { data: cancha } = await supabase
    .from("venues")
    .select("id, owner_id")
    .eq("id", id)
    .maybeSingle();

  if (!cancha) return NextResponse.json({ error: "cancha_inexistente" }, { status: 404 });
  if (cancha.owner_id !== usuario.user.id) {
    return NextResponse.json({ error: "no_es_tu_cancha" }, { status: 403 });
  }

  const cuerpo = (await request.json().catch(() => null)) as
    | { dia?: string; hora?: number; ocupado?: boolean; slotMinutes?: number }
    | null;

  if (!cuerpo) return NextResponse.json({ error: "cuerpo_invalido" }, { status: 400 });

  /* Cambiar la duracion es otra accion: la cancha entera pasa a vender bloques de otro tamano. */
  if (typeof cuerpo.slotMinutes === "number") {
    if (cuerpo.slotMinutes < 30 || cuerpo.slotMinutes > 240) {
      return NextResponse.json({ error: "duracion_invalida" }, { status: 400 });
    }
    const { error } = await supabase
      .from("venues")
      .update({ slot_minutes: cuerpo.slotMinutes })
      .eq("id", id);
    if (error) return NextResponse.json({ error: "no_se_pudo_guardar" }, { status: 500 });
    return NextResponse.json({ ok: true, slotMinutes: cuerpo.slotMinutes });
  }

  if (!cuerpo.dia || typeof cuerpo.hora !== "number") {
    return NextResponse.json({ error: "turno_incompleto" }, { status: 400 });
  }

  if (cuerpo.ocupado) {
    const { error } = await supabase.from("venue_slots").upsert(
      {
        venue_id: id,
        dia: cuerpo.dia,
        hora: cuerpo.hora,
        estado: "ocupado",
        created_by: usuario.user.id
      },
      { onConflict: "venue_id,dia,hora" }
    );
    if (error) return NextResponse.json({ error: "no_se_pudo_guardar" }, { status: 500 });
    return NextResponse.json({ ok: true, ocupado: true });
  }

  const { error } = await supabase
    .from("venue_slots")
    .delete()
    .eq("venue_id", id)
    .eq("dia", cuerpo.dia)
    .eq("hora", cuerpo.hora);

  if (error) return NextResponse.json({ error: "no_se_pudo_liberar" }, { status: 500 });
  return NextResponse.json({ ok: true, ocupado: false });
}
