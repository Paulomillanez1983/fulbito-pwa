import { NextResponse, type NextRequest } from "next/server";
import { readCategoria } from "@/lib/team-category-input";
import { readJsonObject } from "@/lib/request-json";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/* El color del club se guarda como un hex. Se valida antes de escribir: un texto suelto como color de
   fondo se ve roto en la app, la carta y la placa de vista previa. */
function colorValido(value: string) {
  return /^#[0-9a-f]{3}$|^#[0-9a-f]{6}$/i.test(value);
}

/** Si el nombre no deja tres letras utiles, la sigla cae en un valor que igual se lee. */
function siglaDe(name: string) {
  const limpio = name.replace(/[^A-Za-z0-9]/g, "");
  return (limpio.slice(0, 3).toUpperCase() || "EQU");
}

/*
 * CREAR UN EQUIPO
 *
 * ANTES: este endpoint devolvia 402 SIEMPRE. Ningun equipo podia existir sin pagar, y por eso el
 * modelo arrancaba con una pared en la puerta: para ver algo habia que pagar primero. En un producto
 * que necesita densidad —un equipo solo juega si hay rivales— esa pared impedia justamente la
 * densidad.
 *
 * AHORA: el equipo se crea gratis, y la linea se corre al lugar donde si importa. Un equipo gratis
 * EXISTE, se comparte y juega amistosos. Lo que NO hace es competir ni verse profesional:
 *
 *   - Inscribirse en un torneo sigue exigiendo Equipo Pro vigente. Eso lo aplica
 *     `/api/tournament-teams`, que no se toco.
 *   - Las imagenes (escudo, foto de jugador, cartas) siguen siendo de Equipo Pro. Y no es capricho:
 *     las imagenes son el costo real de Supabase —el propio codigo lo dice en el candado de Equipo
 *     Pro—, asi que un equipo sin imagenes cuesta literalmente cero de almacenar.
 *
 * POR QUE ESTE ENDPOINT NO INSCRIBE A NADIE
 *
 * Antes inscribia en el torneo con `status: "approved"` sin comprobar pago, y era la unica puerta por
 * la que un equipo competia gratis. Por eso la inscripcion NO se hace aca: el camino pago ya la
 * resuelve bien, y al confirmarse el pago `mercadopago_post_approval_team_enrollment` inscribe al
 * equipo en el torneo activo.
 *
 * La respuesta no es un error seco: dice QUE falta, para que la pantalla pueda ofrecer Equipo Pro en
 * el mismo lugar en vez de dejar al usuario en un callejon.
 */
/*
 * LA CATEGORIA DEL EQUIPO la valida `readCategoria`, en `lib/team-category-input.ts`.
 *
 * Vive ahi y no aca porque hay DOS puertas que tienen que decir exactamente lo mismo: esta (el
 * alta de un equipo) y `/api/teams/categoria` (el cambio de categoria de uno que ya existe). Con
 * una validacion en cada una, tarde o temprano una acepta lo que la otra rechaza.
 */


