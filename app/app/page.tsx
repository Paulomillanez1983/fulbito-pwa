import { cookies } from "next/headers";
import { headers } from "next/headers";
import { connection } from "next/server";
import { ArenaExperienceLoader } from "@/components/arena-experience-loader";
import { ExternalBrowserGate } from "@/components/external-browser-gate";
import { HomeBootShell } from "@/components/home-boot-shell";
import { getArenaData } from "@/lib/arena-data";
import { detectInAppBrowser } from "@/lib/in-app-browser";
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

export default async function AppExperiencePage({ searchParams }: AppPageProps) {
  const params = (await searchParams) ?? {};
  const headerStore = await headers();
  const browserInfo = detectInAppBrowser(headerStore.get("user-agent"));
  const currentAppHref = appHref(params);
  const joinCode = firstParam(params?.join);
  const inviteTeamCode = firstParam(params?.team);
  const inviteCode = firstParam(params?.invite);
  const friendlyCode = firstParam(params?.friendly);
  const startTarget = firstParam(params?.start);
  const initialTab = appTabParam(firstParam(params?.tab));
  const initialMatchId = firstParam(params?.match);
  const initialFriendlyMatchId = firstParam(params?.friendlyMatch);
  const paymentStatus = firstParam(params?.payment);
  const subscriptionPlan = firstParam(params?.subscription);
  const shouldStartFullExperience = Boolean(
    startTarget ||
    initialTab ||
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
  const data = await getArenaData({ joinCode, inviteCode, friendlyCode, teamCode: inviteTeamCode });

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
      initialFullExperience={shouldStartFullExperience}
      initialFriendlyMatchId={initialFriendlyMatchId}
      initialMatchId={initialMatchId}
      initialTab={resolvedInitialTab}
      inviteCode={inviteCode}
      inviteTeamCode={inviteTeamCode}
      joinCode={joinCode}
      paymentStatus={paymentStatus}
      subscriptionPlan={subscriptionPlan}
    />
  );
}
