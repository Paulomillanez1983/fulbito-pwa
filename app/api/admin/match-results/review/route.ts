import { NextResponse, type NextRequest } from "next/server";
import { advanceTournamentBracket, sePuedeCerrarElActa } from "@/lib/fixtures";
import { isAllowedAdminEmail } from "@/lib/admin-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ArenaMatch, MatchResultSubmission } from "@/lib/types";

type ReviewBody = {
  submissionId?: string;
  status?: "accepted" | "rejected";
};

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra como admin, organizador o veedor para revisar resultados." }, { status: 401 });

  let body: ReviewBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud invalida." }, { status: 400 });
  }

  const submissionId = String(body.submissionId || "").trim();
  const status = body.status;
  if (!submissionId || (status !== "accepted" && status !== "rejected")) {
    return NextResponse.json({ error: "Falta resultado o estado de revision." }, { status: 400 });
  }

  const { data: submission, error: submissionError } = await supabase
    .from("match_result_submissions")
    .select("*")
    .eq("id", submissionId)
    .maybeSingle();
  if (submissionError) return NextResponse.json({ error: submissionError.message }, { status: 400 });
  if (!submission) return NextResponse.json({ error: "No encontramos ese resultado enviado." }, { status: 404 });

  const currentSubmission = submission as MatchResultSubmission;
  const { data: match, error: matchError } = await supabase
    .from("matches")
    .select("*")
    .eq("id", currentSubmission.match_id)
    .maybeSingle();
  if (matchError) return NextResponse.json({ error: matchError.message }, { status: 400 });
  if (!match) return NextResponse.json({ error: "No encontramos el partido asociado." }, { status: 404 });

  let reviewedMatch = match as ArenaMatch;
  const { data: rolesData, error: rolesError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", auth.user.id);
  if (rolesError) return NextResponse.json({ error: rolesError.message }, { status: 400 });

  const roles = (rolesData ?? []).map((item) => String(item.role));
  const canReviewByRole = roles.includes("admin") && isAllowedAdminEmail(auth.user.email);
  let canReviewAsTournamentStaff = false;
  if (!canReviewByRole) {
    const { data: staffRows, error: staffError } = await supabase
      .from("tournament_staff")
      .select("id")
      .eq("tournament_id", reviewedMatch.tournament_id)
      .eq("user_id", auth.user.id)
      .eq("status", "active")
      .in("role", ["owner", "admin", "referee", "scorekeeper"])
      .limit(1);
    if (staffError) return NextResponse.json({ error: staffError.message }, { status: 400 });
    canReviewAsTournamentStaff = Boolean(staffRows?.length);
  }
  let canReviewAsOrganizer = false;
  if (!canReviewByRole && !canReviewAsTournamentStaff) {
    const { data: tournament, error: tournamentError } = await supabase
      .from("tournaments")
      .select("organizer_id")
      .eq("id", reviewedMatch.tournament_id)
      .maybeSingle();
    if (tournamentError) return NextResponse.json({ error: tournamentError.message }, { status: 400 });
    canReviewAsOrganizer = tournament?.organizer_id === auth.user.id;
  }

  if (!canReviewByRole && !canReviewAsTournamentStaff && !canReviewAsOrganizer) {
    return NextResponse.json({ error: "No tenes permisos para revisar este resultado." }, { status: 403 });
  }

  let bracketUpdate: { updated: number } | null = null;
  if (status === "accepted") {
    /*
     * La regla vive en `sePuedeCerrarElActa`, en un solo lugar, y es la misma que corre la prueba
     * automatica. Antes estaba escrita aca como una condicion suelta que rechazaba el empate en
     * eliminatorias y mandaba a "cargar penales", SIN que existiera ninguna pantalla para
     * cargarlos: el mensaje prometia una salida que el sistema no tenia.
     */
    const revision = sePuedeCerrarElActa({
      phase: reviewedMatch.phase,
      home_score: currentSubmission.home_score,
      away_score: currentSubmission.away_score,
      home_penalties: currentSubmission.home_penalties ?? null,
      away_penalties: currentSubmission.away_penalties ?? null
    });
    if (!revision.ok) {
      return NextResponse.json({ error: revision.motivo }, { status: 400 });
    }
    const { data: updatedMatch, error: updateMatchError } = await supabase
      .from("matches")
      .update({
        home_score: currentSubmission.home_score,
        away_score: currentSubmission.away_score,
        /*
         * Se escriben SIEMPRE los dos, incluso en null. Si una acta corregida ya no trae
         * definicion por penales, no puede quedar pegada la de la version anterior: el cuadro
         * avanzaria con un ganador que ya no existe.
         */
        home_penalties: currentSubmission.home_penalties ?? null,
        away_penalties: currentSubmission.away_penalties ?? null,
        status: "final",
        result_locked_at: new Date().toISOString()
      })
      .eq("id", currentSubmission.match_id)
      .select()
      .single();
    if (updateMatchError) {
      return NextResponse.json({ error: updateMatchError.message || "No se pudo cerrar el marcador oficial." }, { status: 403 });
    }
    reviewedMatch = updatedMatch as ArenaMatch;
    bracketUpdate = await advanceTournamentBracket({ supabase, tournamentId: reviewedMatch.tournament_id });
  }

  const { data: reviewedSubmission, error: reviewError } = await supabase
    .from("match_result_submissions")
    .update({ status })
    .eq("id", submissionId)
    .select()
    .single();
  if (reviewError) {
    return NextResponse.json({ error: reviewError.message || "No tenes permisos para revisar este resultado." }, { status: 403 });
  }

  return NextResponse.json({
    submission: reviewedSubmission as MatchResultSubmission,
    match: reviewedMatch,
    bracketUpdate,
    reason: status === "accepted" ? "Resultado aprobado. La tabla y la llave se actualizan con este marcador." : "Resultado rechazado. El partido queda pendiente."
  });
}