export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para crear tu equipo." }, { status: 401 });

  const formData = await request.formData();
  const name = String(formData.get("teamName") || "").trim();
  if (!name) return NextResponse.json({ error: "El equipo necesita nombre." }, { status: 400 });

  const tournamentId = String(formData.get("tournamentId") || "").trim();
  const inviteCode = String(formData.get("inviteCode") || "").trim();
  const shortName = String(formData.get("shortName") || "").trim() || siglaDe(name);
  const neighborhood = String(formData.get("neighborhood") || "").trim();
  const primaryColor = String(formData.get("primaryColor") || "").trim();
  let effectiveTournamentId = tournamentId;

  if (inviteCode) {
    const { data: inviteRows, error: inviteError } = await supabase.rpc("resolve_invite_link", { invite_code: inviteCode });
    if (inviteError) return NextResponse.json({ error: inviteError.message }, { status: 400 });
    const invite = Array.isArray(inviteRows) ? inviteRows[0] as { kind?: string; tournament_id?: string | null } | undefined : null;
    if (!invite) return NextResponse.json({ error: "La invitacion no existe, vencio o fue revocada." }, { status: 400 });
    if (invite.kind !== "tournament_team") return NextResponse.json({ error: "Esta invitacion no permite crear un equipo nuevo." }, { status: 400 });
    if (!invite.tournament_id) return NextResponse.json({ error: "La invitacion no tiene torneo asociado." }, { status: 400 });
    if (effectiveTournamentId && effectiveTournamentId !== invite.tournament_id) return NextResponse.json({ error: "La invitacion no corresponde a esta copa." }, { status: 400 });
    effectiveTournamentId = invite.tournament_id;
  }

  /* La categoria del club, si el formulario la manda. Un equipo de amigos no manda nada y no cambia. */
  const categoria = await readCategoria(formData, supabase, auth.user.id);
  if (categoria.error) return NextResponse.json({ error: categoria.error }, { status: categoria.status });

  /*
    El `slug` es unico en la base, asi que el nombre no alcanza: dos equipos pueden llamarse igual.
    Se prueba el nombre y, si esta tomado, se le agrega un numero. Sin esto, el segundo equipo con el
    mismo nombre devolvia un error de base que el usuario no podia entender ni resolver.
  */
  const base = slugify(name) || "equipo";
  let slug = base;
  for (let intento = 2; intento <= 6; intento += 1) {
    const { data: ocupado } = await supabase.from("teams").select("id").eq("slug", slug).maybeSingle();
    if (!ocupado) break;
    slug = `${base}-${intento}`;
  }

  /* Sin `badge_*`: las imagenes son de Equipo Pro. El equipo gratis nace sin escudo y sin fotos. */
  const { data: creado, error: insertError } = await supabase
    .from("teams")
    .insert({
      owner_id: auth.user.id,
      name,
      slug,
      short_name: shortName,
      neighborhood: neighborhood || null,
      primary_color: primaryColor || "#eec15c",
      /* Vacio en un equipo de amigos: el insert de arriba queda, literalmente, como estaba. */
      ...categoria.campos
    })
    .select("id,name,slug,short_name")
    .single();

  if (insertError) return NextResponse.json({ error: insertError.message }, { status: 400 });

  /*
    CREDITO DE EQUIPO PRO (21/10/2026).

    Cuando el admin acredita Equipo Pro a alguien que todavia no tiene equipo, el beneficio queda a
    nombre de la persona con `target_id` vacio. Aca se engancha al primer equipo que cree: se le pone
    el id y deja de estar pendiente. Se toma uno solo, el mas viejo, para que un credito no habilite
    dos equipos.
  */
  try {
    const escritor = createSupabaseServiceClient();
    if (escritor) {
      const { data: credito } = await escritor
        .from("account_entitlements")
        .select("id")
        .eq("owner_id", auth.user.id)
        .eq("plan_code", "team_pro")
        .eq("target_type", "team")
        .is("target_id", null)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (credito) {
        await escritor.from("account_entitlements").update({ target_id: creado.id }).eq("id", credito.id);
      }
    }
  } catch {
    /* Si el enganche falla, el equipo se crea igual: no se bloquea el alta por un beneficio. */
  }

  return NextResponse.json(
    {
      ok: true,
      team: creado,
      /* Para competir hace falta Equipo Pro. Se dice aca para que la pantalla lo ofrezca al instante. */
      competirRequierePro: Boolean(effectiveTournamentId),
      tournamentId: effectiveTournamentId || null,
      planCode: "team_pro"
    },
    { status: 201 }
  );
}

/*
 * EDITAR UN EQUIPO (nombre, sigla, barrio y color).
 *
 * POR QUE ESTE ENDPOINT Y NO UN UPDATE SUELTO DESDE EL NAVEGADOR
 *
 * Porque el update desde el navegador no puede distinguir un guardado real de un rechazo de RLS: con RLS,
 * un update que no pasa la politica afecta CERO filas y NO da error. Un endpoint que mire solo `error`
 * devolveria "listo" sin haber escrito nada. Por eso abajo la escritura se hace con `.select(...)` y se
 * comprueba que vuelva la fila: si no vuelve, no se guardo, y se dice.
 *
 * EL SLUG NO SE TOCA. Es la direccion publica del equipo (`/e/<slug>`) y la de sus placas de vista previa.
 * Cambiarle el nombre al club no puede romper los enlaces que ya se compartieron por WhatsApp.
 */
