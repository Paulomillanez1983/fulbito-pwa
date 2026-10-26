import { NextResponse, after, type NextRequest } from "next/server";
import { isAllowedAdminEmail } from "@/lib/admin-access";
import { calentarVistaPrevia, paginaDeInvitacion } from "@/lib/calentar-vista-previa";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";

type InviteKind = "tournament_team" | "team_player";

function normalizeKind(value: unknown): InviteKind | null {
  return value === "tournament_team" || value === "team_player" ? value : null;
}

function activeExpiresAt(days: number) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

function isActiveDate(value?: string | null) {
  return !value || new Date(value).getTime() > Date.now();
}

/*
 * EL ENLACE DE PLANTEL NO LLEVA TOPE DE USOS, Y EL TOPE NO DESAPARECIO (16/10/2026).
 *
 * Regla del dueno, textual: "solamente van a poder jugar los 8 primeros que se inscriban y paguen. Entonces,
 * no podemos recibir mas de 8 invitaciones." El enlace se reparte a mil -eso esta bien, lo que se limita es la
 * ACEPTACION-, y el tope del plantel por formato (5v5 = 10, 7v7 = 11, 11v11 = 16) sigue siendo el limite.
 *
 * Pero el tope NO se pone en `max_uses`, y esta es la razon, que se midio y no se supuso: `use_count` solo
 * SUBE, nunca baja. Un enlace con `max_uses` igual al tope del plantel queda AGOTADO para siempre, y entonces
 * un equipo que pierde un jugador -se lesiona, se va, cambia de categoria- no puede volver a llenar ese lugar
 * con el mismo enlace: tendria que revocar y repartir uno nuevo, justo en el momento en que necesita que el
 * que ya repartio siga sirviendo. Ademas el enlace agotado se leeria como "esta invitacion no sirve" cuando lo
 * que corresponde decir es "equipo completo".
 *
 * DONDE VIVE EL TOPE, ENTONCES: en la ACEPTACION, que es donde el dueno lo pidio. Son DOS guardias y ninguno
 * es el enlace: el trigger de la base (`app_private.validar_cupo_del_plantel`, que usa los mismos numeros de
 * `lib/roster.ts` y no deja pasar la ficha numero 11 de un 5v5) y la funcion `public.cupo_de_la_invitacion`,
 * que es la que hace que la pantalla diga "Equipo completo" con los numeros reales.
 *
 * Lo que antes habia era `max_uses = 35`: un numero que no se corresponde con NINGUN formato real, porque
 * ningun equipo tiene 35 jugadores. Ese si era un tope muerto: no acotaba nada y ademas podia cortar el enlace.
 */

async function hasAdminRole(supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>, userId: string, email?: string | null) {
  if (!isAllowedAdminEmail(email)) return false;
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

async function hasActiveEntitlement(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  userId: string,
  planCode: "tournament_pro" | "featured_venue",
  targetType: "tournament" | "venue",
  targetId: string
) {
  const { data, error } = await supabase
    .from("account_entitlements")
    .select("id,expires_at")
    .eq("owner_id", userId)
    .eq("plan_code", planCode)
    .eq("target_type", targetType)
    .eq("target_id", targetId)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data && isActiveDate(data.expires_at));
}

async function assertCanCreateTournamentInvite(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  userId: string,
  tournamentId: string,
  isAdmin: boolean
) {
  const { data: tournament, error } = await supabase
    .from("tournaments")
    .select("id,name,organizer_id,commercial_origin,commercial_status,commercial_source_venue_id")
    .eq("id", tournamentId)
    .maybeSingle();
  if (error) throw error;
  if (!tournament) return { allowed: false, label: "" };
  if (isAdmin) return { allowed: true, label: tournament.name };
  if (tournament.organizer_id !== userId) return { allowed: false, label: tournament.name };

  /*
   * EL ORGANIZADOR NO PAGA PARA CONVOCAR (26/10/2026).
   *
   * Aca habia un candado de `tournament_pro` sobre la copa: el organizador creaba el torneo gratis y
   * despues no podia generar un solo link de invitacion hasta pagar. O sea, gratis el cascaron. La
   * regla del producto es la contraria y es simple: crear copa no se cobra, y convocar tampoco; **los
   * unicos que pagan son los equipos**, con `team_pro` sobre ese equipo, y eso se sigue exigiendo en
   * `app/api/tournament-teams/route.ts` (402 `team_pro_required`).
   *
   * Lo que queda es la comprobacion que importa: el que invita es el dueno de la copa. Las dos salidas
   * de antes (`venue_pro_included` y `admin_grant`) existian para esquivar este mismo candado; sin el
   * candado no hacen falta, y dejarlas habria sido conservar una excepcion a una regla derogada.
   */
  return { allowed: true, label: tournament.name };
}

