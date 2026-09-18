import { NextResponse, type NextRequest } from "next/server";
import { readJsonObject } from "@/lib/request-json";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import type { StreamConsentRequest, StreamConsentRequestStatus } from "@/lib/types";

type ConsentResponseBody = {
  decision?: "approved" | "rejected" | "revoked";
  responderName?: string;
  responderDocumentLast4?: string;
  responderRelation?: string;
  responderContact?: string;
  responseNote?: string;
};

function cleanText(value: unknown, maxLength: number) {
  return String(value ?? "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function clientIp(request: NextRequest) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || request.headers.get("x-real-ip")
    || null;
}

function safeConsent(consent: StreamConsentRequest, targetTitle: string | null) {
  return {
    id: consent.id,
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
  };
}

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

async function approvedConsentCount(consent: StreamConsentRequest) {
  const supabase = createSupabaseServiceClient();
  if (!supabase) return 0;
  let query = supabase
    .from("stream_consent_requests")
    .select("id", { count: "exact", head: true })
    .eq("target_type", consent.target_type)
    .eq("status", "approved");
  query = consent.target_type === "live_event"
    ? query.eq("live_stream_event_id", consent.live_stream_event_id)
    : query.eq("friendly_match_id", consent.friendly_match_id);
  const { count } = await query;
  return count ?? 0;
}

async function syncTargetAfterResponse(consent: StreamConsentRequest, status: StreamConsentRequestStatus) {
  const supabase = createSupabaseServiceClient();
  if (!supabase) return;
  const count = await approvedConsentCount(consent);
  if (consent.target_type === "live_event" && consent.live_stream_event_id) {
    if (status === "approved") {
      await supabase
        .from("live_event_media_consents")
        .insert({
          live_stream_event_id: consent.live_stream_event_id,
          participant_label: consent.participant_label,
          participant_kind: "player",
          is_minor: consent.is_minor,
          guardian_name: consent.responder_name || consent.guardian_name,
          guardian_relation: consent.responder_relation,
          consent_scope: consent.consent_scope,
          consent_status: "verified",
          evidence_reference: `stream_consent_requests:${consent.id}`,
          declared_by_user_id: consent.created_by_user_id
        });
      await supabase
        .from("live_stream_events")
        .update({
          guardian_consent_confirmed: true,
          guardian_consent_count: Math.max(1, count),
          safety_status: "needs_review",
          safety_review_status: "pending_review",
          chat_policy: "off",
          replay_policy: "blocked"
        })
        .eq("id", consent.live_stream_event_id);
      return;
    }
    if (status === "rejected" || status === "revoked") {
      await supabase
        .from("live_stream_events")
        .update({
          safety_status: "minors_blocked",
          safety_review_status: status,
          replay_policy: "blocked",
          visibility: "private",
          takedown_requested_at: status === "revoked" ? new Date().toISOString() : null,
          takedown_reason: status === "revoked" ? "Consentimiento revocado por link publico." : "Consentimiento rechazado por link publico."
        })
        .eq("id", consent.live_stream_event_id);
    }
  }
  if (consent.target_type === "friendly_match" && consent.friendly_match_id) {
    if (status === "approved") {
      await supabase
        .from("friendly_match_stream_safety")
        .update({
          guardian_consent_confirmed: true,
          guardian_consent_count: Math.max(1, count),
          safety_status: "needs_review",
          review_status: "pending_review",
          chat_policy: "off",
          replay_policy: "blocked"
        })
        .eq("friendly_match_id", consent.friendly_match_id);
      return;
    }
    if (status === "rejected" || status === "revoked") {
      await supabase
        .from("friendly_match_stream_safety")
        .update({
          safety_status: "minors_blocked",
          review_status: status,
          replay_policy: "blocked",
          takedown_requested_at: status === "revoked" ? new Date().toISOString() : null,
          takedown_reason: status === "revoked" ? "Consentimiento revocado por link publico." : "Consentimiento rechazado por link publico."
        })
        .eq("friendly_match_id", consent.friendly_match_id);
    }
  }
}

export async function GET(_request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const supabase = createSupabaseServiceClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data, error } = await supabase
    .from("stream_consent_requests")
    .select("*")
    .eq("token", token)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Link no encontrado." }, { status: 404 });

  const consent = data as StreamConsentRequest;
  if (consent.status === "pending" && new Date(consent.expires_at).getTime() < Date.now()) {
    const { data: expired } = await supabase
      .from("stream_consent_requests")
      .update({ status: "expired" })
      .eq("id", consent.id)
      .select()
      .single();
    const expiredConsent = (expired ?? consent) as StreamConsentRequest;
    return NextResponse.json({ consent: safeConsent(expiredConsent, await targetTitleFor(expiredConsent)) });
  }

  return NextResponse.json({ consent: safeConsent(consent, await targetTitleFor(consent)) });
}

