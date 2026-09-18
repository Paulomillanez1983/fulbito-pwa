import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getTournamentAccess } from "@/lib/tournament-access";
import type { TournamentStaff, TournamentStaffRole } from "@/lib/types";

export const dynamic = "force-dynamic";

const allowedInviteRoles = new Set<TournamentStaffRole>(["admin", "referee", "scorekeeper"]);

type RouteContext = {
  params: Promise<{ tournamentId: string }>;
};

function normalizeEmail(value: unknown) {
  if (typeof value !== "string") return "";
  return value.trim().toLowerCase().slice(0, 180);
}

export async function POST(request: NextRequest, context: RouteContext) {
  const { tournamentId } = await context.params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para gestionar accesos." }, { status: 401 });

  const access = await getTournamentAccess({ supabase, tournamentId, userId: auth.user.id });
  if (!access.canManageStaff) {
    return NextResponse.json({ error: "No tenes permiso para invitar operadores a este torneo." }, { status: 403 });
  }

  let body: { email?: string; role?: TournamentStaffRole };
  try {
    body = (await request.json()) as { email?: string; role?: TournamentStaffRole };
  } catch {
    return NextResponse.json({ error: "Solicitud invalida." }, { status: 400 });
  }

  const email = normalizeEmail(body.email);
  const role = body.role;
  if (!email || !email.includes("@")) return NextResponse.json({ error: "Ingresa un email valido." }, { status: 400 });
  if (!role || !allowedInviteRoles.has(role)) return NextResponse.json({ error: "Rol operativo invalido." }, { status: 400 });

  const { data: existing } = await supabase
    .from("tournament_staff")
    .select("*")
    .eq("tournament_id", tournamentId)
    .is("user_id", null)
    .ilike("invited_email", email)
    .eq("role", role)
    .maybeSingle();

  if (existing) {
    const { data: updated, error: updateError } = await supabase
      .from("tournament_staff")
      .update({ status: "invited" })
      .eq("id", existing.id)
      .select()
      .single();
    if (updateError) return NextResponse.json({ error: updateError.message }, { status: 400 });
    return NextResponse.json({ staff: updated as TournamentStaff });
  }

  const { data: inserted, error: insertError } = await supabase
    .from("tournament_staff")
    .insert({
      tournament_id: tournamentId,
      invited_email: email,
      role,
      status: "invited",
      created_by: auth.user.id
    })
    .select()
    .single();
  if (insertError) return NextResponse.json({ error: insertError.message }, { status: 400 });

  return NextResponse.json({ staff: inserted as TournamentStaff });
}
