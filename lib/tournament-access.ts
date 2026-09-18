import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import type { TournamentStaffRole } from "@/lib/types";

const operatorStaffRoles = new Set<TournamentStaffRole>(["owner", "admin", "referee", "scorekeeper"]);
const staffManagerRoles = new Set<TournamentStaffRole>(["owner", "admin"]);

type TournamentAccessResult = {
  canManageStaff: boolean;
  canOperate: boolean;
  isAdmin: boolean;
  isOrganizer: boolean;
  isVenueOwner: boolean;
  staffRoles: TournamentStaffRole[];
};

export async function claimTournamentStaffInvites({
  email,
  tournamentId,
  userId
}: {
  email?: string | null;
  tournamentId: string;
  userId: string;
}) {
  const normalizedEmail = email?.trim().toLowerCase();
  if (!normalizedEmail) return;
  const service = createSupabaseServiceClient();
  if (!service) return;

  await service
    .from("tournament_staff")
    .update({ status: "active", user_id: userId })
    .eq("tournament_id", tournamentId)
    .eq("status", "invited")
    .ilike("invited_email", normalizedEmail);
}

export async function getTournamentAccess({
  supabase,
  tournamentId,
  userId
}: {
  supabase: SupabaseClient;
  tournamentId: string;
  userId: string;
}): Promise<TournamentAccessResult> {
  const [rolesResult, tournamentResult, staffResult] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", userId),
    supabase.from("tournaments").select("id,organizer_id,venue_id").eq("id", tournamentId).maybeSingle(),
    supabase
      .from("tournament_staff")
      .select("role")
      .eq("tournament_id", tournamentId)
      .eq("user_id", userId)
      .eq("status", "active")
  ]);

  const userRoles = (rolesResult.data ?? []).map((row) => String(row.role));
  const isAdmin = userRoles.includes("admin");
  const tournament = tournamentResult.data as { organizer_id: string | null; venue_id: string | null } | null;
  const isOrganizer = tournament?.organizer_id === userId;
  let isVenueOwner = false;

  if (tournament?.venue_id) {
    const { data: venue } = await supabase
      .from("venues")
      .select("owner_id")
      .eq("id", tournament.venue_id)
      .maybeSingle();
    isVenueOwner = venue?.owner_id === userId;
  }

  const staffRoles = ((staffResult.data ?? []) as Array<{ role: TournamentStaffRole }>).map((row) => row.role);
  const hasOperatorStaffRole = staffRoles.some((role) => operatorStaffRoles.has(role));
  const hasStaffManagerRole = staffRoles.some((role) => staffManagerRoles.has(role));

  return {
    canManageStaff: isAdmin || isOrganizer || isVenueOwner || hasStaffManagerRole,
    canOperate: isAdmin || isOrganizer || isVenueOwner || hasOperatorStaffRole,
    isAdmin,
    isOrganizer,
    isVenueOwner,
    staffRoles
  };
}
