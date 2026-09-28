import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function readPayload(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = await request.json();
    return {
      teamId: String(body.teamId || "").trim(),
      tournamentId: String(body.tournamentId || "").trim(),
      inviteCode: String(body.inviteCode || "").trim()
    };
  }

  const formData = await request.formData();
  return {
    teamId: String(formData.get("teamId") || "").trim(),
    tournamentId: String(formData.get("tournamentId") || "").trim(),
    inviteCode: String(formData.get("inviteCode") || "").trim()
  };
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para inscribir tu equipo." }, { status: 401 });

  const { teamId, tournamentId, inviteCode } = await readPayload(request);
  if (!teamId || (!tournamentId && !inviteCode)) return NextResponse.json({ error: "Falta equipo o copa para inscribir." }, { status: 400 });

  const { data: team, error: teamError } = await supabase
    .from("teams")
    .select("id,name,owner_id")
    .eq("id", teamId)
    .maybeSingle();

  if (teamError) return NextResponse.json({ error: teamError.message }, { status: 400 });
  if (!team) return NextResponse.json({ error: "No se encontro el equipo." }, { status: 404 });
  if (team.owner_id !== auth.user.id) return NextResponse.json({ error: "Solo el dueno del club puede inscribirlo en esta copa." }, { status: 403 });

  /*
   * TODOS LOS EQUIPOS SON EQUIPO PRO: SIN SUSCRIPCION VIGENTE NO HAY INSCRIPCION.
   *
   * Esta ruta inscribia el equipo con `status: "approved"` sin mirar ningun pago, asi que un equipo
   * podia competir gratis aunque su Equipo Pro estuviera vencido o nunca hubiera existido. Cerrar
   * solo el alta de equipos no alcanzaba: la inscripcion es el momento en que el equipo recibe el
   * valor, y por lo tanto donde la regla tiene que valer.
   *
   * La inscripcion que hace el pago NO pasa por aca (va por `applyPostApprovalActions`), asi que este
   * control no puede romper el flujo pago.
   */
  const { data: teamEntitlement, error: entitlementError } = await supabase
    .from("account_entitlements")
    .select("id,expires_at")
    .eq("owner_id", auth.user.id)
    .eq("plan_code", "team_pro")
    .eq("target_type", "team")
    .eq("target_id", team.id)
    .order("expires_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  if (entitlementError) return NextResponse.json({ error: entitlementError.message }, { status: 400 });

  const expiresAt = teamEntitlement?.expires_at ? new Date(teamEntitlement.expires_at).getTime() : null;
  const tieneEquipoPro = Boolean(teamEntitlement) && (expiresAt === null || expiresAt > Date.now());
  if (!tieneEquipoPro) {
    return NextResponse.json(
      {
        error: "Todos los equipos son Equipo Pro: activa Equipo Pro antes de inscribir el equipo.",
        code: "team_pro_required",
        planCode: "team_pro"
      },
      { status: 402 }
    );
  }

  let resolvedTournamentId = tournamentId;
  if (inviteCode) {
    const { data: acceptedTournamentId, error: inviteError } = await supabase.rpc("accept_tournament_team_invite", {
      invite_code: inviteCode,
      accepted_team_id: team.id
    });
    if (inviteError) return NextResponse.json({ error: inviteError.message }, { status: 400 });
    resolvedTournamentId = String(acceptedTournamentId || "");
  } else {
    const { error: enrollError } = await supabase
      .from("tournament_teams")
      .upsert(
        { tournament_id: resolvedTournamentId, team_id: team.id, status: "approved" },
        { onConflict: "tournament_id,team_id" }
      );

    if (enrollError) return NextResponse.json({ error: enrollError.message }, { status: 400 });
  }

  const { data: tournament, error: tournamentError } = await supabase
    .from("tournaments")
    .select("id,name,field_mode")
    .eq("id", resolvedTournamentId)
    .maybeSingle();

  if (tournamentError) return NextResponse.json({ error: tournamentError.message }, { status: 400 });
  if (!tournament) return NextResponse.json({ error: "No se encontro la copa." }, { status: 404 });

  return NextResponse.json({
    team: { id: team.id, name: team.name },
    tournament: { id: tournament.id, name: tournament.name, fieldMode: tournament.field_mode }
  });
}
