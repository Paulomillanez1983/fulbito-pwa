import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { LiveReplayClip } from "@/lib/types";

type ReplayClipBody = {
  liveStreamEventId?: string;
  label?: string;
  description?: string;
  startsAtSeconds?: number;
};

function cleanLabel(value: unknown) {
  return String(value ?? "").trim().slice(0, 80);
}

function cleanDescription(value: unknown) {
  const text = String(value ?? "").trim().slice(0, 140);
  return text || null;
}

function cleanSeconds(value: unknown) {
  const seconds = Number(value ?? 0);
  if (!Number.isFinite(seconds) || seconds < 0) return 0;
  return Math.min(Math.floor(seconds), 86400);
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para agregar momentos." }, { status: 401 });

  let body: ReplayClipBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud invalida." }, { status: 400 });
  }

  const liveStreamEventId = String(body.liveStreamEventId ?? "").trim();
  const label = cleanLabel(body.label);
  const description = cleanDescription(body.description);
  const startsAtSeconds = cleanSeconds(body.startsAtSeconds);

  if (!liveStreamEventId) return NextResponse.json({ error: "Falta el replay." }, { status: 400 });
  if (label.length < 2) return NextResponse.json({ error: "El momento necesita un nombre claro." }, { status: 400 });

  const { data: liveEvent } = await supabase
    .from("live_stream_events")
    .select("id,contains_minors,safety_status,safety_review_status,replay_policy")
    .eq("id", liveStreamEventId)
    .maybeSingle();

  if (!liveEvent) return NextResponse.json({ error: "No se encontro la transmision." }, { status: 404 });
  if (liveEvent.contains_minors && (liveEvent.safety_status !== "minors_authorized" || liveEvent.safety_review_status !== "approved")) {
    return NextResponse.json({ error: "Este replay requiere consentimiento y aprobacion admin antes de cargar momentos." }, { status: 403 });
  }
  if (liveEvent.contains_minors && liveEvent.replay_policy === "blocked") {
    return NextResponse.json({ error: "Los momentos estan bloqueados para este evento." }, { status: 403 });
  }

  const { count } = await supabase
    .from("live_replay_clips")
    .select("id", { count: "exact", head: true })
    .eq("live_stream_event_id", liveStreamEventId);

  const { data: clip, error } = await supabase
    .from("live_replay_clips")
    .insert({
      live_stream_event_id: liveStreamEventId,
      label,
      description,
      starts_at_seconds: startsAtSeconds,
      sort_order: count ?? 0,
      created_by_user_id: auth.user.id
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 403 });
  return NextResponse.json({ clip: clip as LiveReplayClip });
}
