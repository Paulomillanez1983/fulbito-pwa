import { LoginPanel } from "@/components/login-panel";
import { OwnerVenuesDashboard } from "@/components/venues-owner/owner-venues-dashboard";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AccountEntitlement, ArenaVenue, BillingPlanSetting, BillingPromotion, PaymentRequest } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function MyVenuesPage() {
  const env = getSupabaseEnv();
  const supabase = await createSupabaseServerClient();

  if (!env.configured || !supabase) {
    return (
      <main className="owner-venues-shell owner-venues-shell--fallback">
        <section className="owner-venues-empty">
          <span>Mis canchas</span>
          <h1>Supabase no esta configurado</h1>
          <p>Configura las variables de entorno para que los duenos de cancha puedan gestionar su sede.</p>
          <a href="/">Volver a Fulbito</a>
        </section>
      </main>
    );
  }

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;

  if (!user) {
    return (
      <main className="owner-venues-shell owner-venues-shell--fallback">
        <section className="owner-venues-empty">
          <span>Mis canchas</span>
          <h1>Gestiona tu sede sin entrar al panel interno</h1>
          <p>Conecta tu cuenta y Fulbito muestra solo las canchas asociadas a tu usuario.</p>
        </section>
        <LoginPanel configured={env.configured} nextTarget="/mis-canchas" />
      </main>
    );
  }

  const [venuesResult, requestsResult, entitlementsResult, planSettingsResult, promotionsResult] = await Promise.all([
    supabase
      .from("venues")
      .select("*")
      .eq("owner_id", user.id)
      .order("updated_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(60),
    supabase
      .from("payment_requests")
      .select("*")
      .eq("requester_id", user.id)
      .eq("plan_code", "featured_venue")
      .order("created_at", { ascending: false })
      .limit(40),
    supabase
      .from("account_entitlements")
      .select("*")
      .eq("owner_id", user.id)
      .eq("plan_code", "featured_venue")
      .order("created_at", { ascending: false })
      .limit(60),
    /* Sin filtro is_active: mergePaymentPlans necesita ver la fila desactivada para OCULTAR el plan.
       Filtrandola, una fila apagada se ve igual que una que no existe y cae al precio del codigo. */
    supabase
      .from("billing_plan_settings")
      .select("*")
      .order("sort_order", { ascending: true }),
    supabase
      .from("billing_promotions")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(80)
  ]);

  return (
    <OwnerVenuesDashboard
      billingPlans={(planSettingsResult.data ?? []) as BillingPlanSetting[]}
      billingPromotions={(promotionsResult.data ?? []) as BillingPromotion[]}
      entitlements={(entitlementsResult.data ?? []) as AccountEntitlement[]}
      requests={(requestsResult.data ?? []) as PaymentRequest[]}
      user={{
        avatarUrl: typeof user.user_metadata?.avatar_url === "string" ? user.user_metadata.avatar_url : null,
        email: user.email ?? null,
        id: user.id,
        name: typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : typeof user.user_metadata?.name === "string" ? user.user_metadata.name : null
      }}
      venues={(venuesResult.data ?? []) as ArenaVenue[]}
    />
  );
}
