import type { LiveStreamChannel } from "@/lib/types";

/**
 * Los canales oficiales de Fulbito, en un solo lugar.
 *
 * El sorteo y los partidos se transmiten por los canales DE FULBITO, y ahi es donde se
 * monetiza: cada visita que manda la app es una suscripcion o un rato de reproduccion. Con las
 * direcciones repetidas en cuatro archivos, alcanza con actualizar una para que las otras tres
 * manden al lugar viejo (o a ninguno) y se pierda justo lo que se quiere cuidar.
 *
 * La tabla `live_channels` manda cuando esta cargada; estos valores son el respaldo para que la
 * app nunca apunte a la nada.
 */

/**
 * El canal de YouTube donde Fulbito transmite de verdad.
 *
 * Es `@fulbitolatam` ("Fulbito LATAM"): el unico canal que administra la cuenta de Fulbito, el
 * que autorizo el permiso de transmision y el que ya estaba cargado en la tabla `live_channels`.
 *
 * Antes apuntaba a `@FulbitoLIVE` ("Fulbito TV"), **otro canal que la cuenta de Fulbito no
 * administra**: el vivo salia por un lado y el boton de suscribirse mandaba al otro, que es
 * justo donde se pierde la monetizacion. "Fulbito TV" sigue siendo el nombre del producto en
 * pantalla y en la grafica; lo que cambio es a donde lleva.
 */
export const fulbitoYouTubeChannelUrl = "https://www.youtube.com/@fulbitolatam";

/** Con `sub_confirmation=1` YouTube ofrece la campanita al entrar: es la via de monetizacion. */
export const fulbitoYouTubeSubscribeUrl = `${fulbitoYouTubeChannelUrl}?sub_confirmation=1`;

/** La pestaña de vivo: si hay transmision, entra directo; si no, queda el canal. */
export const fulbitoYouTubeLiveUrl = `${fulbitoYouTubeChannelUrl}/live`;

export const fulbitoKickChannelUrl = "https://kick.com/fulbitolatam";

export type OfficialChannel = {
  provider: "youtube" | "kick";
  label: string;
  /** Para mirar (el vivo de ahora o la grabacion mas reciente). */
  watchUrl: string;
  /** Para seguir el canal. */
  followUrl: string;
};

export const officialChannels: OfficialChannel[] = [
  {
    provider: "youtube",
    label: "Fulbito TV (YouTube)",
    watchUrl: fulbitoYouTubeLiveUrl,
    followUrl: fulbitoYouTubeSubscribeUrl
  },
  {
    provider: "kick",
    label: "Fulbito TV (Kick)",
    watchUrl: fulbitoKickChannelUrl,
    followUrl: fulbitoKickChannelUrl
  }
];

/**
 * Los canales a mostrar: los oficiales cargados en la base, y si no hay ninguno, los de
 * respaldo. Se aceptan los dos ordenes (YouTube primero) para que la pantalla no cambie de
 * lugar segun como se cargaron.
 */
export function officialChannelsFrom(channels: LiveStreamChannel[] | null | undefined): OfficialChannel[] {
  const cargados = (channels ?? []).filter((channel) => channel.is_official && channel.channel_url);
  if (!cargados.length) return officialChannels;
  const ordenados = [...cargados].sort((a, b) => (a.provider === "youtube" ? -1 : 0) - (b.provider === "youtube" ? -1 : 0));
  return ordenados.map((channel) => {
    const provider: OfficialChannel["provider"] = channel.provider === "kick" ? "kick" : "youtube";
    const base = (channel.channel_url as string).replace(/\/+$/, "");
    return {
      provider,
      label: channel.name || (provider === "kick" ? "Fulbito TV (Kick)" : "Fulbito TV (YouTube)"),
      watchUrl: provider === "youtube" ? `${base}/live` : base,
      followUrl: provider === "youtube" ? `${base}?sub_confirmation=1` : base
    };
  });
}

/**
 * El enlace que se guarda con un evento de la app (el sorteo, por ejemplo).
 *
 * Es el vivo de NUESTRO canal: no se le pide a nadie que pegue un link, porque la transmision
 * no es de cada organizador, es de Fulbito.
 */
export function officialWatchUrl(channels: LiveStreamChannel[] | null | undefined) {
  return officialChannelsFrom(channels)[0]?.watchUrl ?? fulbitoYouTubeLiveUrl;
}
