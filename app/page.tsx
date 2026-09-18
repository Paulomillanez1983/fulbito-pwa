import { redirect } from "next/navigation";
import { cookies } from "next/headers";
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

async function hasSupabaseSessionCookie() {
  const cookieStore = await cookies();
  return cookieStore.getAll().some((cookie) => cookie.name.startsWith("sb-") && cookie.name.includes("auth-token"));
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const params = (await searchParams) ?? {};
  const headerStore = await headers();
  const browserInfo = detectInAppBrowser(headerStore.get("user-agent"));

  if (hasFullExperienceIntent(params)) {
    redirect(fullExperienceHref(params));
  }

  if (await hasSupabaseSessionCookie()) {
    redirect("/app");
  }

  if (browserInfo.isInAppBrowser) {
    return <ExternalBrowserGate initialInfo={browserInfo} nextTarget="/app" />;
  }

  return <HomeBootShell configured={getSupabaseEnv().configured} />;
}
