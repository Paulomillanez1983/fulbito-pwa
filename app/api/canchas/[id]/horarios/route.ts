import { NextResponse } from "next/server";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import { enqueueNotification } from "@/lib/notifications/outbox";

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

/* Duracion tipica por formato cuando la cancha no define otra: 5 y futsal una hora, 7 y 11
   noventa minutos, que es como se alquila en cancha grande. */
const DURACION_POR_FORMATO: Record<string, number> = { "5v5": 60, "7v7": 90, "11v11": 90, futsal: 60 };

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = createSupabaseServiceClient();
  if (!supabase) return NextResponse.json({ error: "sin_configuracion" }, { status: 503 });

  const hoy = new Date();
  const hasta = new Date(hoy);
  hasta.setDate(hasta.getDate() + DIAS);

  const { data: cancha, error: errorCancha } = await supabase
    .from("venues")
    .select("id, slot_minutes, open_hours, phone, field_modes, format_prices")
    .eq("id", id)
    .maybeSingle();

  if (errorCancha || !cancha) {
    return NextResponse.json({ error: "cancha_inexistente" }, { status: 404 });
  }

  const { data: turnos, error } = await supabase
    .from("venue_slots")
    .select("dia, hora, inicio_min, estado, solicitante, codigo, tipo")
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

  /* Los formatos ya viven en la cancha: field_modes + format_prices (los mismos que edita
     Gestion > Precios). No hace falta una tabla aparte. */
  const tipos = (cancha.field_modes ?? []).map((modo: string) => ({
    tipo: modo,
    precio: (cancha.format_prices as Record<string, number> | null)?.[modo] ?? null,
    duracion_min: DURACION_POR_FORMATO[modo] ?? cancha.slot_minutes ?? 60
  }));

  return NextResponse.json({
    slotMinutes: cancha.slot_minutes ?? 60,
    openHours: cancha.open_hours ?? null,
    ocupados: turnos ?? [],
    tipos: tipos ?? [],
    listo: true
  });
}

/**
 * POST: el jugador pide un turno.
 *
 * No hay login de por medio: se guarda el turno como `pendiente` con el nombre que escribio y se
 * avisa al dueno en la app. El WhatsApp sale igual, con el mensaje ya armado, porque la cancha
 * sigue contestando por ahi. La fila es lo que hace que el pedido no se pierda si el mensaje se
 * lee tarde.
 */
