import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { FieldMode, TournamentFormat } from "@/lib/types";

const formats: TournamentFormat[] = ["world_cup", "knockout", "league"];
const fieldModes: FieldMode[] = ["5v5", "7v7", "11v11"];

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function normalizeFormat(value: unknown): TournamentFormat {
  return formats.includes(value as TournamentFormat) ? value as TournamentFormat : "world_cup";
}

function normalizeFieldMode(value: unknown): FieldMode {
  return fieldModes.includes(value as FieldMode) ? value as FieldMode : "7v7";
}

function normalizeMaxTeams(value: unknown, format: TournamentFormat) {
  const fallback = format === "league" ? 8 : 16;
  const rounded = Math.round(Number(value || fallback));
  const maxTeams = Number.isFinite(rounded) ? rounded : fallback;
  if (format === "league") return maxTeams >= 4 && maxTeams <= 32 ? maxTeams : null;
  const allowed = format === "world_cup" ? [8, 16, 32] : [4, 8, 16, 32];
  return allowed.includes(maxTeams) ? maxTeams : null;
}

function normalizeWeekdays(value: unknown) {
  if (!Array.isArray(value)) return [6];
  return value
    .map((item) => Number(item))
    .filter((item) => Number.isInteger(item) && item >= 0 && item <= 6);
}

