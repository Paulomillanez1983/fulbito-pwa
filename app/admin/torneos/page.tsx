import { AdminTournamentsPanel } from "@/components/admin-tournaments-panel";
import { LoginPanel } from "@/components/login-panel";
import { hasAllowedAdminAccess } from "@/lib/admin-access";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AccountEntitlement, AppRole, ArenaMatch, ArenaPlayer, ArenaTeam, ArenaTournamentDraw, ArenaTournamentTeam, ArenaVenue, MatchEvent, PlayerSuspension, TournamentCommercialOrigin, TournamentCommercialStatus, TournamentDocument, TournamentPost, TournamentSponsor, TournamentStaff } from "@/lib/types";

export const dynamic = "force-dynamic";

type AdminProfile = {
  id: string;
  display_name: string;
  avatar_url: string | null;
};

type AdminTournament = {
  id: string;
  organizer_id: string | null;
  venue_id: string | null;
  name: string;
  slug: string;
  edition_label?: string | null;
  category_label?: string | null;
  division_label?: string | null;
  public_summary?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  public_visibility?: "public" | "unlisted" | "private";
  format: "league" | "world_cup" | "knockout";
  status: string;
  field_mode: "5v5" | "7v7" | "11v11";
  registration_fee: number;
  max_teams: number | null;
  starts_on: string | null;
  ends_on: string | null;
  playable_weekdays: number[];
  playable_start_time: string | null;
  playable_end_time: string | null;
  schedule_notes: string | null;
  rules: string | null;
  hero_url: string | null;
  commercial_origin?: TournamentCommercialOrigin;
  commercial_status?: TournamentCommercialStatus;
  commercial_source_venue_id?: string | null;
  commercial_source_payment_request_id?: string | null;
  commercial_note?: string | null;
  created_at: string;
  updated_at: string;
};

type AdminVenueSummary = Pick<ArenaVenue, "id" | "name" | "neighborhood" | "address" | "status">;

type AdminInviteLink = {
  id: string;
  kind: "tournament_team" | "team_player";
  tournament_id: string | null;
  team_id: string | null;
  created_by: string;
  expires_at: string | null;
  revoked_at: string | null;
  max_uses: number | null;
  use_count: number;
  created_at: string;
};

type AdminInviteAcceptance = {
  id: string;
  invite_link_id: string;
  tournament_id: string | null;
  team_id: string | null;
  accepted_by: string | null;
  accepted_at: string;
};

