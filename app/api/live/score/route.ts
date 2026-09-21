import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { applyScoreDelta, isLiveScoreSide, isValidLiveScoreDelta, liveScoreWindowState, type LiveScoreSide } from "@/lib/live-score";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getTournamentAccess } from "@/lib/tournament-access";

type LiveScoreBody = {
  // Un amistoso no cuelga de un torneo: se reconoce por su propio id, igual que en auto-create.
  friendlyMatchId?: string;
  matchId?: string;
  slot?: string;
  delta?: number;
};

type LiveScoreRow = {
  home_score: number | null;
  away_score: number | null;
};

type ScoreUpdate = {
  id: string;
  home_score: number | null;
  away_score: number | null;
  status: string | null;
};

const sideLabels: Record<LiveScoreSide, string> = { home: "local", away: "visitante" };

function scoreAfterTouch(row: LiveScoreRow, slot: LiveScoreSide, delta: number) {
  const home = slot === "home" ? applyScoreDelta(row.home_score, delta) : Number(row.home_score ?? 0) || 0;
  const away = slot === "away" ? applyScoreDelta(row.away_score, delta) : Number(row.away_score ?? 0) || 0;
  return { home, away };
}

function normalized(value: number | null | undefined) {
  return Math.max(0, Math.trunc(Number(value ?? 0) || 0));
}

/** El partido pasa a "en juego" con el primer gol. "final" lo sigue poniendo el cierre del resultado. */
function liveStatusPatch(status: string | null, nextStatus: string) {
  if (status === "scheduled" || status === "accepted" || status === "result_pending") return { status: nextStatus };
  return {};
}

async function managesTeam(supabase: SupabaseClient, teamId: string | null, userId: string) {
  if (!teamId) return false;
  const { data: team } = await supabase.from("teams").select("id,owner_id").eq("id", teamId).maybeSingle();
  if (team?.owner_id === userId) return true;
  const { data: membership } = await supabase
    .from("team_members")
    .select("id")
    .eq("team_id", teamId)
    .eq("profile_id", userId)
    .in("role", ["captain", "coach"])
    .limit(1)
    .maybeSingle();
  return Boolean(membership);
}

/**
 * Marcador en vivo en dos toques, sin pasar por revision.
 *
 * Antes los goles se cargaban al terminar el partido y el administrador los revisaba. Ese camino
 * sigue igual (`app/api/admin/match-results/review`). Este es otro camino: el que maneja el partido
 * suma o resta un gol mientras se juega y el marcador queda guardado al instante.
 *
 * Lo puede usar el que maneja ese partido:
 * - Torneo: el organizador, el dueno de la cancha, el admin y el personal activo del torneo
 *   (owner, admin, referee, scorekeeper). Es exactamente lo que la base ya permite editar
 *   (`app_private.can_manage_match`), asi que el permiso de aca y el de la fila no se contradicen.
 * - Amistoso: quien lo creo y los dos equipos que lo juegan (dueno del club, capitan o coach),
 *   igual que la politica de `friendly_matches`.
 *
 * CANDADO, y por que: adentro solo se entra mientras el partido esta en su ventana (45 minutos
 * antes del horario y hasta 4 horas despues del inicio). Pasada la ventana el resultado no se toca
 * por este camino; si no, cualquier capitan podria entrar dias despues, cambiar un resultado viejo
 * y dar vuelta la tabla o la llave sin que nadie lo revise. El administrador conserva su camino
 * propio de correccion para un resultado ya cerrado.
 */
