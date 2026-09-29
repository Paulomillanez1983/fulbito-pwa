import { NextResponse, type NextRequest } from "next/server";
import { readCategoria } from "@/lib/team-category-input";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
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
