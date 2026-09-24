import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import { defaultSocialImageUrl, siteUrl } from "@/lib/site";
import type { FieldMode } from "@/lib/types";

const friendlyOgVersion = "club-v3";

type FriendlyPreviewMatch = {
  id: string;
  home_team_id: string;
  away_team_id: string | null;
  venue_id: string | null;
  field_mode: FieldMode;
  invite_code: string;
  title: string;
  note: string | null;
  scheduled_at: string | null;
  status: string;
  home_score: number | null;
  away_score: number | null;
};

type FriendlyPreviewTeam = {
  id: string;
  name: string;
  short_name: string;
  badge_url: string | null;
  badge_icon_url: string | null;
  badge_card_url: string | null;
  neighborhood: string | null;
  home_venue_id: string | null;
};

type FriendlyPreviewVenue = {
  id: string;
  name: string;
  neighborhood: string | null;
  cover_url: string | null;
  logo_url: string | null;
  marker_url: string | null;
  card_url: string | null;
  hero_url: string | null;
};

export type FriendlyPreview = {
  code: string;
  valid: boolean;
  /** El id del amistoso: lo necesita el bloque "Ver el partido" para buscar su vivo. */
  matchId: string;
  scheduledAt: string | null;
  title: string;
  description: string;
  imageUrl: string;
  homeImageUrl: string;
  awayImageUrl: string;
  backgroundImageUrl: string;
  ogImageUrl: string;
  imageType: string;
  brandLabel: string;
  targetName: string;
  homeTeamName: string;
  awayTeamName: string;
  fieldMode: FieldMode | "Fulbito";
  fieldLabel: string;
  status: string;
  scoreLabel: string;
  ctaLabel: string;
  internalUrl: string;
  publicUrl: string;
};

function normalizeCode(code: string) {
  return code.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 180);
}

function firstText(...values: Array<string | null | undefined>) {
  return values.find((value) => value && value.trim())?.trim() ?? "";
}

function imageType(url: string) {
  const cleanUrl = url.split("?")[0]?.toLowerCase() ?? "";
  if (cleanUrl.endsWith(".webp")) return "image/webp";
  if (cleanUrl.endsWith(".png")) return "image/png";
  return "image/jpeg";
}

function fallbackPreview(code: string): FriendlyPreview {
  const safeCode = normalizeCode(code);
  return {
    code: safeCode,
    valid: false,
    matchId: "",
    scheduledAt: null,
    title: "Amistoso Fulbito",
    description: "Desafios entre clubes, fixture social y marketing barrial con Fulbito Arena.",
    imageUrl: defaultSocialImageUrl,
    homeImageUrl: defaultSocialImageUrl,
    awayImageUrl: "",
    backgroundImageUrl: defaultSocialImageUrl,
    ogImageUrl: safeCode ? `${siteUrl}/f/${encodeURIComponent(safeCode)}/og.webp?v=${friendlyOgVersion}` : defaultSocialImageUrl,
    imageType: safeCode ? "image/webp" : imageType(defaultSocialImageUrl),
    brandLabel: "Fulbito Arena",
    targetName: "Amistoso Fulbito",
    homeTeamName: "Fulbito",
    awayTeamName: "",
    fieldMode: "Fulbito",
    fieldLabel: "AMISTOSO",
    status: "fallback",
    scoreLabel: "",
    ctaLabel: "Abrir Fulbito",
    internalUrl: safeCode ? `/app?friendly=${encodeURIComponent(safeCode)}#friendly` : "/app?start=friendly#friendly",
    publicUrl: safeCode ? `${siteUrl}/f/${encodeURIComponent(safeCode)}` : siteUrl
  };
}

async function readVenue(supabase: SupabaseClient, venueId: string | null) {
  if (!venueId) return null;
  const { data } = await supabase
    .from("venues")
    .select("id,name,neighborhood,cover_url,logo_url,marker_url,card_url,hero_url")
    .eq("id", venueId)
    .maybeSingle();
  return (data ?? null) as FriendlyPreviewVenue | null;
}

function venueImage(venue: FriendlyPreviewVenue | null) {
  return firstText(venue?.hero_url, venue?.card_url, venue?.cover_url, venue?.logo_url, venue?.marker_url);
}

async function readFriendlyMatch(supabase: SupabaseClient, code: string) {
  const serviceSupabase = createSupabaseServiceClient();
  const client = serviceSupabase ?? supabase;
  const { data, error } = await client
    .from("friendly_matches")
    .select("id,home_team_id,away_team_id,venue_id,field_mode,invite_code,title,note,scheduled_at,status,home_score,away_score")
    .eq("invite_code", code)
    .maybeSingle();
  if (error || !data) return null;
  return data as FriendlyPreviewMatch;
}

