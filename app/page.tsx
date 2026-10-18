import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { ExternalBrowserGate } from "@/components/external-browser-gate";
import { HomeBootShell } from "@/components/home-boot-shell";
import { detectInAppBrowser } from "@/lib/in-app-browser";
import { getSupabaseEnv } from "@/lib/supabase/config";

type HomePageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function hasFullExperienceIntent(params: Record<string, string | string[] | undefined>) {
  return Boolean(
    firstParam(params.join) ||
    firstParam(params.team) ||
    firstParam(params.invite) ||
    firstParam(params.friendly) ||
    firstParam(params.friendlyMatch) ||
    firstParam(params.match) ||
    firstParam(params.payment) ||
    firstParam(params.subscription) ||
    firstParam(params.start) ||
    firstParam(params.tab)
  );
}

function fullExperienceHref(params: Record<string, string | string[] | undefined>) {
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

export default async function HomePage({ searchParams }: HomePageProps) {
  const params = (await searchParams) ?? {};
  const headerStore = await headers();
  const browserInfo = detectInAppBrowser(headerStore.get("user-agent"));

  if (hasFullExperienceIntent(params)) {
    redirect(fullExperienceHref(params));
  }

  /*
    CON SESION, LA RAIZ NO REDIRIGE: LA SIRVE EL MIDDLEWARE (18/10/2026)

    Aca vivia `redirect("/app")` cuando habia sesion. Ese 307 es el que rompio la app instalada de
    todos: el service worker guardaba la respuesta ya redirigida bajo la clave `/` y despues Chrome
    se negaba a servirla en una navegacion (ERR_FAILED, con el dominio "caido"). La cadena completa
    esta en `middleware.ts`.

    Ahora, con sesion, la raiz se reescribe a `/app` sin cambiar la direccion: contesta 200, la app
    abre y el service worker viejo -el que ya esta roto en los telefonos- se cura solo en esa misma
    apertura. Con sesion esta pantalla no se alcanza; sin sesion llega hasta aca, que es donde se
    decide entre la bienvenida y el desvio a WhatsApp (`ExternalBrowserGate`).
  */

  if (browserInfo.isInAppBrowser) {
    return <ExternalBrowserGate initialInfo={browserInfo} nextTarget="/app" />;
  }

  return <HomeBootShell configured={getSupabaseEnv().configured} />;
}
