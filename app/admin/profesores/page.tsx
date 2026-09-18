import { AdminProfessorsPanel } from "@/components/admin-professors-panel";
import type { AdminProfessor } from "@/components/admin-professors-panel";
import { LoginPanel } from "@/components/login-panel";
import { hasAllowedAdminAccess } from "@/lib/admin-access";
import type { AdminProfile } from "@/lib/admin-venues";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AccountEntitlement, AppRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AdminProfessorsPage() {
  const env = getSupabaseEnv();
  const supabase = await createSupabaseServerClient();

  if (!env.configured || !supabase) {
    return (
      <main className="admin-shell">
        <section className="admin-hero">
          <span>Profesores</span>
          <h1>Supabase no esta configurado</h1>
          <p>Configura las variables de entorno para administrar profesores.</p>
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
          <span>Profesores</span>
          <h1>Entrar como admin</h1>
          <p>Conecta tu cuenta de Google y despues vuelve a abrir /admin/profesores.</p>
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
          <span>Profesores</span>
          <h1>Esta cuenta no tiene rol admin</h1>
          <p>Este panel esta restringido al administrador principal de Fulbito.</p>
        </section>
      </main>
    );
  }

  const [professorsResult, entitlementsResult] = await Promise.all([
    supabase.from("professors").select("*").order("created_at", { ascending: false }).limit(500),
    supabase.from("account_entitlements").select("*").eq("plan_code", "professor_pro").limit(500)
  ]);

  const professors = (professorsResult.data ?? []) as AdminProfessor[];
  const entitlements = (entitlementsResult.data ?? []) as AccountEntitlement[];
  const ownerIds = Array.from(new Set(professors.map((professor) => professor.owner_id).filter(Boolean) as string[]));
  const profilesResult = ownerIds.length
    ? await supabase.from("profiles").select("id,display_name,avatar_url").in("id", ownerIds)
    : { data: [] };

  return (
    <AdminProfessorsPanel
      entitlements={entitlements}
      professors={professors}
      profiles={(profilesResult.data ?? []) as AdminProfile[]}
    />
  );
}
