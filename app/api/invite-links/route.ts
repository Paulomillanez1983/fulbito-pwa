import { NextResponse, after, type NextRequest } from "next/server";
import { isAllowedAdminEmail } from "@/lib/admin-access";
import { calentarVistaPrevia, paginaDeInvitacion } from "@/lib/calentar-vista-previa";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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

  const paidAccess = await hasActiveEntitlement(supabase, userId, "tournament_pro", "tournament", tournament.id);
  const venueAccess = tournament.commercial_origin === "venue_pro_included" &&
    tournament.commercial_status === "active" &&
    tournament.commercial_source_venue_id
    ? await hasActiveEntitlement(supabase, userId, "featured_venue", "venue", tournament.commercial_source_venue_id)
    : false;
  const adminGrant = tournament.commercial_origin === "admin_grant" && tournament.commercial_status === "active";

  return { allowed: paidAccess || venueAccess || adminGrant, label: tournament.name };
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

  await supabase.from("profiles").upsert({
    id: auth.user.id,
    display_name: auth.user.user_metadata?.full_name ?? auth.user.user_metadata?.name ?? auth.user.email?.split("@")[0] ?? "Usuario Fulbito",
    avatar_url: auth.user.user_metadata?.avatar_url ?? null
  });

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
      max_uses: kind === "team_player" ? 35 : null,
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
