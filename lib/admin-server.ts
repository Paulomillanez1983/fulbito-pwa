import { NextResponse } from "next/server";
import { isAllowedAdminEmail } from "@/lib/admin-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function requirePrimaryAdmin() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      supabase: null,
      user: null,
      userId: "",
      error: NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 })
    };
  }

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) {
    return {
      supabase,
      user: null,
      userId: "",
      error: NextResponse.json({ error: "Entra con Google." }, { status: 401 })
    };
  }

  if (!isAllowedAdminEmail(auth.user.email)) {
    return {
      supabase,
      user: auth.user,
      userId: auth.user.id,
      error: NextResponse.json({ error: "Esta cuenta no esta autorizada como administrador principal." }, { status: 403 })
    };
  }

  const { data: role, error: roleError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", auth.user.id)
    .eq("role", "admin")
    .maybeSingle();

  if (roleError) {
    return {
      supabase,
      user: auth.user,
      userId: auth.user.id,
      error: NextResponse.json({ error: roleError.message }, { status: 400 })
    };
  }

  if (!role) {
    return {
      supabase,
      user: auth.user,
      userId: auth.user.id,
      error: NextResponse.json({ error: "Esta cuenta no tiene rol admin." }, { status: 403 })
    };
  }

  return {
    supabase,
    user: auth.user,
    userId: auth.user.id,
    error: null
  };
}