export default async function AdminTournamentsPage() {
  const env = getSupabaseEnv();
  const supabase = await createSupabaseServerClient();

  if (!env.configured || !supabase) {
    return (
      <main className="admin-shell">
        <section className="admin-hero">
          <span>Torneos</span>
          <h1>Supabase no esta configurado</h1>
          <p>Configura las variables de entorno para administrar torneos.</p>
        </section>
      </main>
    );
  }

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;

  if (!user) {
    return (
      <main className="admin-shell">
        <section className="admin-hero">
          <span>Torneos</span>
          <h1>Entrar como admin</h1>
          <p>Conecta tu cuenta de Google y despues vuelve a abrir /admin/torneos.</p>
        </section>
        <LoginPanel configured={env.configured} />
      </main>
    );
  }

  const { data: rolesData } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
  const roles = ((rolesData ?? []).map((item) => item.role) as AppRole[]) || [];

  if (!hasAllowedAdminAccess(roles, user.email)) {
    return (
      <main className="admin-shell">
        <header className="admin-topbar">
          <a href="/">Fulbito Arena</a>
          <span>Sin rol admin</span>
        </header>
        <section className="admin-hero">
          <span>Torneos</span>
          <h1>Esta cuenta no tiene rol admin</h1>
          <p>Este panel esta restringido al administrador principal de Fulbito.</p>
        </section>
      </main>
    );
  }

  const [tournamentsResult, tournamentTeamsResult, teamsResult, teamMembersResult, matchesResult, venuesResult, drawsResult, postsResult, documentsResult, sponsorsResult, staffResult, matchEventsResult, suspensionsResult, entitlementsResult, inviteLinksResult, inviteAcceptancesResult] = await Promise.all([
    supabase.from("tournaments").select("*").order("created_at", { ascending: false }).limit(240),
    supabase.from("tournament_teams").select("tournament_id,team_id,group_code,seed,status,created_at").order("created_at", { ascending: false }).limit(1600),
    supabase.from("teams").select("*").order("created_at", { ascending: false }).limit(800),
    supabase.from("team_members").select("*").order("team_id", { ascending: true }).order("jersey_number", { ascending: true, nullsFirst: false }).limit(2200),
    supabase.from("matches").select("*").order("scheduled_at", { ascending: true, nullsFirst: false }).order("match_order", { ascending: true }).limit(1800),
    supabase.from("venues").select("id,name,neighborhood,address,status").order("created_at", { ascending: false }).limit(320),
    supabase.from("tournament_draws").select("*").order("created_at", { ascending: false }).limit(360),
    supabase.from("tournament_posts").select("*").order("pinned", { ascending: false }).order("published_at", { ascending: false, nullsFirst: false }).limit(800),
    supabase.from("tournament_documents").select("*").order("created_at", { ascending: false }).limit(800),
    supabase.from("tournament_sponsors").select("*").order("starts_at", { ascending: false, nullsFirst: false }).limit(800),
    supabase.from("tournament_staff").select("*").order("created_at", { ascending: false }).limit(800),
    supabase.from("match_events").select("*").order("created_at", { ascending: true }).limit(2400),
    supabase.from("player_suspensions").select("*").order("created_at", { ascending: false }).limit(1200),
    supabase.from("account_entitlements").select("*").in("plan_code", ["tournament_pro", "team_pro", "featured_venue"]).order("created_at", { ascending: false }).limit(800),
    supabase.from("invite_links").select("id,kind,tournament_id,team_id,created_by,expires_at,revoked_at,max_uses,use_count,created_at").order("created_at", { ascending: false }).limit(1200),
    supabase.from("invite_acceptances").select("id,invite_link_id,tournament_id,team_id,accepted_by,accepted_at").order("accepted_at", { ascending: false }).limit(1600)
  ]);

  const tournaments = (tournamentsResult.data ?? []) as AdminTournament[];
  const tournamentTeams = (tournamentTeamsResult.data ?? []) as ArenaTournamentTeam[];
  const teams = (teamsResult.data ?? []) as ArenaTeam[];
  const players = (teamMembersResult.data ?? []) as ArenaPlayer[];
  const matches = (matchesResult.data ?? []) as ArenaMatch[];
  const venues = (venuesResult.data ?? []) as AdminVenueSummary[];
  const draws = (drawsResult.data ?? []) as ArenaTournamentDraw[];
  const posts = (postsResult.data ?? []) as TournamentPost[];
  const documents = (documentsResult.data ?? []) as TournamentDocument[];
  const sponsors = (sponsorsResult.data ?? []) as TournamentSponsor[];
  const staff = (staffResult.data ?? []) as TournamentStaff[];
  const matchEvents = (matchEventsResult.data ?? []) as MatchEvent[];
  const suspensions = (suspensionsResult.data ?? []) as PlayerSuspension[];
  const entitlements = (entitlementsResult.data ?? []) as AccountEntitlement[];
  const inviteLinks = (inviteLinksResult.data ?? []) as AdminInviteLink[];
  const inviteAcceptances = (inviteAcceptancesResult.data ?? []) as AdminInviteAcceptance[];
  const profileIds = Array.from(new Set([
    ...tournaments.map((tournament) => tournament.organizer_id).filter(Boolean),
    ...teams.map((team) => team.owner_id).filter(Boolean)
  ] as string[]));
  const profilesResult = profileIds.length
    ? await supabase.from("profiles").select("id,display_name,avatar_url").in("id", profileIds)
    : { data: [] };

  const memberCountByTeam = players.reduce<Record<string, number>>((groups, member) => {
    groups[member.team_id] = (groups[member.team_id] ?? 0) + 1;
    return groups;
  }, {});
  const teamsWithCounts = teams.map((team) => ({
    ...team,
    played: memberCountByTeam[team.id] ?? 0
  }));

  return (
    <AdminTournamentsPanel
      draws={draws}
      entitlements={entitlements}
      inviteAcceptances={inviteAcceptances}
      inviteLinks={inviteLinks}
      matchEvents={matchEvents}
      matches={matches}
      documents={documents}
      players={players}
      posts={posts}
      profiles={(profilesResult.data ?? []) as AdminProfile[]}
      sponsors={sponsors}
      staff={staff}
      suspensions={suspensions}
      teams={teamsWithCounts}
      tournamentTeams={tournamentTeams}
      tournaments={tournaments}
      venues={venues}
    />
  );
}
