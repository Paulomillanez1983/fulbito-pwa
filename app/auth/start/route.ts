import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sanitizeInternalNext } from "@/lib/safe-next";
import type { AppRole } from "@/lib/types";

const publicRoles: AppRole[] = ["player", "captain", "venue_owner", "organizer", "professor"];

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const roleParam = requestUrl.searchParams.get("role") as AppRole | null;
  const role = roleParam && publicRoles.includes(roleParam) ? roleParam : "player";
  const next = sanitizeInternalNext(requestUrl.searchParams.get("next"));
  const fallbackUrl = new URL(next, requestUrl.origin);
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return NextResponse.redirect(fallbackUrl);
  }

  const callbackUrl = new URL("/auth/callback", requestUrl.origin);
  callbackUrl.searchParams.set("next", next);
  callbackUrl.searchParams.set("role", role);

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: callbackUrl.toString()
    }
  });

  if (error || !data.url) {
    return NextResponse.redirect(fallbackUrl);
  }

  return NextResponse.redirect(data.url);
}
