import type { Metadata } from "next";
import { cookies } from "next/headers";
import { headers } from "next/headers";
import { connection } from "next/server";
import { ArenaExperienceLoader } from "@/components/arena-experience-loader";
import { ExternalBrowserGate } from "@/components/external-browser-gate";
import { HomeBootShell } from "@/components/home-boot-shell";
import { getArenaData } from "@/lib/arena-data";
import { detectInAppBrowser } from "@/lib/in-app-browser";
import { ogMetadataDePuesto, ogMetadataDeProfes } from "@/lib/og-metadata";
import { getSupabaseEnv } from "@/lib/supabase/config";

type AppPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

// Tiendas entra en la lista aunque no tenga pestana propia en la barra de abajo:
// se llega desde la tarjeta del inicio y la pantalla existe, asi que el parametro
// `tab=stores` tiene que ser valido o el pedido cae en Inicio.
const appTabs = new Set(["home", "matches", "league", "squad", "venues", "professors", "stores"]);

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function appTabParam(value: string | undefined) {
  return value && appTabs.has(value) ? value : undefined;
}

function appHref(params: Record<string, string | string[] | undefined>) {
  const nextParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      value.forEach((item) => {
        if (item) nextParams.append(key, item);
      });
      return;
    }
    if (value) nextParams.set(key, value);
  });
  const query = nextParams.toString();
  return query ? `/app?${query}` : "/app";
}

async function hasSupabaseSessionCookie() {
  const cookieStore = await cookies();
  return cookieStore.getAll().some((cookie) => cookie.name.startsWith("sb-") && cookie.name.includes("auth-token"));
}

/**
 * El preview del enlace de invitacion cuando el club manda el aviso por WhatsApp.
 *
 * POR QUE ACA Y NO EN LA RAIZ
 * ---------------------------
 * El enlace que arma el club es `/?join=...&team=...&puesto=arquero`, pero la raiz no responde ese
 * HTML: redirige a `/app?...`. El preview lo lee el rastreador de WhatsApp sobre la pantalla que
 * finalmente contesta, asi que los metadatos tienen que colgar de la pantalla que contesta. Por eso
 * el armado vive en `lib/og-metadata.ts`, que es el modulo compartido y no tiene nada de esta
 * pantalla: si algun dia la raiz deja de redirigir, los dos usan el mismo texto e imagen.
 *
 * POR QUE EL PUESTO VIAJA EN LA DIRECCION
 * ---------------------------------------
 * WhatsApp elige la imagen leyendo esta direccion. Sin `&puesto=`, no hay forma de saber que puesto
 * se esta ofreciendo y todos los avisos saldrian con la misma tarjeta generica. Si el puesto no se
 * reconoce no se devuelve nada y queda el preview de siempre: es preferible la tarjeta de la marca
 * antes que una que hable de un puesto que nadie pidio.
 */
export async function generateMetadata({ searchParams }: AppPageProps): Promise<Metadata> {
  const params = (await searchParams) ?? {};
  // El aviso para profes gana sobre el del puesto: son dos enlaces distintos, y el que busca profes
  // nunca trae `puesto`. Se revisa primero el mas especifico para que no haya duda de cual gana.
  if (firstParam(params.promo) === "profes") return ogMetadataDeProfes();
  return ogMetadataDePuesto(firstParam(params.puesto));
}

export default async function AppExperiencePage({ searchParams }: AppPageProps) {
  const params = (await searchParams) ?? {};
  const headerStore = await headers();
  const browserInfo = detectInAppBrowser(headerStore.get("user-agent"));
  const currentAppHref = appHref(params);
  const joinCode = firstParam(params?.join);
  const inviteTeamCode = firstParam(params?.team);
  /* El puesto que ofrece el enlace (`&puesto=arquero`). Hasta ahora se leia SOLO para la tarjeta de
     WhatsApp: el invitado llegaba a la app sin saber de que puesto lo invitaban. */
  const puestoPropuesto = firstParam(params?.puesto);
  const inviteCode = firstParam(params?.invite);
  const friendlyCode = firstParam(params?.friendly);
  const startTarget = firstParam(params?.start);
  const initialTab = appTabParam(firstParam(params?.tab));
  const initialMatchId = firstParam(params?.match);
  const initialFriendlyMatchId = firstParam(params?.friendlyMatch);
  const paymentStatus = firstParam(params?.payment);
  const subscriptionPlan = firstParam(params?.subscription);
  /*
    Que torneo mostrar. Lo usa el menu de torneos: cada tarjeta abre la suya. Sin esto, la pestaña
    de torneos mostraba siempre el mismo -el que la app elige sola- aunque el usuario hubiera
    tocado el boton de otra tarjeta.
  */
  const tournamentId = firstParam(params?.torneo);
  // Que foco abrir de entrada. Hoy solo "torneos": el menu de torneos sobre Inicio. Va por la
  // direccion y no por un cambio de pestaña a mano, que era lo que dejaba el panel cortado.
  const initialFocus = firstParam(params?.foco);
  const shouldStartFullExperience = Boolean(
    startTarget ||
    initialTab ||
    tournamentId ||
    initialFocus ||
    initialMatchId ||
    initialFriendlyMatchId ||
    joinCode ||
    inviteTeamCode ||
    inviteCode ||
    friendlyCode ||
    paymentStatus ||
    subscriptionPlan
  );

  const shouldLoadSessionAwareExperience = shouldStartFullExperience || await hasSupabaseSessionCookie();

  if (!shouldLoadSessionAwareExperience) {
    if (browserInfo.isInAppBrowser) {
      return <ExternalBrowserGate initialInfo={browserInfo} nextTarget={currentAppHref} />;
    }
    return <HomeBootShell configured={getSupabaseEnv().configured} />;
  }

  await connection();
  const data = await getArenaData({ joinCode, inviteCode, friendlyCode, teamCode: inviteTeamCode, tournamentId });

  // Dueno de cancha: abrir directo en Canchas. Antes solo llegaba ahi si venia del
  // alta (?start=venues); al abrir la app caia en Inicio y tenia que buscar la
  // seccion a mano. Se resuelve en el servidor, donde ya estan las sedes y el
  // usuario, y se respeta cualquier pestaña o destino pedido por parametro.
  const ownsVenue = Boolean(data.user && data.venues.some((venue) => venue.owner_id === data.user?.id));
  const resolvedInitialTab = initialTab ?? (ownsVenue && !startTarget ? "venues" : undefined);

  if (browserInfo.isInAppBrowser && !data.user) {
    return <ExternalBrowserGate initialInfo={browserInfo} nextTarget={currentAppHref} />;
  }

  return (
    <ArenaExperienceLoader
      data={data}
      friendlyCode={friendlyCode}
      initialFocus={initialFocus}
      initialFullExperience={shouldStartFullExperience}
      initialFriendlyMatchId={initialFriendlyMatchId}
      initialMatchId={initialMatchId}
      initialTab={resolvedInitialTab}
      inviteCode={inviteCode}
      inviteTeamCode={inviteTeamCode}
      joinCode={joinCode}
      paymentStatus={paymentStatus}
      puestoPropuesto={puestoPropuesto}
      subscriptionPlan={subscriptionPlan}
    />
  );
}