export async function PATCH(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para editar tu equipo." }, { status: 401 });

  const { body, response } = await readJsonObject(request);
  if (!body) return response;

  const teamId = String(body.teamId ?? "").trim();
  if (!teamId) return NextResponse.json({ error: "Falta el equipo a editar." }, { status: 400 });

  const name = String(body.name ?? "").trim();
  if (!name) return NextResponse.json({ error: "El equipo necesita nombre." }, { status: 400 });

  const { data: equipo, error: equipoError } = await supabase
    .from("teams")
    .select("id,owner_id")
    .eq("id", teamId)
    .maybeSingle();
  if (equipoError) return NextResponse.json({ error: equipoError.message }, { status: 400 });
  if (!equipo) return NextResponse.json({ error: "Ese equipo no existe." }, { status: 404 });
  if (equipo.owner_id !== auth.user.id) {
    return NextResponse.json({ error: "Solo el dueno del equipo puede editarlo." }, { status: 403 });
  }

  /* La sigla es de hasta cuatro letras; si no viene, se vuelve a derivar del nombre. */
  const shortName = String(body.shortName ?? "").trim().slice(0, 4) || siglaDe(name);
  const neighborhood = String(body.neighborhood ?? "").trim();
  const primaryColor = String(body.primaryColor ?? "").trim();

  const cambios: {
    name: string;
    short_name: string;
    neighborhood: string | null;
    primary_color?: string;
  } = {
    name,
    short_name: shortName,
    neighborhood: neighborhood || null
  };
  /* Si el color no es un hex valido, se deja el que estaba: no se pisa con basura. */
  if (colorValido(primaryColor)) cambios.primary_color = primaryColor;

  const { data: actualizado, error: updateError } = await supabase
    .from("teams")
    .update(cambios)
    .eq("id", teamId)
    .select("id,name,short_name,neighborhood,primary_color")
    .maybeSingle();
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 400 });
  if (!actualizado) return NextResponse.json({ error: "No se pudo guardar el equipo." }, { status: 403 });

  return NextResponse.json({ ok: true, team: actualizado });
}

/*
 * BORRAR UN EQUIPO.
 *
 * Es la accion mas destructiva de la app: por las claves foraneas en cascada se lleva el plantel, las
 * inscripciones a torneos, el cuerpo tecnico, la formacion y los amistosos que el equipo organizo. La
 * pantalla lo dice antes de confirmar, y la base lo permite solo al dueno del equipo o a un admin
 * (migracion 20261009120000_borrar_equipo_y_quitar_jugador.sql).
 *
 * Igual que en el alta y en la edicion, el `.select("id")` despues del `delete` es lo que separa un borrado
 * real de un rechazo de RLS silencioso: si vuelve vacio, no se borro nada y se dice, en vez de mentir.
 */
export async function DELETE(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para borrar tu equipo." }, { status: 401 });

  const { body, response } = await readJsonObject(request);
  if (!body) return response;

  const teamId = String(body.teamId ?? "").trim();
  if (!teamId) return NextResponse.json({ error: "Falta el equipo a borrar." }, { status: 400 });

  const { data: equipo, error: equipoError } = await supabase
    .from("teams")
    .select("id,owner_id")
    .eq("id", teamId)
    .maybeSingle();
  if (equipoError) return NextResponse.json({ error: equipoError.message }, { status: 400 });
  if (!equipo) return NextResponse.json({ error: "Ese equipo no existe." }, { status: 404 });
  if (equipo.owner_id !== auth.user.id) {
    return NextResponse.json({ error: "Solo el dueno del equipo puede borrarlo." }, { status: 403 });
  }

  const { data: borrado, error: deleteError } = await supabase
    .from("teams")
    .delete()
    .eq("id", teamId)
    .select("id")
    .maybeSingle();
  if (deleteError) return NextResponse.json({ error: deleteError.message }, { status: 400 });
  if (!borrado) return NextResponse.json({ error: "No se pudo borrar el equipo." }, { status: 403 });

  return NextResponse.json({ ok: true, teamId: borrado.id });
}