async function assertCanCreateTeamInvite(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  userId: string,
  teamId: string,
  isAdmin: boolean
) {
  const { data: team, error } = await supabase
    .from("teams")
    .select("id,name,owner_id")
    .eq("id", teamId)
    .maybeSingle();
  if (error) throw error;
  if (!team) return { allowed: false, label: "" };
  return { allowed: isAdmin || team.owner_id === userId, label: team.name };
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para crear invitaciones." }, { status: 401 });

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const kind = normalizeKind(body?.kind);
  if (!body || !kind) return NextResponse.json({ error: "Tipo de invitacion invalido." }, { status: 400 });

  /*
   * ASEGURAR EL PERFIL NECESITA LA CLAVE DE SERVICIO (16/10/2026).
   *
   * Con el cliente del usuario esto devolvia 403 SIEMPRE: el `upsert` viaja como `insert ... on conflict
   * do update`, y `public.profiles` no tiene politica de INSERT -solo de select y de update-, asi que el
   * unico rastro era un 403 suelto en los logs de Supabase. Es exactamente el caso que ya estaba
   * documentado en `app/api/live/events/auto-create/route.ts`, y se resuelve igual: con la clave de
   * servicio, y registrando el error para que no vuelva a desaparecer.
   *
   * Si la clave no estuviera configurada se cae al cliente del usuario, que es el comportamiento de hoy.
   *
   * Y `ignoreDuplicates: true` -o sea `on conflict do nothing-` NO es un detalle: esto es ASEGURAR que la
   * fila exista, no reescribirla. Con el `upsert` normal, cada vez que se creaba un enlace de invitacion
   * pisaba `profiles.display_name` con el nombre de la cuenta de Google. Medido el 16/10/2026: la ficha del
   * jugador habia guardado su nombre, y la lectura siguiente lo encontro revertido con un `updated_at`
   * posterior -el rastro de esta escritura-. La identidad del jugador la escribe el jugador, no este
   * endpoint.
   */
  const clienteDePerfil = createSupabaseServiceClient() ?? supabase;
  const { error: perfilError } = await clienteDePerfil.from("profiles").upsert(
    {
      id: auth.user.id,
      display_name: auth.user.user_metadata?.full_name ?? auth.user.user_metadata?.name ?? auth.user.email?.split("@")[0] ?? "Usuario Fulbito",
      avatar_url: auth.user.user_metadata?.avatar_url ?? null
    },
    { ignoreDuplicates: true, onConflict: "id" }
  );
  if (perfilError) {
    console.error("Fulbito: no se pudo asegurar el perfil al crear la invitacion", auth.user.id, perfilError.message);
  }

  const isAdmin = await hasAdminRole(supabase, auth.user.id, auth.user.email);
  const tournamentId = String(body.tournamentId || "").trim() || null;
  const teamId = String(body.teamId || "").trim() || null;
  /*
   * EL LINK DEL PLANTEL NO VENCE, Y SI SE PUEDE REVOCAR (15/10/2026).
   *
   * Decision del dueno: "no vence, pero se revoca". El link para anotar EQUIPOS a un torneo sigue venciendo
   * a los 30 dias -es para un torneo con fecha, y que caduque es lo correcto-. El del PLANTEL se usa toda la
   * temporada: hacerlo vencer cada 14 dias obligaba al DT a regenerarlo y a volver a repartirlo por el grupo,
   * y el que ya lo tenia guardado se encontraba con un link muerto.
   *
   * NO VENCER NO ES NO PODER CORTARLO. La revocacion ya existe y no depende del vencimiento (`PATCH`, mas
   * abajo), y `isActiveDate` trata el vencimiento nulo como vigente -`!value`-, asi que el enlace se sigue
   * REUSANDO en vez de crear una fila nueva cada vez que el DT abre el panel.
   *
   * TENSIÓN ANOTADA, A PROPÓSITO. `lib/notifications/templates.ts:280` declara el principio contrario
   * -"Cuanto dura una invitacion. Nada queda vivo para siempre"-, con 14 dias. Hoy esa constante no tiene
   * consumidor, pero si alguna vez se cablea a `invite_links`, el link del plantel es la EXCEPCIÓN ESCRITA:
   * no vence, y lo que lo acota es la REVOCACION, no el reloj. No se resolvio borrando el principio -que
   * sigue valiendo para los tokens de torneo-, sino diciendo cual es la excepcion y por que.
   */
  const expiresAt = kind === "tournament_team" ? activeExpiresAt(30) : null;
  /*
   * NINGUNO DE LOS DOS ENLACES LLEVA `max_uses`, Y ES A PROPOSITO (16/10/2026).
   *
   * El de plantel nacia con `max_uses = 35` -un tope muerto: ningun equipo tiene 35 jugadores, asi que no
   * acotaba nada y solo podia cortar el enlace- y ahora no lleva tope por lo explicado arriba: el limite es la
   * ACEPTACION, no el reparto. El de torneo nunca lo llevo, porque lo acota el cupo de la copa. Los DOS siguen
   * acotados por su cupo real, que vive en la base y en `public.cupo_de_la_invitacion`.
   */
  let label = "";

  if (kind === "tournament_team") {
    if (!tournamentId) return NextResponse.json({ error: "Falta el torneo." }, { status: 400 });
    const access = await assertCanCreateTournamentInvite(supabase, auth.user.id, tournamentId, isAdmin);
    if (!access.allowed) return NextResponse.json({ error: "Este torneo no tiene acceso comercial activo para invitar equipos." }, { status: 403 });
    label = access.label;
  }

  if (kind === "team_player") {
    if (!teamId) return NextResponse.json({ error: "Falta el equipo." }, { status: 400 });
    const access = await assertCanCreateTeamInvite(supabase, auth.user.id, teamId, isAdmin);
    if (!access.allowed) return NextResponse.json({ error: "Solo el dueno del equipo puede invitar jugadores." }, { status: 403 });
    label = access.label;
  }

  const { data: existingRows, error: existingError } = await supabase
    .from("invite_links")
    .select("id,code,kind,tournament_id,team_id,expires_at,revoked_at,max_uses,use_count")
    .eq("created_by", auth.user.id)
    .eq("kind", kind)
    .eq(kind === "tournament_team" ? "tournament_id" : "team_id", kind === "tournament_team" ? tournamentId : teamId)
    .order("created_at", { ascending: false })
    .limit(6);
  if (existingError) return NextResponse.json({ error: existingError.message }, { status: 400 });

  const reusable = (existingRows ?? []).find((row) => {
    if (row.revoked_at) return false;
    if (!isActiveDate(row.expires_at)) return false;
    if (row.max_uses !== null && row.use_count >= row.max_uses) return false;
    return true;
  });
  if (reusable) {
    // El enlace ya existia, pero su placa puede estar fria -una publicacion vacia la copia del CDN-.
    // Este es el momento en que alguien la va a compartir otra vez: se calienta y no cuesta nada.
    if (reusable.code) after(() => calentarVistaPrevia(paginaDeInvitacion(String(reusable.code))));
    return NextResponse.json({ invite: reusable, reused: true });
  }

  const { data: invite, error } = await supabase
    .from("invite_links")
    .insert({
      kind,
      created_by: auth.user.id,
      tournament_id: tournamentId,
      team_id: teamId,
      expires_at: expiresAt,
      /* Sin tope de usos en los dos casos: acota el cupo real (ver el comentario de arriba). */
      max_uses: null,
      metadata: { label }
    })
    .select("id,code,kind,tournament_id,team_id,expires_at,revoked_at,max_uses,use_count")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  /*
    EL ENLACE RECIEN HECHO YA QUEDA LISTO PARA COMPARTIR. La placa se pide ahora, cuando todavia nadie
    la esta esperando, para que el rastreador de WhatsApp la encuentre en la copia del CDN en vez de
    pagar el primer dibujo: medido, 2,0-2,3 s contra 80-235 ms. Va en `after()` para no sumarle ni un
    milisegundo a la respuesta que espera el organizador.
  */
  const codigo = (invite as { code?: string } | null)?.code;
  if (codigo) after(() => calentarVistaPrevia(paginaDeInvitacion(String(codigo))));

  return NextResponse.json({ invite, reused: false });
}

export async function PATCH(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para revocar invitaciones." }, { status: 401 });

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const inviteId = String(body?.inviteId || "").trim();
  const code = String(body?.code || "").trim();
  if (!inviteId && !code) return NextResponse.json({ error: "Falta la invitacion." }, { status: 400 });

  const isAdmin = await hasAdminRole(supabase, auth.user.id, auth.user.email);
  let query = supabase
    .from("invite_links")
    .update({ revoked_at: new Date().toISOString() })
    .select("id,code,kind,tournament_id,team_id,expires_at,revoked_at,max_uses,use_count");
  query = inviteId ? query.eq("id", inviteId) : query.eq("code", code);
  if (!isAdmin) query = query.eq("created_by", auth.user.id);
  const { data, error } = await query.single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ invite: data });
}