export async function POST(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const supabase = createSupabaseServiceClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  const body = parsed.body as ConsentResponseBody;

  const decision = body.decision;
  if (!decision || !["approved", "rejected", "revoked"].includes(decision)) {
    return NextResponse.json({ error: "Elegí autorizar, rechazar o revocar." }, { status: 400 });
  }

  const responderName = cleanText(body.responderName, 140);
  const responderRelation = cleanText(body.responderRelation, 80);
  const responderContact = cleanText(body.responderContact, 140);
  const responseNote = cleanText(body.responseNote, 400) || null;
  const last4 = cleanText(body.responderDocumentLast4, 4).replace(/\D/g, "").slice(-4) || null;

  if ((decision === "approved" || decision === "rejected") && responderName.length < 3) {
    return NextResponse.json({ error: "Carga nombre y apellido del responsable." }, { status: 400 });
  }
  if (decision === "approved" && responderRelation.length < 2) {
    return NextResponse.json({ error: "Indica relacion con el participante." }, { status: 400 });
  }

  const { data: current, error: currentError } = await supabase
    .from("stream_consent_requests")
    .select("*")
    .eq("token", token)
    .maybeSingle();

  if (currentError) return NextResponse.json({ error: currentError.message }, { status: 500 });
  if (!current) return NextResponse.json({ error: "Link no encontrado." }, { status: 404 });

  const consent = current as StreamConsentRequest;
  if (consent.status === "expired" || new Date(consent.expires_at).getTime() < Date.now()) {
    await supabase.from("stream_consent_requests").update({ status: "expired" }).eq("id", consent.id);
    return NextResponse.json({ error: "Este link vencio. Pedi uno nuevo." }, { status: 410 });
  }
  if (decision !== "revoked" && consent.status !== "pending") {
    return NextResponse.json({ error: "Este consentimiento ya fue respondido." }, { status: 409 });
  }

  const now = new Date().toISOString();
  const patch = {
    status: decision,
    responder_name: responderName || consent.responder_name,
    responder_document_last4: last4 ?? consent.responder_document_last4,
    responder_relation: responderRelation || consent.responder_relation,
    responder_contact: responderContact || consent.responder_contact,
    response_note: responseNote,
    response_ip: clientIp(request),
    response_user_agent: request.headers.get("user-agent"),
    approved_at: decision === "approved" ? now : consent.approved_at,
    rejected_at: decision === "rejected" ? now : consent.rejected_at,
    revoked_at: decision === "revoked" ? now : consent.revoked_at
  };

  const { data: updated, error } = await supabase
    .from("stream_consent_requests")
    .update(patch)
    .eq("id", consent.id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const next = updated as StreamConsentRequest;
  await syncTargetAfterResponse(next, next.status);
  return NextResponse.json({
    consent: safeConsent(next, await targetTitleFor(next)),
    message: decision === "approved"
      ? "Autorizacion registrada. Fulbito la revisa antes de publicar."
      : decision === "revoked"
        ? "Revocacion registrada. Fulbito bloquea la transmision/replay asociado."
        : "Respuesta registrada. Fulbito no publicara ese material sin autorizacion."
  });
}