async function readTeam(supabase: SupabaseClient, teamId: string | null) {
  if (!teamId) return null;
  const serviceSupabase = createSupabaseServiceClient();
  const client = serviceSupabase ?? supabase;
  const { data } = await client
    .from("teams")
    .select("id,name,short_name,badge_url,badge_icon_url,badge_card_url,neighborhood,home_venue_id")
    .eq("id", teamId)
    .maybeSingle();
  return (data ?? null) as FriendlyPreviewTeam | null;
}

export const getFriendlyPreview = cache(async (rawCode: string): Promise<FriendlyPreview> => {
  const code = normalizeCode(rawCode);
  if (!code) return fallbackPreview(rawCode);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return fallbackPreview(code);

  const match = await readFriendlyMatch(supabase, code);
  if (!match || match.status === "cancelled") return fallbackPreview(code);

  const [homeTeam, awayTeam, matchVenue] = await Promise.all([
    readTeam(supabase, match.home_team_id),
    readTeam(supabase, match.away_team_id),
    readVenue(supabase, match.venue_id)
  ]);
  if (!homeTeam) return fallbackPreview(code);

  const homeVenue = matchVenue ?? await readVenue(supabase, homeTeam.home_venue_id);
  const homeImageUrl = firstText(homeTeam.badge_icon_url, homeTeam.badge_url, homeTeam.badge_card_url, defaultSocialImageUrl);
  const awayImageUrl = firstText(awayTeam?.badge_icon_url, awayTeam?.badge_url, awayTeam?.badge_card_url);
  const backgroundImageUrl = firstText(venueImage(homeVenue), homeImageUrl, awayImageUrl, defaultSocialImageUrl);
  const zoneLabel = homeTeam.neighborhood ? ` de ${homeTeam.neighborhood}` : "";
  const venueLabel = matchVenue ? ` en ${matchVenue.name}` : " con cancha a confirmar";
  // Misma notacion que el resto de la app: "5 vs 5", no "5vs5".
  const fieldLabel = match.field_mode.replace("v", " vs ");
  const scoreLabel = match.status === "final" && match.home_score !== null && match.away_score !== null
    ? `${match.home_score} - ${match.away_score}`
    : "";
  const scheduledLabel = match.scheduled_at ? new Date(match.scheduled_at).toLocaleDateString("es-AR") : "fecha a confirmar";
  const targetName = awayTeam ? `${homeTeam.name} vs ${awayTeam.name}` : homeTeam.name;
  const title = match.status === "final"
    ? `${targetName}: resultado final`
    : awayTeam
      ? `${targetName}: amistoso confirmado`
      : `${homeTeam.name} busca rival en Fulbito`;
  const description = match.status === "final" && scoreLabel
    ? `${homeTeam.name} ${scoreLabel} ${awayTeam?.name ?? "Rival"} en un amistoso ${fieldLabel}${venueLabel}. Compartilo con Fulbito Arena.`
    : awayTeam
      ? `${homeTeam.name} y ${awayTeam.name} tienen amistoso ${fieldLabel} para ${scheduledLabel}${venueLabel}. Compartilo por WhatsApp con Fulbito Arena.`
      : `${homeTeam.name}${zoneLabel} te invita a un amistoso ${fieldLabel}${venueLabel}. Elegi tu equipo, acepta el desafio y movelo por WhatsApp con Fulbito Arena.`;

  return {
    code,
    valid: true,
    matchId: match.id,
    scheduledAt: match.scheduled_at,
    title,
    description,
    imageUrl: homeImageUrl,
    homeImageUrl,
    awayImageUrl,
    backgroundImageUrl,
    ogImageUrl: `${siteUrl}/f/${encodeURIComponent(code)}/og.webp?v=${friendlyOgVersion}`,
    imageType: "image/webp",
    brandLabel: "Fulbito Arena",
    targetName,
    homeTeamName: homeTeam.name,
    awayTeamName: awayTeam?.name ?? "",
    fieldMode: match.field_mode,
    fieldLabel,
    status: match.status,
    scoreLabel,
    ctaLabel: match.status === "open" ? "Aceptar amistoso" : match.status === "final" ? "Ver resultado" : "Ver partido",
    internalUrl: `/app?friendly=${encodeURIComponent(code)}#friendly`,
    publicUrl: `${siteUrl}/f/${encodeURIComponent(code)}`
  };
});
