import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ExternalBrowserGate } from "@/components/external-browser-gate";
import { detectInAppBrowser } from "@/lib/in-app-browser";
import { sanitizeInternalNext } from "@/lib/safe-next";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type OpenExternalPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function OpenExternalPage({ searchParams }: OpenExternalPageProps) {
  const params = (await searchParams) ?? {};
  const nextTarget = sanitizeInternalNext(firstParam(params.next));
  const headerStore = await headers();
  const browserInfo = detectInAppBrowser(headerStore.get("user-agent"));
  const supabase = await createSupabaseServerClient();
  const { data } = supabase ? await supabase.auth.getUser() : { data: { user: null } };

  if (data.user || !browserInfo.isInAppBrowser) {
    redirect(nextTarget);
  }

  return <ExternalBrowserGate initialInfo={browserInfo} nextTarget={nextTarget} />;
}