export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  // El marcador lo carga gente con cuenta: sin sesion no se sabe quien es el responsable.
  if (authError || !auth.user) {
    return NextResponse.json({ error: "Entra con Google para cargar el marcador en vivo." }, { status: 401 });
  }

  let body: LiveScoreBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud invalida." }, { status: 400 });
  }

  const friendlyMatchId = String(body.friendlyMatchId || "").trim();
  const matchId = String(body.matchId || "").trim();
  const slot = body.slot;
  const delta = Number(body.delta);

  if (!isLiveScoreSide(slot) || !isValidLiveScoreDelta(delta)) {
    return NextResponse.json({ error: "Marca si el gol es del local o del visitante, y si suma o resta." }, { status: 400 });
  }
  if (!friendlyMatchId && !matchId) return NextResponse.json({ error: "Falta el partido." }, { status: 400 });

  const { data: rolesData, error: rolesError } = await supabase.from("user_roles").select("role").eq("user_id", auth.user.id);
  if (rolesError) return NextResponse.json({ error: rolesError.message }, { status: 400 });
  const roles = (rolesData ?? []).map((item) => String(item.role));

  if (friendlyMatchId) {
    const { data: friendly, error: friendlyError } = await supabase
      .from("friendly_matches")
      .select("id,created_by,home_team_id,away_team_id,venue_id,scheduled_at,status,home_score,away_score,result_locked_at")
      .eq("id", friendlyMatchId)
      .maybeSingle();
    if (friendlyError) return NextResponse.json({ error: friendlyError.message }, { status: 400 });
    if (!friendly) return NextResponse.json({ error: "No encontramos ese amistoso." }, { status: 404 });

    const [homeManager, awayManager] = await Promise.all([
      managesTeam(supabase, friendly.home_team_id, auth.user.id),
      managesTeam(supabase, friendly.away_team_id, auth.user.id)
    ]);
    const canLoad = roles.includes("admin") || friendly.created_by === auth.user.id || homeManager || awayManager;
    if (!canLoad) {
      return NextResponse.json({ error: "Solo quien organiza el amistoso o los dos equipos que lo juegan pueden cargar goles." }, { status: 403 });
    }
    // Sin rival no hay partido: no se carga el marcador de algo que no se juega.
    if (!friendly.away_team_id) return NextResponse.json({ error: "El amistoso todavia no tiene rival." }, { status: 400 });

    const window = liveScoreWindowState({
      scheduledAt: friendly.scheduled_at,
      status: friendly.status,
      resultLockedAt: friendly.result_locked_at
    });
    if (!window.open) return NextResponse.json({ error: window.reason, locked: true }, { status: 403 });

    const nextSide = applyScoreDelta(slot === "home" ? friendly.home_score : friendly.away_score, delta);
    const { data: updated, error: updateError } = await supabase
      .from("friendly_matches")
      .update({
        ...(slot === "home" ? { home_score: nextSide } : { away_score: nextSide }),
        ...liveStatusPatch(friendly.status, "result_pending")
      })
      .eq("id", friendlyMatchId)
      .select("id,home_score,away_score,status")
      .single();
    if (updateError) {
      return NextResponse.json({ error: updateError.message || "No tenes permisos para cargar goles en este amistoso." }, { status: 403 });
    }

    const score = scoreAfterTouch(friendly, slot, delta);
    const saved = updated as ScoreUpdate;
    return NextResponse.json({
      match: saved,
      score: { home: normalized(saved.home_score ?? score.home), away: normalized(saved.away_score ?? score.away) },
      reason: `Gol del ${sideLabels[slot]}. Va ${normalized(saved.home_score ?? score.home)} - ${normalized(saved.away_score ?? score.away)}.`
    });
  }

  const { data: match, error: matchError } = await supabase
    .from("matches")
    .select("id,tournament_id,venue_id,home_team_id,away_team_id,scheduled_at,status,home_score,away_score,result_locked_at")
    .eq("id", matchId)
    .maybeSingle();
  if (matchError) return NextResponse.json({ error: matchError.message }, { status: 400 });
  if (!match) return NextResponse.json({ error: "No encontramos ese partido." }, { status: 404 });

  const access = await getTournamentAccess({ supabase, tournamentId: match.tournament_id, userId: auth.user.id });
  let isMatchVenueOwner = false;
  if (match.venue_id) {
    const { data: venue } = await supabase.from("venues").select("owner_id").eq("id", match.venue_id).maybeSingle();
    isMatchVenueOwner = venue?.owner_id === auth.user.id;
  }
  if (!access.canOperate && !isMatchVenueOwner) {
    return NextResponse.json({ error: "No tenes permisos para cargar goles en este partido." }, { status: 403 });
  }
  // Un partido sin los dos equipos cargados todavia no se juega.
  if (!match.home_team_id || !match.away_team_id) {
    return NextResponse.json({ error: "El partido todavia no tiene los dos equipos." }, { status: 400 });
  }

  const window = liveScoreWindowState({
    scheduledAt: match.scheduled_at,
    status: match.status,
    resultLockedAt: match.result_locked_at
  });
  if (!window.open) return NextResponse.json({ error: window.reason, locked: true }, { status: 403 });

  const nextSide = applyScoreDelta(slot === "home" ? match.home_score : match.away_score, delta);
  const { data: updatedMatch, error: updateMatchError } = await supabase
    .from("matches")
    .update({
      ...(slot === "home" ? { home_score: nextSide } : { away_score: nextSide }),
      ...liveStatusPatch(match.status, "live")
    })
    .eq("id", matchId)
    .select("id,home_score,away_score,status")
    .single();
  if (updateMatchError) {
    return NextResponse.json({ error: updateMatchError.message || "No tenes permisos para cargar goles en este partido." }, { status: 403 });
  }

  const score = scoreAfterTouch(match, slot, delta);
  const savedMatch = updatedMatch as ScoreUpdate;
  return NextResponse.json({
    match: savedMatch,
    score: { home: normalized(savedMatch.home_score ?? score.home), away: normalized(savedMatch.away_score ?? score.away) },
    reason: `Gol del ${sideLabels[slot]}. Va ${normalized(savedMatch.home_score ?? score.home)} - ${normalized(savedMatch.away_score ?? score.away)}.`
  });
}
