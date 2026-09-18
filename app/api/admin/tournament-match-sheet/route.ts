import { NextResponse, type NextRequest } from "next/server";
import { requirePrimaryAdmin } from "@/lib/admin-server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { createMatchSheetEntry, type MatchSheetInput } from "@/lib/tournament-match-sheet";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const { supabase, userId, error } = await requirePrimaryAdmin();
  if (error || !supabase) return error;

  const db = createSupabaseServiceClient() ?? supabase;
  let body: MatchSheetInput;
  try {
    body = (await request.json()) as MatchSheetInput;
  } catch {
    return NextResponse.json({ error: "Solicitud invalida." }, { status: 400 });
  }

  const result = await createMatchSheetEntry({ body, supabase: db, userId });
  if (result.error) return NextResponse.json({ error: result.error }, { status: result.status });
  const data = result.data;
  if (!data) return NextResponse.json({ error: "No se pudo cargar el evento del acta." }, { status: 400 });

  return NextResponse.json({
    event: data.event,
    suspension: data.suspension
  });
}
