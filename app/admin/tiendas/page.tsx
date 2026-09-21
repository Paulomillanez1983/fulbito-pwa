import { AdminStoresPanel } from "@/components/admin-stores-panel";
import type { AdminStore, AdminStoreProduct, AdminStoreReport } from "@/components/admin-stores-panel";
import { LoginPanel } from "@/components/login-panel";
import { hasAllowedAdminAccess } from "@/lib/admin-access";
import type { AdminProfile } from "@/lib/admin-venues";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AppRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AdminStoresPage() {
  const env = getSupabaseEnv();
  const supabase = await createSupabaseServerClient();

  if (!env.configured || !supabase) {
    return (
      <main className="admin-shell">
        <section className="admin-hero">
          <span>Comercios</span>
          <h1>Supabase no esta configurado</h1>
          <p>Configura las variables de entorno para administrar comercios.</p>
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
          <span>Comercios</span>
          <h1>Entrar como admin</h1>
          <p>Conecta tu cuenta de Google y despues vuelve a abrir /admin/tiendas.</p>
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
          <span>Comercios</span>
          <h1>Esta cuenta no tiene rol admin</h1>
          <p>Este panel esta restringido al administrador principal de Fulbito.</p>
        </section>
      </main>
    );
  }

  const [storesResult, reportsResult, productsResult] = await Promise.all([
    supabase.from("stores").select("*").order("created_at", { ascending: false }).limit(500),
    supabase.from("store_reports").select("*").eq("status", "open").order("created_at", { ascending: false }).limit(300),
    supabase.from("store_products").select("*").neq("status", "removed").order("created_at", { ascending: false }).limit(800)
  ]);

  const stores = (storesResult.data ?? []) as AdminStore[];
  const reports = (reportsResult.data ?? []) as AdminStoreReport[];
  const products = (productsResult.data ?? []) as AdminStoreProduct[];
  const ownerIds = Array.from(new Set(stores.map((store) => store.owner_id).filter(Boolean) as string[]));
  const profilesResult = ownerIds.length
    ? await supabase.from("profiles").select("id,display_name,avatar_url").in("id", ownerIds)
    : { data: [] };

  return (
      <AdminStoresPanel
        products={products}
        profiles={(profilesResult.data ?? []) as AdminProfile[]}
        reports={reports}
        stores={stores}
        userId={user.id}
      />
  );
}
