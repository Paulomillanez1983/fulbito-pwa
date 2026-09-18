import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para crear tu equipo." }, { status: 401 });

  const formData = await request.formData();
  const name = String(formData.get("teamName") || "").trim();
  if (!name) return NextResponse.json({ error: "El equipo necesita nombre." }, { status: 400 });

  const shortName = String(formData.get("shortName") || name.slice(0, 3)).trim().slice(0, 4).toUpperCase();
  const neighborhood = String(formData.get("neighborhood") || "").trim();
  const primaryColor = String(formData.get("primaryColor") || "#eec15c").trim() || "#eec15c";
  const tournamentId = String(formData.get("tournamentId") || "").trim();
  const inviteCode = String(formData.get("inviteCode") || "").trim();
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

  await supabase.from("profiles").upsert({
    id: auth.user.id,
    display_name: auth.user.user_metadata?.full_name ?? auth.user.user_metadata?.name ?? auth.user.email?.split("@")[0] ?? "Jugador Fulbito",
    avatar_url: auth.user.user_metadata?.avatar_url ?? null
  });

  const { data: team, error: teamError } = await supabase
    .from("teams")
    .insert({
      owner_id: auth.user.id,
      name,
      slug: `${slugify(name)}-${Date.now().toString(36)}`,
      short_name: shortName,
      neighborhood,
      primary_color: primaryColor,
      badge_url: null
    })
    .select("id,name")
    .single();

  if (teamError) return NextResponse.json({ error: teamError.message }, { status: 400 });

  if (effectiveTournamentId) {
    const { error: enrollError } = inviteCode
      ? await supabase.rpc("accept_tournament_team_invite", {
        invite_code: inviteCode,
        accepted_team_id: team.id
      })
      : await supabase
        .from("tournament_teams")
        .upsert(
          { tournament_id: effectiveTournamentId, team_id: team.id, status: "approved" },
          { onConflict: "tournament_id,team_id" }
        );
    if (enrollError) {
      return NextResponse.json({
        team,
        warning: `Equipo creado, pero no se pudo sumar a la copa: ${enrollError.message}`
      });
    }
  }

  return NextResponse.json({ team });
}