/* Alfabeto sin O/0 ni I/1: el codigo se dicta por telefono y se tipea en una cancha. */
const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function nuevoCodigo(): string {
  let salida = "";
  for (let i = 0; i < 4; i += 1) salida += ALFABETO[Math.floor(Math.random() * ALFABETO.length)];
  return salida;
}
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = createSupabaseServiceClient();
  if (!supabase) return NextResponse.json({ error: "sin_configuracion" }, { status: 503 });

  const cuerpo = (await request.json().catch(() => null)) as
    | { dia?: string; hora?: number; inicio?: number; solicitante?: string; tipo?: string }
    | null;

  const solicitante = (cuerpo?.solicitante ?? "").trim().slice(0, 60);
  /* `inicio` viene en minutos desde la medianoche (19:15 = 1155). `hora` se acepta por compatibilidad. */
  const inicio = Number(cuerpo?.inicio ?? (cuerpo?.hora ?? 0) * 60);
  if (!cuerpo?.dia || (!Number.isFinite(inicio) || inicio < 0) || solicitante.length < 2) {
    return NextResponse.json({ error: "pedido_incompleto" }, { status: 400 });
  }

  const { data: cancha } = await supabase
    .from("venues")
    .select("id, name, owner_id")
    .eq("id", id)
    .maybeSingle();

  if (!cancha) return NextResponse.json({ error: "cancha_inexistente" }, { status: 404 });

  /* Si el turno ya esta tomado, no se pisa: dos personas pidiendo la misma hora es justo lo que
     esta herramienta viene a evitar. */
  const { data: existente } = await supabase
    .from("venue_slots")
    .select("estado")
    .eq("venue_id", id)
    .eq("dia", cuerpo.dia)
    .eq("inicio_min", inicio)
    .maybeSingle();

  if (existente) return NextResponse.json({ error: "turno_tomado" }, { status: 409 });

  /* El codigo viaja al jugador por WhatsApp y aparece en el panel del dueno: cruza el mensaje con
     el pedido sin depender de la memoria de nadie. */
  const codigo = nuevoCodigo();

  const { error } = await supabase.from("venue_slots").insert({
    venue_id: id,
    dia: cuerpo.dia,
    hora: Math.floor(inicio / 60),
    inicio_min: inicio,
    estado: "pendiente",
    solicitante,
    codigo,
    tipo: typeof cuerpo?.tipo === "string" ? cuerpo.tipo.slice(0, 10) : null,
    created_by: null
  });

  if (error) return NextResponse.json({ error: "no_se_pudo_pedir" }, { status: 500 });

  if (cancha.owner_id) {
    const cuando = new Date(`${cuerpo.dia}T12:00:00`);
    const fecha = cuando.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });
    await enqueueNotification(supabase, {
      userId: cancha.owner_id,
      title: "Te piden un turno",
      body: `${solicitante} quiere el ${fecha} a las ${String(cuerpo.hora).padStart(2, "0")}:00. Confirmá o rechazá desde la cancha.`,
      notificationType: "venue_slot_request",
      category: "contact",
      priority: "high",
      actionUrl: "/app?start=venues",
      dedupeKey: `turno-${id}-${cuerpo.dia}-${cuerpo.hora}-${solicitante.toLowerCase()}`
    }).catch(() => null);
  }

  return NextResponse.json({ ok: true, estado: "pendiente", codigo });
}
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const supabase = createSupabaseServiceClient();
  if (!supabase) return NextResponse.json({ error: "sin_configuracion" }, { status: 503 });

  /* La sesion se acepta de dos formas: cookie (navegacion normal) o token en el header. La segunda
     existe porque el panel es una PWA y el fetch a la API no siempre lleva la cookie; sin esto el
     dueno toca Confirmar y no pasa nada. */
  let usuarioId: string | null = null;
  const autorizacion = request.headers.get("authorization") ?? "";
  if (autorizacion.startsWith("Bearer ")) {
    const { data } = await supabase.auth.getUser(autorizacion.slice(7));
    usuarioId = data.user?.id ?? null;
  }
  if (!usuarioId) {
    const sesion = await createSupabaseServerClient();
    const { data } = sesion ? await sesion.auth.getUser() : { data: { user: null } };
    usuarioId = data.user?.id ?? null;
  }
  if (!usuarioId) return NextResponse.json({ error: "sin_sesion" }, { status: 401 });

  const { data: cancha } = await supabase
    .from("venues")
    .select("id, owner_id")
    .eq("id", id)
    .maybeSingle();

  if (!cancha) return NextResponse.json({ error: "cancha_inexistente" }, { status: 404 });
  if (cancha.owner_id !== usuarioId) {
    return NextResponse.json({ error: "no_es_tu_cancha" }, { status: 403 });
  }

  const cuerpo = (await request.json().catch(() => null)) as
    | { dia?: string; hora?: number; inicio?: number; ocupado?: boolean; slotMinutes?: number; accion?: "confirmar" | "rechazar"; codigo?: string }
    | null;

  if (!cuerpo) return NextResponse.json({ error: "cuerpo_invalido" }, { status: 400 });

  const inicio = Number(cuerpo.inicio ?? (cuerpo.hora ?? 0) * 60);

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

  /* Confirmar o rechazar un pedido: es la accion del dueno sobre un turno `pendiente`. */
  if (cuerpo.accion === "confirmar" || cuerpo.accion === "rechazar") {
    /* El codigo identifica el pedido sin ambiguedad: dia y minuto pueden venir redondeados. */
    const codigo = String(cuerpo.codigo ?? "").toUpperCase();
    if (!codigo && (!cuerpo.dia || !Number.isFinite(inicio))) {
      return NextResponse.json({ error: "turno_incompleto" }, { status: 400 });
    }
    if (cuerpo.accion === "confirmar") {
      const { error } = await supabase
        .from("venue_slots")
        .update({ estado: "confirmado" })
        .eq("venue_id", id)
        .eq(codigo ? "codigo" : "dia", codigo ? codigo : cuerpo.dia)
        .eq(codigo ? "codigo" : "inicio_min", codigo ? codigo : inicio);
      if (error) return NextResponse.json({ error: "no_se_pudo_confirmar" }, { status: 500 });
      return NextResponse.json({ ok: true, estado: "confirmado", codigo });
    }
    const { error } = await supabase
      .from("venue_slots")
      .delete()
      .eq("venue_id", id)
      .eq("dia", cuerpo.dia)
      .eq("inicio_min", inicio);
    if (error) return NextResponse.json({ error: "no_se_pudo_rechazar" }, { status: 500 });
    return NextResponse.json({ ok: true, estado: "libre" });
  }

  if (!cuerpo.dia || !Number.isFinite(inicio)) {
    return NextResponse.json({ error: "turno_incompleto" }, { status: 400 });
  }

  if (cuerpo.ocupado) {
    const { error } = await supabase.from("venue_slots").upsert(
      {
        venue_id: id,
        dia: cuerpo.dia,
        hora: Math.floor(inicio / 60),
    inicio_min: inicio,
        estado: "ocupado",
        created_by: usuarioId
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
    .eq("inicio_min", inicio);

  if (error) return NextResponse.json({ error: "no_se_pudo_liberar" }, { status: 500 });
  return NextResponse.json({ ok: true, ocupado: false });
}
