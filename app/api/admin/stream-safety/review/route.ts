import { NextResponse, type NextRequest } from "next/server";
import { hasAllowedAdminAccess } from "@/lib/admin-access";
import { readJsonObject } from "@/lib/request-json";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import type { AppRole } from "@/lib/types";

type ReviewBody = {
  targetType?: "live_event" | "friendly_match";
  liveStreamEventId?: string;
  friendlyMatchId?: string;
  decision?: "approved" | "rejected" | "revoked";
  note?: string;
};

function cleanText(value: unknown, maxLength: number) {
  return String(value ?? "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra como admin." }, { status: 401 });

  const { data: rolesData } = await supabase.from("user_roles").select("role").eq("user_id", auth.user.id);
  const roles = ((rolesData ?? []).map((item) => item.role) as AppRole[]) || [];
  if (!hasAllowedAdminAccess(roles, auth.user.email)) {
    return NextResponse.json({ error: "Este panel esta restringido al administrador principal." }, { status: 403 });
  }

  const service = createSupabaseServiceClient();
  if (!service) return NextResponse.json({ error: "Falta SUPABASE_SERVICE_ROLE_KEY para revisar seguridad." }, { status: 500 });

  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  const body = parsed.body as ReviewBody;

  const targetType = body.targetType === "friendly_match" ? "friendly_match" : "live_event";
  const liveStreamEventId = cleanText(body.liveStreamEventId, 80);
  const friendlyMatchId = cleanText(body.friendlyMatchId, 80);
  const decision = body.decision;
  const note = cleanText(body.note, 500) || null;
  const now = new Date().toISOString();

  if (!decision || !["approved", "rejected", "revoked"].includes(decision)) {
    return NextResponse.json({ error: "Falta decision valida." }, { status: 400 });
  }
  if (targetType === "live_event" && !liveStreamEventId) return NextResponse.json({ error: "Falta la transmision." }, { status: 400 });
  if (targetType === "friendly_match" && !friendlyMatchId) return NextResponse.json({ error: "Falta el amistoso." }, { status: 400 });

  if (targetType === "live_event") {
    const patch = decision === "approved"
      ? {
          safety_status: "minors_authorized",
          safety_review_status: "approved",
          guardian_consent_confirmed: true,
          organization_authorized: true,
          privacy_notice_accepted: true,
          chat_policy: "off",
          replay_policy: "available",
          visibility: "unlisted",
          safety_reviewed_by: auth.user.id,
          safety_reviewed_at: now,
          safety_notes: note
        }
      : {
          safety_status: "minors_blocked",
          safety_review_status: decision,
          chat_policy: "off",
          replay_policy: "blocked",
          visibility: "private",
          lifecycle_status: decision === "revoked" ? "cancelled" : undefined,
          safety_reviewed_by: auth.user.id,
          safety_reviewed_at: now,
          safety_notes: note,
          takedown_requested_at: decision === "revoked" ? now : null,
          takedown_reason: decision === "revoked" ? note || "Revocado por administrador." : note
        };

    const { data, error } = await service
      .from("live_stream_events")
      .update(patch)
      .eq("id", liveStreamEventId)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await service.from("stream_consent_requests").update({
      reviewed_by: auth.user.id,
      reviewed_at: now
    }).eq("target_type", "live_event").eq("live_stream_event_id", liveStreamEventId);
    await service.from("live_stream_audit_logs").insert({
      actor_user_id: auth.user.id,
      live_stream_event_id: liveStreamEventId,
      action: `admin_minor_safety_${decision}`,
      metadata: { note }
    });
    return NextResponse.json({ targetType, item: data });
  }

  const patch = decision === "approved"
    ? {
        safety_status: "minors_authorized",
        review_status: "approved",
        guardian_consent_confirmed: true,
        organization_authorized: true,
        privacy_notice_accepted: true,
        chat_policy: "off",
        replay_policy: "available",
        reviewed_by: auth.user.id,
        reviewed_at: now,
        review_note: note
      }
    : {
        safety_status: "minors_blocked",
        review_status: decision,
        chat_policy: "off",
        replay_policy: "blocked",
        reviewed_by: auth.user.id,
        reviewed_at: now,
        review_note: note,
        takedown_requested_at: decision === "revoked" ? now : null,
        takedown_reason: decision === "revoked" ? note || "Revocado por administrador." : note
      };

  const { data, error } = await service
    .from("friendly_match_stream_safety")
    .update(patch)
    .eq("friendly_match_id", friendlyMatchId)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await service.from("stream_consent_requests").update({
    reviewed_by: auth.user.id,
    reviewed_at: now
  }).eq("target_type", "friendly_match").eq("friendly_match_id", friendlyMatchId);
  return NextResponse.json({ targetType, item: data });
}
