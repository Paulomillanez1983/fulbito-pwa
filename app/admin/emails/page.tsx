import { AdminEmailsPanel } from "@/components/admin-emails-panel";
import type { EmailCampaign, EmailTemplate } from "@/lib/email-campaigns";
import { buildEmailRecipients } from "@/lib/email-campaigns";
import { LoginPanel } from "@/components/login-panel";
import { hasAllowedAdminAccess } from "@/lib/admin-access";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AppRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AdminEmailsPage() {
  const env = getSupabaseEnv();
  const supabase = await createSupabaseServerClient();

  if (!env.configured || !supabase) {
    return (
      <main className="admin-shell">
        <section className="admin-hero">
          <span>Emails</span>
          <h1>Supabase no esta configurado</h1>
          <p>Configura las variables de entorno para generar campañas.</p>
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
          <span>Emails</span>
          <h1>Entrar como admin</h1>
          <p>Conecta tu cuenta de Google y despues vuelve a abrir /admin/emails.</p>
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
          <span>Emails</span>
          <h1>Esta cuenta no tiene rol admin</h1>
          <p>Este panel esta restringido al administrador principal de Fulbito.</p>
        </section>
      </main>
    );
  }

  const [emailsResult, profilesResult, allRolesResult, entitlementsResult, templatesResult, campaignsResult] = await Promise.all([
    // La RLS de profile_emails solo permite leer con rol admin.
    supabase.from("profile_emails").select("user_id,email").limit(2000),
    supabase.from("profiles").select("id,display_name").limit(2000),
    supabase.from("user_roles").select("user_id,role").limit(4000),
    supabase.from("account_entitlements").select("owner_id,plan_code,expires_at").limit(2000),
    supabase.from("email_templates").select("*").eq("is_active", true).order("name"),
    supabase.from("email_campaigns").select("*").order("created_at", { ascending: false }).limit(40)
  ]);

  const recipients = buildEmailRecipients({
    emails: (emailsResult.data ?? []) as Array<{ user_id: string; email: string }>,
    entitlements: (entitlementsResult.data ?? []) as Array<{ owner_id: string; plan_code: string; expires_at: string | null }>,
    profiles: (profilesResult.data ?? []) as Array<{ id: string; display_name: string }>,
    roles: (allRolesResult.data ?? []) as Array<{ user_id: string; role: string }>
  });

  return (
    <AdminEmailsPanel
      adminEmail={user.email ?? ""}
      adminId={user.id}
      campaigns={(campaignsResult.data ?? []) as EmailCampaign[]}
      recipients={recipients}
      templates={(templatesResult.data ?? []) as EmailTemplate[]}
    />
  );
}
