import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  applyScoreDelta,
  isLiveScoreSide,
  isValidLiveScoreDelta,
  liveScoreWindowState,
  liveWindowLeadMs,
  type LiveScoreSide
} from "@/lib/live-score";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getTournamentAccess } from "@/lib/tournament-access";
import { sePuedeCerrarElActa } from "@/lib/fixtures";

type LiveScoreBody = {
  // Un amistoso no cuelga de un torneo: se reconoce por su propio id, igual que en auto-create.
  friendlyMatchId?: string;
  matchId?: string;
  slot?: string;
  delta?: number;
  /** Cerrar el resultado (el partido termino). Esta accion no lleva `slot` ni `delta`. */
  finalizar?: boolean;
  /**
   * El marcador con el que se cierra, cuando el que transmite eligio corregirlo. Solo vale junto con
   * `finalizar` (ver `normalizarCorreccion`).
   */
  marcador?: { home?: unknown; away?: unknown };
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

/** Lo que hace falta de la fila para decidir si se puede cerrar el resultado. */
type CierreDeResultado = {
  status?: string | null;
  result_locked_at?: string | null;
  scheduled_at?: string | null;
};

/**
 * La correccion del marcador que puede venir JUNTO con el cierre.
 *
 * Por que existe: el canal transmitio un partido, corto la transmision, la volvio a arrancar, y al
 * cerrar la base tenia 0-1 cuando el partido habia sido 3-2 (los goles de la primera transmision no
 * habian quedado guardados). La pantalla se da cuenta -tiene anotados mas goles que la base- y le
 * pregunta al que transmite con que marcador cerrar. Si elige corregir, la correccion viaja aca y se
 * guarda EN EL MISMO paso que el cierre: no queda un resultado corregido sin cerrar ni al reves.
 *
 * No es un camino para "escribir el marcador a mano" en cualquier momento: solo se acepta junto con
 * `finalizar`, o sea una vez, al cerrar, y con los permisos de siempre (los mismos que para cargar goles).
 */
function normalizarCorreccion(marcador: { home?: unknown; away?: unknown } | undefined) {
  if (!marcador) return { error: "", valores: null };
  const casa = Number(marcador.home);
  const fuera = Number(marcador.away);
  const esValido = (valor: number) => Number.isInteger(valor) && valor >= 0 && valor <= 99;
  if (!esValido(casa) || !esValido(fuera)) {
    return { error: "El marcador tiene que ser un numero entero de 0 a 99 en cada lado.", valores: null };
  }
  return { error: "", valores: { away_score: fuera, home_score: casa } };
}

/**
 * LA VENTANA PARA CERRAR EL RESULTADO NO ES LA MISMA QUE LA DEL MARCADOR EN VIVO.
 *
 * Cargar un gol es una correccion mientras el partido se juega: por eso la ventana abre 45 minutos antes
 * del horario y cierra 4 horas despues del inicio. Cerrar el resultado, en cambio, es el final del
 * partido: el que organiza tiene que poder hacerlo sin mirar el reloj. Se pide lo unico que no se puede
 * permitir: que el partido ya haya empezado (o que no tenga horario), que no este cancelado y que no
 * este cerrado. Si ya estaba cerrado, se responde que si en vez de dar un error: dos toques seguidos en
 * "Finalizar" no pueden terminar en un mensaje rojo.
 */
function canCloseResult(row: CierreDeResultado, nowMs = Date.now()) {
  if (row.result_locked_at || row.status === "final") {
    return { already: true, ok: true, reason: "El resultado ya estaba cerrado." };
  }
  if (row.status === "cancelled") {
    return { already: false, ok: false, reason: "El partido esta cancelado: no se cierra un resultado." };
  }
  const start = row.scheduled_at ? new Date(row.scheduled_at).getTime() : Number.NaN;
  if (Number.isFinite(start) && nowMs < start - liveWindowLeadMs) {
    return {
      already: false,
      ok: false,
      reason: "Todavia no empezo el partido: el resultado se cierra despues del horario."
    };
  }
  return { already: false, ok: true, reason: "" };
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
 *
 * Y hace dos cosas, no una: suma o resta un gol (`slot` + `delta`) y CIERRA EL RESULTADO
 * (`finalizar: true`, que el partido termino). Cerrar guarda el marcador que ya esta, lo deja final y
 * lo bloquea. Las dos acciones comparten los permisos y este es el unico camino que sabe de que tabla es
 * el partido: la pantalla del telefono y la del partido en la app no eligen la tabla, la piden aca.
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
  // Cerrar el resultado es la otra accion de este endpoint: guarda el marcador que ya esta y lo bloquea.
  const finalizar = body.finalizar === true;

  if (!friendlyMatchId && !matchId) return NextResponse.json({ error: "Falta el partido." }, { status: 400 });

  /*
   * El lado y el toque solo hacen falta para cargar un gol: cerrando el resultado no se toca el marcador.
   * Se resuelven una vez aca y cada rama los exige antes de usarlos, asi la regla esta en un solo lugar
   * (y el mensaje es el mismo en las dos).
   */
  const lado = isLiveScoreSide(slot) ? slot : null;
  const toque = lado !== null && isValidLiveScoreDelta(delta) ? Number(delta) : null;
  const faltaElGol = "Marca si el gol es del local o del visitante, y si suma o resta.";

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

    if (finalizar) {
      const cierre = canCloseResult(friendly);
      const correccion = normalizarCorreccion(body.marcador);
      if (correccion.error) return NextResponse.json({ error: correccion.error }, { status: 400 });
      const base = correccion.valores
        ? { away: normalized(correccion.valores.away_score), home: normalized(correccion.valores.home_score) }
        : { away: normalized(friendly.away_score), home: normalized(friendly.home_score) };
      if (!cierre.ok) return NextResponse.json({ error: cierre.reason }, { status: 409 });
      if (cierre.already) return NextResponse.json({ already: true, closed: true, reason: cierre.reason, score: base });
      const { data: cerrado, error: errorCierre } = await supabase
        .from("friendly_matches")
        .update({
          ...(correccion.valores ?? {}),
          result_locked_at: new Date().toISOString(),
          status: "final"
        })
        .eq("id", friendlyMatchId)
        .select("home_score,away_score")
        .single();
      if (errorCierre) {
        return NextResponse.json({ error: errorCierre.message || "No tenes permisos para cerrar este resultado." }, { status: 403 });
      }
      const fila = cerrado as { home_score: number | null; away_score: number | null } | null;
      return NextResponse.json({
        closed: true,
        reason: `Resultado final: ${normalized(fila?.home_score ?? base.home)} - ${normalized(fila?.away_score ?? base.away)}.`,
        score: { away: normalized(fila?.away_score ?? base.away), home: normalized(fila?.home_score ?? base.home) }
      });
    }

    if (lado === null || toque === null) return NextResponse.json({ error: faltaElGol }, { status: 400 });

    const window = liveScoreWindowState({
      scheduledAt: friendly.scheduled_at,
      status: friendly.status,
      resultLockedAt: friendly.result_locked_at
    });
    if (!window.open) return NextResponse.json({ error: window.reason, locked: true }, { status: 403 });

    const nextSide = applyScoreDelta(lado === "home" ? friendly.home_score : friendly.away_score, toque);
    const { data: updated, error: updateError } = await supabase
      .from("friendly_matches")
      .update({
        ...(lado === "home" ? { home_score: nextSide } : { away_score: nextSide }),
        ...liveStatusPatch(friendly.status, "result_pending")
      })
      .eq("id", friendlyMatchId)
      .select("id,home_score,away_score,status")
      .single();
    if (updateError) {
      return NextResponse.json({ error: updateError.message || "No tenes permisos para cargar goles en este amistoso." }, { status: 403 });
    }

    const score = scoreAfterTouch(friendly, lado, toque);
    const saved = updated as ScoreUpdate;
    return NextResponse.json({
      match: saved,
      score: { home: normalized(saved.home_score ?? score.home), away: normalized(saved.away_score ?? score.away) },
      reason: `Gol del ${sideLabels[lado]}. Va ${normalized(saved.home_score ?? score.home)} - ${normalized(saved.away_score ?? score.away)}.`
    });
  }

  const { data: match, error: matchError } = await supabase
    .from("matches")
      .select("id,tournament_id,venue_id,home_team_id,away_team_id,scheduled_at,status,home_score,away_score,home_penalties,away_penalties,phase,result_locked_at")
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

  if (finalizar) {
    const cierre = canCloseResult(match);
    const correccion = normalizarCorreccion(body.marcador);
    if (correccion.error) return NextResponse.json({ error: correccion.error }, { status: 400 });
    const score = correccion.valores
      ? { away: normalized(correccion.valores.away_score), home: normalized(correccion.valores.home_score) }
      : { away: normalized(match.away_score), home: normalized(match.home_score) };
    if (!cierre.ok) return NextResponse.json({ error: cierre.reason }, { status: 409 });
    if (cierre.already) return NextResponse.json({ already: true, closed: true, reason: cierre.reason, score });

    /*
      P1.2 · EL CIERRE DESDE EL VIVO PASA POR LA REGLA DEL ACTA (11/10/2026)

      LO QUE PASABA: este era el unico camino que escribia `status: "final"` sin pasar por
      `sePuedeCerrarElActa` (`lib/fixtures.ts:320`), que es la regla que ya aplica la revision de
      resultados en el panel (`app/api/admin/match-results/review/route.ts:94-103`) y que vive en
      `lib/fixtures.ts` justamente para que sea la misma en todos lados.

      EL AGUJERO, en concreto: en una eliminatoria, cerrar desde el vivo un partido empatado -o con una
      definicion por penales tambien empatada, o con penales cargados en un partido que se definio en
      los 90- dejaba el partido en `final` SIN ganador. El cuadro se quedaba trabado en silencio: sin
      error a la vista, pero sin nadie que avance a la ronda siguiente.

      LO QUE HACE AHORA: antes de cerrar, arma el acta con el marcador que se esta por escribir y los
      penales guardados, y si la regla la rechaza devuelve 409 con el motivo, sin tocar el partido. El
      mensaje es el mismo que ve el organizador en el panel, asi que se explica solo.
    */
    const actaDelCierre = {
      phase: match.phase,
      home_score: correccion.valores ? correccion.valores.home_score : match.home_score,
      away_score: correccion.valores ? correccion.valores.away_score : match.away_score,
      home_penalties: match.home_penalties ?? null,
      away_penalties: match.away_penalties ?? null
    };
    const actaLegal = sePuedeCerrarElActa(actaDelCierre);
    if (!actaLegal.ok) return NextResponse.json({ error: actaLegal.motivo }, { status: 409 });

    const { data: cerrado, error: errorCierre } = await supabase
      .from("matches")
      .update({
        ...(correccion.valores ?? {}),
        result_locked_at: new Date().toISOString(),
        status: "final"
      })
      .eq("id", matchId)
      .select("home_score,away_score")
      .single();
    if (errorCierre) {
      return NextResponse.json({ error: errorCierre.message || "No tenes permisos para cerrar este resultado." }, { status: 403 });
    }
    const fila = cerrado as { home_score: number | null; away_score: number | null } | null;
    return NextResponse.json({
      closed: true,
      reason: `Resultado final: ${normalized(fila?.home_score ?? score.home)} - ${normalized(fila?.away_score ?? score.away)}.`,
      score: { away: normalized(fila?.away_score ?? score.away), home: normalized(fila?.home_score ?? score.home) }
    });
  }

  if (lado === null || toque === null) return NextResponse.json({ error: faltaElGol }, { status: 400 });

  const window = liveScoreWindowState({
    scheduledAt: match.scheduled_at,
    status: match.status,
    resultLockedAt: match.result_locked_at
  });
  if (!window.open) return NextResponse.json({ error: window.reason, locked: true }, { status: 403 });

  const nextSide = applyScoreDelta(lado === "home" ? match.home_score : match.away_score, toque);
  const { data: updatedMatch, error: updateMatchError } = await supabase
    .from("matches")
    .update({
      ...(lado === "home" ? { home_score: nextSide } : { away_score: nextSide }),
      ...liveStatusPatch(match.status, "live")
    })
    .eq("id", matchId)
    .select("id,home_score,away_score,status")
    .single();
  if (updateMatchError) {
    return NextResponse.json({ error: updateMatchError.message || "No tenes permisos para cargar goles en este partido." }, { status: 403 });
  }

  const score = scoreAfterTouch(match, lado, toque);
  const savedMatch = updatedMatch as ScoreUpdate;
  return NextResponse.json({
    match: savedMatch,
    score: { home: normalized(savedMatch.home_score ?? score.home), away: normalized(savedMatch.away_score ?? score.away) },
    reason: `Gol del ${sideLabels[lado]}. Va ${normalized(savedMatch.home_score ?? score.home)} - ${normalized(savedMatch.away_score ?? score.away)}.`
  });
}
