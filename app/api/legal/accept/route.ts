import { NextResponse, type NextRequest } from "next/server";
import { legalVersions } from "@/lib/legal";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function clientIp(request: NextRequest) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || null;
  return request.headers.get("x-real-ip") || null;
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para aceptar los terminos." }, { status: 401 });

  const payload = await request.json().catch(() => ({})) as { source?: string };
  const { data, error } = await supabase.rpc("record_legal_acceptance", {
    accepted_user_id: auth.user.id,
    accepted_email: auth.user.email ?? null,
    accepted_terms_version: legalVersions.terms,
    accepted_privacy_version: legalVersions.privacy,
    accepted_liability_version: legalVersions.liability,
    accepted_source: typeof payload.source === "string" ? payload.source : "app",
    accepted_ip_address: clientIp(request),
    accepted_user_agent: request.headers.get("user-agent")
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ acceptance: data });
}
