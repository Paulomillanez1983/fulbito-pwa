import { cache } from "react";
import { friendlyWatchPlan, type FriendlyWatch } from "@/lib/friendly-watch";
import { fulbitoYouTubeLiveUrl, officialChannelsFrom } from "@/lib/live-channels";
import { liveWindowLeadMs, liveWindowTailMs } from "@/lib/live-score";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import type { LiveStreamChannel } from "@/lib/types";

/**
 * Los datos del bloque "Ver el partido" del enlace compartido de un amistoso.
 *
 * Sale de las mismas tablas que usa el que transmite: el vivo del amistoso (`live_stream_events`,
 * buscado por `friendly_match_id`) y los canales oficiales (`live_stream_channels`). La decision de
 * que mostrar la toma `friendlyWatchPlan`, que es puro codigo y no toca la base.
 *
 * Si algo falla o no hay nada cargado, igual se ofrece el canal oficial de Fulbito: el que abre el
 * enlace nunca se queda sin saber donde mirar.
 */

type FriendlyLiveRow = {
  watch_url: string | null;
  youtube_watch_url: string | null;
};

function firstUrl(...values: Array<string | null | undefined>) {
  return values.find((value) => value && value.trim())?.trim() ?? null;
}

export const getFriendlyWatch = cache(async (matchId: string, scheduledAt: string | null, status: string): Promise<FriendlyWatch> => {
  let streamUrl: string | null = null;
  let channels: LiveStreamChannel[] = [];

  if (matchId) {
    try {
      const supabase = await createSupabaseServerClient();
      // El vivo de un amistoso no lo lee cualquiera: con la llave de servicio la pagina publica
      // cuenta lo mismo que ya vio el que transmitio. Sin llave queda el cliente publico.
      const client = createSupabaseServiceClient() ?? supabase;
      if (client) {
        const [eventResult, channelResult] = await Promise.all([
          client
            .from("live_stream_events")
            .select("watch_url,youtube_watch_url")
            .eq("friendly_match_id", matchId)
            .not("lifecycle_status", "in", "(cancelled,failed)")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
          client
            .from("live_stream_channels")
            .select("*")
            .eq("is_official", true)
            .order("created_at", { ascending: true })
        ]);
        const event = (eventResult.data ?? null) as FriendlyLiveRow | null;
        // El enlace del vivo guardado sirve para las dos puntas: el directo y, despues, el completo.
        streamUrl = firstUrl(event?.watch_url, event?.youtube_watch_url);
        channels = (channelResult.data ?? []) as LiveStreamChannel[];
      }
    } catch {
      // Sin datos se cae al canal oficial de respaldo, que es lo que espera `officialChannelsFrom`.
    }
  }

  return friendlyWatchPlan({
    scheduledAt,
    status,
    streamUrl,
    // El primer canal oficial es el que se ofrece (YouTube cuando esta cargado).
    channelUrl: officialChannelsFrom(channels)[0]?.watchUrl ?? fulbitoYouTubeLiveUrl,
    leadMs: liveWindowLeadMs,
    tailMs: liveWindowTailMs
  });
});
