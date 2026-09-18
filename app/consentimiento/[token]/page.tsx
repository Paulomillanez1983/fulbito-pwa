import { StreamConsentResponseForm } from "@/components/stream-consent-response-form";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import type { StreamConsentRequest } from "@/lib/types";

export const dynamic = "force-dynamic";

type ConsentPageProps = {
  params: Promise<{ token: string }>;
};

async function targetTitleFor(consent: StreamConsentRequest) {
  const supabase = createSupabaseServiceClient();
  if (!supabase) return null;
  if (consent.target_type === "live_event" && consent.live_stream_event_id) {
    const { data } = await supabase
      .from("live_stream_events")
      .select("title")
      .eq("id", consent.live_stream_event_id)
      .maybeSingle();
    return data?.title ?? null;
  }
  if (consent.target_type === "friendly_match" && consent.friendly_match_id) {
    const { data } = await supabase
      .from("friendly_matches")
      .select("title")
      .eq("id", consent.friendly_match_id)
      .maybeSingle();
    return data?.title ?? null;
  }
  return null;
}

export default async function ConsentPage({ params }: ConsentPageProps) {
  const { token } = await params;
  const supabase = createSupabaseServiceClient();

  if (!supabase) {
    return (
      <main className="stream-consent-shell">
        <article className="stream-consent-card">
          <h1>Consentimiento no disponible</h1>
          <p>Supabase no esta configurado para validar autorizaciones.</p>
        </article>
      </main>
    );
  }

  const { data } = await supabase
    .from("stream_consent_requests")
    .select("*")
    .eq("token", token)
    .maybeSingle();

  if (!data) {
    return (
      <main className="stream-consent-shell">
        <article className="stream-consent-card">
          <h1>Link no encontrado</h1>
          <p>Pedile a Fulbito o al organizador que genere un nuevo enlace de autorizacion.</p>
        </article>
      </main>
    );
  }

  const consent = data as StreamConsentRequest;
  const targetTitle = await targetTitleFor(consent);

  return (
    <main>
      <StreamConsentResponseForm
        token={token}
        consent={{
          targetType: consent.target_type,
          participantLabel: consent.participant_label,
          guardianName: consent.guardian_name,
          isMinor: consent.is_minor,
          consentScope: consent.consent_scope,
          status: consent.status,
          expiresAt: consent.expires_at,
          approvedAt: consent.approved_at,
          rejectedAt: consent.rejected_at,
          revokedAt: consent.revoked_at,
          targetTitle
        }}
      />
    </main>
  );
}
