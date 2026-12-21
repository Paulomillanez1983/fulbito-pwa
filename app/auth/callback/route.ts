import { NextResponse, type NextRequest } from "next/server";
import { sanitizeInternalNext } from "@/lib/safe-next";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AppRole } from "@/lib/types";

const allowedRoles: AppRole[] = ["player", "captain", "venue_owner", "organizer", "professor"];

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const next = sanitizeInternalNext(requestUrl.searchParams.get("next"));
  const role = requestUrl.searchParams.get("role") as AppRole | null;
  const supabase = await createSupabaseServerClient();

  if (!code || !supabase) {
    try {
      await supabase?.rpc("registrar_evento", { p_evento: "login_error", p_props: { motivo: "sin_codigo" } });
    } catch {
      /* la analitica no puede romper el login */
    }
    const errorUrl = new URL(next, requestUrl.origin);
    errorUrl.searchParams.set("auth", "google-error");
    return NextResponse.redirect(errorUrl);
  }

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    try {
      await supabase.rpc("registrar_evento", { p_evento: "login_error", p_props: { motivo: "exchange" } });
    } catch {
      /* la analitica no puede romper el login */
    }
    const errorUrl = new URL(next, requestUrl.origin);
    errorUrl.searchParams.set("auth", "google-error");
    return NextResponse.redirect(errorUrl);
  }

  const { data } = await supabase.auth.getUser();
  if (data.user && role && allowedRoles.includes(role)) {
    await supabase.from("user_roles").upsert({ user_id: data.user.id, role }, { onConflict: "user_id,role" });
  }

  if (data.user) {
    /* Marca el ingreso (la funcion se auto-limita a una escritura por dia). Si falla, no frena la entrada. */
    try {
      await supabase.rpc("registrar_mi_actividad");
    } catch {
      /* la marca de actividad no puede romper el login */
    }
    try {
      await supabase.rpc("registrar_evento", { p_evento: "login_ok" });
    } catch {
      /* la analitica no puede romper el login */
    }
  }

  return NextResponse.redirect(new URL(next, requestUrl.origin));
}
