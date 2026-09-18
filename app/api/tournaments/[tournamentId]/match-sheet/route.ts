import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getTournamentAccess } from "@/lib/tournament-access";
import { createMatchSheetEntry, type MatchSheetInput } from "@/lib/tournament-match-sheet";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ tournamentId: string }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  const { tournamentId } = await context.params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para operar el torneo." }, { status: 401 });

  const access = await getTournamentAccess({ supabase, tournamentId, userId: auth.user.id });
  if (!access.canOperate) {
    return NextResponse.json({ error: "No tenes acceso operativo para este torneo." }, { status: 403 });
  }

  let body: MatchSheetInput;
  try {
    body = (await request.json()) as MatchSheetInput;
  } catch {
    return NextResponse.json({ error: "Solicitud invalida." }, { status: 400 });
  }

  const result = await createMatchSheetEntry({
    body,
    supabase,
    tournamentId,
    userId: auth.user.id
  });
  if (result.error) return NextResponse.json({ error: result.error }, { status: result.status });

  return NextResponse.json(result.data);
}