function normalizePublicImageUrl(value: unknown) {
  const rawValue = String(value || "").trim();
  if (!rawValue) return null;
  try {
    const url = new URL(rawValue);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

async function hasActiveVenuePro(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  userId: string,
  venueId: string
) {
  const { data: venue, error: venueError } = await supabase
    .from("venues")
    .select("id,name,owner_id,hero_url,card_url,cover_url,logo_url")
    .eq("id", venueId)
    .maybeSingle();
  if (venueError) throw venueError;
  if (!venue || venue.owner_id !== userId) return { allowed: false, venue: null };

  const { data: entitlement, error: entitlementError } = await supabase
    .from("account_entitlements")
    .select("id,expires_at")
    .eq("owner_id", userId)
    .eq("plan_code", "featured_venue")
    .eq("target_type", "venue")
    .eq("target_id", venueId)
    .maybeSingle();
  if (entitlementError) throw entitlementError;
  const active = Boolean(entitlement && (!entitlement.expires_at || new Date(entitlement.expires_at).getTime() > Date.now()));
  return { allowed: active, venue };
}

async function hasActiveProfessorPro(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  userId: string,
  professorId: string
) {
  const { data: professor, error: professorError } = await supabase
    .from("professors")
    .select("id,name,owner_id")
    .eq("id", professorId)
    .maybeSingle();
  if (professorError) throw professorError;
  if (!professor || professor.owner_id !== userId) return { allowed: false, professor: null };

  const { data: entitlement, error: entitlementError } = await supabase
    .from("account_entitlements")
    .select("id,expires_at")
    .eq("owner_id", userId)
    .eq("plan_code", "professor_pro")
    .eq("target_type", "professor")
    .eq("target_id", professorId)
    .maybeSingle();
  if (entitlementError) throw entitlementError;
  const active = Boolean(entitlement && (!entitlement.expires_at || new Date(entitlement.expires_at).getTime() > Date.now()));
  return { allowed: active, professor };
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para crear un torneo." }, { status: 401 });

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Datos de torneo invalidos." }, { status: 400 });

  const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 42);
  if (!name) return NextResponse.json({ error: "El torneo necesita nombre." }, { status: 400 });

  const commercialMode = body.commercialMode === "venue_pro_included"
    ? "venue_pro_included"
    : body.commercialMode === "professor_pro_included"
      ? "professor_pro_included"
      : "paid_tournament_pro";
  const venueId = String(body.venueId || "").trim() || null;
  const professorId = String(body.professorId || "").trim() || null;
  if (commercialMode === "venue_pro_included" && !venueId) {
    return NextResponse.json({ error: "Elegi la cancha PRO que incluye este torneo." }, { status: 400 });
  }
  if (commercialMode === "professor_pro_included" && !professorId) {
    return NextResponse.json({ error: "Elegi el profesor PRO que incluye este torneo." }, { status: 400 });
  }

  let venueName = "";
  let venueFallbackHeroUrl: string | null = null;
  if (commercialMode === "venue_pro_included" && venueId) {
    const venueAccess = await hasActiveVenuePro(supabase, auth.user.id, venueId);
    if (!venueAccess.allowed) {
      return NextResponse.json({ error: "Esta cancha no tiene Cancha PRO activa para crear torneos incluidos." }, { status: 403 });
    }
    venueName = venueAccess.venue?.name ?? "";
    venueFallbackHeroUrl = venueAccess.venue?.hero_url || venueAccess.venue?.card_url || venueAccess.venue?.cover_url || venueAccess.venue?.logo_url || null;
  }

  let professorName = "";
  if (commercialMode === "professor_pro_included" && professorId) {
    const professorAccess = await hasActiveProfessorPro(supabase, auth.user.id, professorId);
    if (!professorAccess.allowed) {
      return NextResponse.json({ error: "Este profesor no tiene Professor PRO activo para crear torneos incluidos." }, { status: 403 });
    }
    professorName = professorAccess.professor?.name ?? "";
  }

  await supabase.from("profiles").upsert({
    id: auth.user.id,
    display_name: auth.user.user_metadata?.full_name ?? auth.user.user_metadata?.name ?? auth.user.email?.split("@")[0] ?? "Organizador Fulbito",
    avatar_url: auth.user.user_metadata?.avatar_url ?? null
  });

  const format = normalizeFormat(body.format);
  const fieldMode = normalizeFieldMode(body.fieldMode);
  const maxTeams = normalizeMaxTeams(body.maxTeams, format);
  if (!maxTeams) {
    return NextResponse.json({ error: "Elegi una cantidad de equipos compatible con el formato." }, { status: 400 });
  }
  const teamCountDetail = String(body.teamCountDetail || "").trim();
  const heroUrl = normalizePublicImageUrl(body.heroUrl);
  const rules = String(body.rules || "").trim()
    || `Torneo creado en Fulbito Arena. Formato: ${format}. Cupo: ${maxTeams} equipos. ${teamCountDetail} Los equipos pueden sumarse gratis o activar identidad premium.`;

  const payload = {
    organizer_id: auth.user.id,
    venue_id: commercialMode === "venue_pro_included" ? venueId : null,
    name,
    slug: `${slugify(name)}-${Date.now().toString(36)}`,
    format,
    status: "registration",
    field_mode: fieldMode,
    max_teams: maxTeams,
    starts_on: String(body.startsOn || "") || null,
    ends_on: String(body.endsOn || "") || null,
    playable_weekdays: normalizeWeekdays(body.playableWeekdays),
    playable_start_time: String(body.playableStartTime || "") || null,
    playable_end_time: String(body.playableEndTime || "") || null,
    schedule_notes: String(body.scheduleNotes || "").trim() || null,
    registration_fee: 0,
    rules,
    hero_url: heroUrl || venueFallbackHeroUrl,
    commercial_origin: commercialMode,
    commercial_status: commercialMode === "paid_tournament_pro" ? "pending_payment" : "active",
    commercial_source_venue_id: commercialMode === "venue_pro_included" ? venueId : null,
    // Se agrega solo cuando corresponde. Si la columna viajara siempre, un alta
    // normal romperia mientras la migracion de profesores no este aplicada.
    ...(commercialMode === "professor_pro_included" ? { commercial_source_professor_id: professorId } : {}),
    commercial_note: commercialMode === "venue_pro_included"
      ? `Torneo incluido por Cancha PRO${venueName ? `: ${venueName}` : ""}.`
      : commercialMode === "professor_pro_included"
        ? `Torneo incluido por Professor PRO${professorName ? `: ${professorName}` : ""}.`
        : "Pendiente de comprobante Torneo PRO."
  };

  const { data: tournament, error } = await supabase
    .from("tournaments")
    .insert(payload)
    .select("id,name,slug,hero_url,commercial_origin,commercial_status,venue_id,commercial_source_venue_id")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({
    tournament,
    requiresPayment: commercialMode === "paid_tournament_pro",
    includedByVenuePro: commercialMode === "venue_pro_included",
    includedByProfessorPro: commercialMode === "professor_pro_included"
  });
}
