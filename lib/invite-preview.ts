import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import { defaultSocialImageUrl, siteUrl } from "@/lib/site";

type InviteLinkResolution = {
  id: string;
  kind: "tournament_team" | "team_player";
  tournament_id: string | null;
  team_id: string | null;
  expires_at: string | null;
  max_uses: number | null;
  use_count: number;
};

type TournamentPreviewRow = {
  id: string;
  name: string;
  slug: string;
  hero_url: string | null;
  starts_on: string | null;
  venue_id: string | null;
  commercial_source_venue_id: string | null;
  commercial_origin?: string | null;
};

type TeamPreviewRow = {
  id: string;
  name: string;
  short_name: string;
  badge_url: string | null;
  badge_icon_url: string | null;
  badge_card_url: string | null;
  neighborhood: string | null;
  home_venue_id: string | null;
};

type VenuePreviewRow = {
  id: string;
  name: string;
  neighborhood: string;
  cover_url: string | null;
  logo_url: string | null;
  marker_url: string | null;
  card_url: string | null;
  hero_url: string | null;
};

export type InvitePreview = {
  code: string;
  valid: boolean;
  kind: InviteLinkResolution["kind"] | "unknown";
  title: string;
  description: string;
  imageUrl: string;
  ogImageUrl: string;
  imageType: string;
  brandLabel: string;
  targetName: string;
  internalUrl: string;
  publicUrl: string;
  sourceKind?: "venue" | "team" | "tournament" | "app";
  sourceName?: string;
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

function fallbackPreview(code: string): InvitePreview {
  const safeCode = normalizeCode(code);
  return {
    code: safeCode,
    valid: false,
    kind: "unknown",
    title: "Fulbito Arena",
    description: "Torneos, equipos y planteles barriales con invitaciones verificadas por Fulbito.",
    imageUrl: defaultSocialImageUrl,
    ogImageUrl: safeCode ? `${siteUrl}/i/${encodeURIComponent(safeCode)}/og.webp` : defaultSocialImageUrl,
    imageType: safeCode ? "image/webp" : imageType(defaultSocialImageUrl),
    brandLabel: "Fulbito Arena",
    targetName: "Fulbito",
    internalUrl: safeCode ? `/?invite=${encodeURIComponent(safeCode)}` : "/",
    publicUrl: safeCode ? `${siteUrl}/i/${encodeURIComponent(safeCode)}` : siteUrl,
    sourceKind: "app",
    sourceName: "Fulbito Arena"
  };
}

async function readVenue(supabase: SupabaseClient, venueId: string | null) {
  if (!venueId) return null;
  const { data } = await supabase
    .from("venues")
    .select("id,name,neighborhood,cover_url,logo_url,marker_url,card_url,hero_url")
    .eq("id", venueId)
    .maybeSingle();
  return (data ?? null) as VenuePreviewRow | null;
}

function venueImage(venue: VenuePreviewRow | null) {
  return firstText(venue?.hero_url, venue?.card_url, venue?.cover_url, venue?.logo_url, venue?.marker_url);
}

async function resolveInvite(supabase: SupabaseClient, code: string) {
  const serviceSupabase = createSupabaseServiceClient();
  if (serviceSupabase) {
    const { data, error } = await serviceSupabase
      .from("invite_links")
      .select("id,kind,tournament_id,team_id,expires_at,max_uses,use_count,revoked_at")
      .eq("code", code)
      .maybeSingle();
    if (error || !data) return null;
    if (data.revoked_at) return null;
    if (data.expires_at && new Date(data.expires_at).getTime() <= Date.now()) return null;
    if (data.max_uses !== null && data.use_count >= data.max_uses) return null;
    return data as InviteLinkResolution;
  }

  const { data: inviteRows, error: inviteError } = await supabase.rpc("resolve_invite_link", { invite_code: code });
  if (inviteError) return null;
  return (((inviteRows ?? []) as InviteLinkResolution[])[0] ?? null) as InviteLinkResolution | null;
}

export const getInvitePreview = cache(async (rawCode: string): Promise<InvitePreview> => {
  const code = normalizeCode(rawCode);
  if (!code) return fallbackPreview(rawCode);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return fallbackPreview(code);

  const invite = await resolveInvite(supabase, code);
  if (!invite) return fallbackPreview(code);

  if (invite.kind === "tournament_team" && invite.tournament_id) {
    const { data: tournament } = await supabase
      .from("tournaments")
      .select("id,name,slug,hero_url,starts_on,venue_id,commercial_source_venue_id,commercial_origin")
      .eq("id", invite.tournament_id)
      .maybeSingle();
    const row = (tournament ?? null) as TournamentPreviewRow | null;
    if (!row) return fallbackPreview(code);

    const venue = await readVenue(supabase, row.venue_id || row.commercial_source_venue_id);
    const imageUrl = firstText(row.hero_url, venueImage(venue), defaultSocialImageUrl);
    const venueLabel = venue ? ` en ${venue.name}` : "";
    const venueOrigin = Boolean(venue && row.commercial_origin === "venue_pro_included");
    const venueName = venue?.name ?? "La cancha";
    return {
      code,
      valid: true,
      kind: invite.kind,
      title: `Sumate a ${row.name} en Fulbito`,
      description: venueOrigin
        ? `${venueName} te invita a competir en ${row.name}. Crea o elegi tu equipo, carga el plantel y vivi el torneo desde Fulbito Arena.`
        : `Te invitaron a competir${venueLabel}. Crea o elegi tu equipo, carga el plantel y vivi el torneo desde Fulbito Arena.`,
      imageUrl,
      ogImageUrl: `${siteUrl}/i/${encodeURIComponent(code)}/og.webp`,
      imageType: "image/webp",
      brandLabel: "Fulbito Arena",
      targetName: row.name,
      internalUrl: `/?invite=${encodeURIComponent(code)}`,
      publicUrl: `${siteUrl}/i/${encodeURIComponent(code)}`,
      sourceKind: venueOrigin ? "venue" : "tournament",
      sourceName: venue?.name ?? row.name
    };
  }

  if (invite.kind === "team_player" && invite.team_id) {
    const { data: team } = await supabase
      .from("teams")
      .select("id,name,short_name,badge_url,badge_icon_url,badge_card_url,neighborhood,home_venue_id")
      .eq("id", invite.team_id)
      .maybeSingle();
    const row = (team ?? null) as TeamPreviewRow | null;
    if (!row) return fallbackPreview(code);

    const venue = await readVenue(supabase, row.home_venue_id);
    const imageUrl = firstText(row.badge_card_url, row.badge_icon_url, row.badge_url, venueImage(venue), defaultSocialImageUrl);
    const zoneLabel = row.neighborhood ? ` de ${row.neighborhood}` : "";
    return {
      code,
      valid: true,
      kind: invite.kind,
      title: `Sumate a ${row.name} en Fulbito`,
      description: `Te invitaron al plantel${zoneLabel}. Fichate con foto, dorsal y posicion para jugar con ${row.name} en Fulbito Arena.`,
      imageUrl,
      ogImageUrl: `${siteUrl}/i/${encodeURIComponent(code)}/og.webp`,
      imageType: "image/webp",
      brandLabel: "Fulbito Arena",
      targetName: row.name,
      internalUrl: `/?invite=${encodeURIComponent(code)}`,
      publicUrl: `${siteUrl}/i/${encodeURIComponent(code)}`,
      sourceKind: "team",
      sourceName: row.name
    };
  }

  return fallbackPreview(code);
});
