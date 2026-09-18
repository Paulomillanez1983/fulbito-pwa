import { LoginPanel } from "@/components/login-panel";
import { TournamentOperationsPanel } from "@/components/tournament-operations-panel";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { claimTournamentStaffInvites, getTournamentAccess } from "@/lib/tournament-access";
import type { ArenaMatch, ArenaPlayer, ArenaTeam, ArenaTournament, ArenaTournamentTeam, MatchEvent, PlayerSuspension, TournamentStaff } from "@/lib/types";
import type { ReactNode } from "react";

type TournamentOperatePageProps = {
  params: Promise<{ slug: string }>;
};

export const dynamic = "force-dynamic";
export const revalidate = 0;

function EmptyState({
  action,
  body,
  title
}: {
  action?: ReactNode;
  body: string;
  title: string;
}) {
  return (
    <main className="operator-page">
      <section className="operator-empty-state">
        <span>Fulbito Arena</span>
        <h1>{title}</h1>
        <p>{body}</p>
        {action}
      </section>
    </main>
  );
}

export default async function TournamentOperatePage({ params }: TournamentOperatePageProps) {
  const { slug } = await params;
  const env = getSupabaseEnv();
  const supabase = await createSupabaseServerClient();

  if (!env.configured || !supabase) {
    return <EmptyState title="Panel no configurado" body="Faltan variables de Supabase para operar torneos." />;
  }

  const { data: tournamentData } = await supabase
    .from("tournaments")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  const tournament = tournamentData as ArenaTournament | null;

  if (!tournament) {
    return (
      <EmptyState
        title="Torneo no encontrado"
        body="No encontramos ese torneo. Verifica el link operativo recibido."
        action={<a href="/">Volver a Fulbito</a>}
      />
    );
  }

  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) {
    return (
      <main className="operator-page">
        <section className="operator-empty-state operator-empty-state--login">
          <span>Acceso operativo</span>
          <h1>Entra para operar {tournament.name}</h1>
          <p>Usa Google con el email autorizado por el organizador. Si todavia no tenes acceso, pedile que te invite como planillero o arbitro.</p>
        </section>
        <LoginPanel configured={env.configured} nextTarget={`/t/${slug}/operar`} tournamentName={tournament.name} />
      </main>
    );
  }

  await claimTournamentStaffInvites({
    email: user.email,
    tournamentId: tournament.id,
    userId: user.id
  });

  const access = await getTournamentAccess({ supabase, tournamentId: tournament.id, userId: user.id });
  if (!access.canOperate) {
    return (
      <EmptyState
        title="Acceso operativo pendiente"
        body="Tu cuenta no esta habilitada para operar este torneo. El organizador puede agregarte como planillero, arbitro u operador desde este panel."
        action={<a href={`/t/${tournament.slug}`}>Ver portal publico</a>}
      />
    );
  }

  if (tournament.commercial_status !== "active") {
    return (
      <EmptyState
        title="Torneo pendiente de activacion"
        body="Este panel operativo se habilita cuando el torneo tiene activacion comercial vigente. Asi Fulbito no regala servicios que tienen costo."
        action={<a href="/">Volver a Fulbito</a>}
      />
    );
  }

  const [
    tournamentTeamsResult,
    matchesResult,
    staffResult,
    matchEventsResult,
    suspensionsResult
  ] = await Promise.all([
    supabase.from("tournament_teams").select("tournament_id,team_id,group_code,seed,status,created_at").eq("tournament_id", tournament.id),
    supabase.from("matches").select("*").eq("tournament_id", tournament.id).order("scheduled_at", { ascending: true, nullsFirst: false }).order("match_order", { ascending: true }),
    supabase.from("tournament_staff").select("*").eq("tournament_id", tournament.id).order("created_at", { ascending: false }).limit(80),
    supabase.from("match_events").select("*").eq("tournament_id", tournament.id).order("created_at", { ascending: true }).limit(1200),
    supabase.from("player_suspensions").select("*").eq("tournament_id", tournament.id).order("created_at", { ascending: false }).limit(200)
  ]);

  const tournamentTeams = ((tournamentTeamsResult.data ?? []) as ArenaTournamentTeam[]).filter((row) => row.status !== "rejected");
  const teamIds = Array.from(new Set(tournamentTeams.map((row) => row.team_id).filter(Boolean)));
  const [teamsResult, playersResult] = teamIds.length
    ? await Promise.all([
        supabase.from("teams").select("*").in("id", teamIds).order("name", { ascending: true }),
        supabase.from("team_members").select("*").in("team_id", teamIds).order("team_id", { ascending: true }).order("jersey_number", { ascending: true, nullsFirst: false })
      ])
    : [{ data: [] }, { data: [] }];

  return (
    <TournamentOperationsPanel
      canManageStaff={access.canManageStaff}
      initialMatchEvents={(matchEventsResult.data ?? []) as MatchEvent[]}
      initialStaff={(staffResult.data ?? []) as TournamentStaff[]}
      initialSuspensions={(suspensionsResult.data ?? []) as PlayerSuspension[]}
      matches={(matchesResult.data ?? []) as ArenaMatch[]}
      players={(playersResult.data ?? []) as ArenaPlayer[]}
      teams={(teamsResult.data ?? []) as ArenaTeam[]}
      tournament={tournament}
    />
  );
}
