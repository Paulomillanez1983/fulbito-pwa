import { randomBytes, randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { readJsonObject } from "@/lib/request-json";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { StreamConsentRequest } from "@/lib/types";

type ConsentCreateBody = {
  targetType?: "live_event" | "friendly_match";
  liveStreamEventId?: string;
  friendlyMatchId?: string;
  participantLabel?: string;
  guardianName?: string;
  guardianContact?: string;
  consentScope?: string[];
};

const defaultScope = ["live", "replay", "clips", "photo"];

function cleanText(value: unknown, maxLength: number) {
  return String(value ?? "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function cleanScope(value: unknown) {
  if (!Array.isArray(value)) return defaultScope;
  const allowed = new Set(defaultScope);
  const scope = value.map((item) => cleanText(item, 24)).filter((item) => allowed.has(item));
  return scope.length ? Array.from(new Set(scope)) : defaultScope;
}

function consentUrl(request: NextRequest, token: string) {
  return new URL(`/consentimiento/${encodeURIComponent(token)}`, request.nextUrl.origin).toString();
}

function whatsappUrl(url: string, participantLabel: string, guardianContact: string) {
  const text = encodeURIComponent(
    `Fulbito necesita autorizacion de imagen/voz para ${participantLabel}. Abrir y responder: ${url}`
  );
  const digits = guardianContact.replace(/[^\d]/g, "");
  return digits.length >= 8 ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`;
}

function tokenValue() {
  return `${randomUUID()}-${randomBytes(8).toString("hex")}`;
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) {
    return NextResponse.json({ error: "Entra con Google para crear un consentimiento." }, { status: 401 });
  }

  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  const body = parsed.body as ConsentCreateBody;

  const targetType = body.targetType === "friendly_match" ? "friendly_match" : "live_event";
  const liveStreamEventId = targetType === "live_event" ? cleanText(body.liveStreamEventId, 80) : "";
  const friendlyMatchId = targetType === "friendly_match" ? cleanText(body.friendlyMatchId, 80) : "";
  const participantLabel = cleanText(body.participantLabel, 140);
  const guardianName = cleanText(body.guardianName, 140) || null;
  const guardianContact = cleanText(body.guardianContact, 140) || "";
  const consentScope = cleanScope(body.consentScope);

  if (targetType === "live_event" && !liveStreamEventId) return NextResponse.json({ error: "Falta la transmision." }, { status: 400 });
  if (targetType === "friendly_match" && !friendlyMatchId) return NextResponse.json({ error: "Falta el amistoso." }, { status: 400 });
  if (participantLabel.length < 2) return NextResponse.json({ error: "Carga a quien corresponde la autorizacion." }, { status: 400 });

  const { data: created, error } = await supabase
    .from("stream_consent_requests")
    .insert({
      token: tokenValue(),
      target_type: targetType,
      live_stream_event_id: targetType === "live_event" ? liveStreamEventId : null,
      friendly_match_id: targetType === "friendly_match" ? friendlyMatchId : null,
      created_by_user_id: auth.user.id,
      participant_label: participantLabel,
      guardian_name: guardianName,
      guardian_contact: guardianContact || null,
      is_minor: true,
      consent_scope: consentScope,
      status: "pending"
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 403 });

  if (targetType === "live_event") {
    await supabase
      .from("live_stream_events")
      .update({
        contains_minors: true,
        safety_status: "needs_review",
        safety_review_status: "pending_review",
        guardian_consent_required: true,
        guardian_consent_confirmed: false,
        chat_policy: "off",
        replay_policy: "blocked"
      })
      .eq("id", liveStreamEventId);
  } else {
    await supabase
      .from("friendly_match_stream_safety")
      .upsert({
        friendly_match_id: friendlyMatchId,
        declared_by_user_id: auth.user.id,
        contains_minors: true,
        safety_status: "needs_review",
        review_status: "pending_review",
        guardian_consent_confirmed: false,
        organization_authorized: true,
        privacy_notice_accepted: true,
        chat_policy: "off",
        replay_policy: "blocked",
        declared_at: new Date().toISOString()
      }, { onConflict: "friendly_match_id" });
  }

  const consent = created as StreamConsentRequest;
  const url = consentUrl(request, consent.token);
  return NextResponse.json({
    consent,
    consentUrl: url,
    whatsappUrl: whatsappUrl(url, participantLabel, guardianContact)
  });
}
