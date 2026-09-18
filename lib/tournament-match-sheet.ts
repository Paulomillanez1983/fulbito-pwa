import type { SupabaseClient } from "@supabase/supabase-js";
import type { MatchEvent, MatchEventKind, PlayerSuspension } from "@/lib/types";

const eventKinds = new Set<MatchEventKind>(["goal", "assist", "yellow_card", "red_card", "mvp", "injury", "note"]);
const playerRequiredKinds = new Set<MatchEventKind>(["goal", "assist", "yellow_card", "red_card", "mvp", "injury"]);

export type MatchSheetInput = {
  eventKind?: MatchEventKind;
  matchId?: string;
  minute?: number | string | null;
  notes?: string;
  playerId?: string;
  suspensionMatches?: number | string | null;
  teamId?: string;
};

export type MatchSheetResult = {
  event: MatchEvent;
  suspension: PlayerSuspension | null;
};

function asCleanString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function parseMinute(value: MatchSheetInput["minute"]) {
  if (value === null || value === undefined || value === "") return null;
  const minute = Number(value);
  if (!Number.isInteger(minute) || minute < 0 || minute > 180) return undefined;
  return minute;
}

function parseSuspensionMatches(value: MatchSheetInput["suspensionMatches"]) {
  const parsed = Number(value ?? 1);
  if (!Number.isFinite(parsed)) return 1;
  return Math.min(12, Math.max(1, Math.trunc(parsed)));
}

function automaticSuspensionReason(eventKind: MatchEventKind, yellowCount: number, notes: string | null) {
  if (eventKind === "red_card") return notes || "Roja directa";
  return `Acumulacion de ${yellowCount} amarillas`;
}

export async function createMatchSheetEntry({
  body,
  supabase,
  tournamentId,
  userId
}: {
  body: MatchSheetInput;
  supabase: SupabaseClient;
  tournamentId?: string;
  userId: string;
}): Promise<{ data: MatchSheetResult; error?: never } | { data?: never; error: string; status: number }> {
  const matchId = asCleanString(body.matchId);
  const teamId = asCleanString(body.teamId) || null;
  const playerId = asCleanString(body.playerId) || null;
  const eventKind = body.eventKind;
  const notes = asCleanString(body.notes).slice(0, 260) || null;
  const minute = parseMinute(body.minute);

  if (!matchId) return { error: "Falta el partido.", status: 400 };
  if (!eventKind || !eventKinds.has(eventKind)) return { error: "Tipo de evento invalido.", status: 400 };
  if (minute === undefined) return { error: "El minuto debe estar entre 0 y 180.", status: 400 };
  if (playerRequiredKinds.has(eventKind) && (!teamId || !playerId)) {
    return { error: "Ese evento necesita equipo y jugador.", status: 400 };
  }

  const { data: match, error: matchError } = await supabase
    .from("matches")
    .select("id,tournament_id,home_team_id,away_team_id,round_name,match_order")
    .eq("id", matchId)
    .maybeSingle();
  if (matchError) return { error: matchError.message, status: 400 };
  if (!match) return { error: "No se encontro el partido.", status: 404 };
  if (tournamentId && match.tournament_id !== tournamentId) {
    return { error: "El partido no pertenece a este torneo.", status: 400 };
  }

  if (teamId && teamId !== match.home_team_id && teamId !== match.away_team_id) {
    return { error: "El equipo no pertenece a ese partido.", status: 400 };
  }

  if (playerId) {
    const { data: player, error: playerError } = await supabase
      .from("team_members")
      .select("id,team_id")
      .eq("id", playerId)
      .maybeSingle();
    if (playerError) return { error: playerError.message, status: 400 };
    if (!player) return { error: "No se encontro el jugador.", status: 404 };
    if (teamId && player.team_id !== teamId) {
      return { error: "El jugador no pertenece al equipo elegido.", status: 400 };
    }
  }

  const { data: insertedEvent, error: eventError } = await supabase
    .from("match_events")
    .insert({
      match_id: match.id,
      tournament_id: match.tournament_id,
      team_id: teamId,
      player_id: playerId,
      event_kind: eventKind,
      minute,
      notes,
      created_by: userId
    })
    .select()
    .single();
  if (eventError) return { error: eventError.message, status: 403 };

  let suspension: PlayerSuspension | null = null;
  if (playerId && teamId && (eventKind === "red_card" || eventKind === "yellow_card")) {
    let yellowCount = 0;
    if (eventKind === "yellow_card") {
      const { count, error: countError } = await supabase
        .from("match_events")
        .select("id", { count: "exact", head: true })
        .eq("tournament_id", match.tournament_id)
        .eq("player_id", playerId)
        .eq("event_kind", "yellow_card");
      if (countError) return { error: countError.message, status: 400 };
      yellowCount = count ?? 0;
    }

    const shouldSuspend = eventKind === "red_card" || (yellowCount > 0 && yellowCount % 3 === 0);
    if (shouldSuspend) {
      const matchesToServe = eventKind === "red_card" ? parseSuspensionMatches(body.suspensionMatches) : 1;
      const { data: insertedSuspension, error: suspensionError } = await supabase
        .from("player_suspensions")
        .insert({
          tournament_id: match.tournament_id,
          team_id: teamId,
          player_id: playerId,
          reason: automaticSuspensionReason(eventKind, yellowCount, notes),
          status: "active",
          starts_at: new Date().toISOString(),
          matches_to_serve: matchesToServe,
          served_matches: 0,
          source_match_id: match.id,
          created_by: userId
        })
        .select()
        .single();
      if (suspensionError) return { error: suspensionError.message, status: 403 };
      suspension = insertedSuspension as PlayerSuspension;
    }
  }

  return {
    data: {
      event: insertedEvent as MatchEvent,
      suspension
    }
  };
}
