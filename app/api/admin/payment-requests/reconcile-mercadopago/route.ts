import { NextResponse, type NextRequest } from "next/server";
import { requirePrimaryAdmin } from "@/lib/admin-server";

export async function POST(request: NextRequest) {
  const { error } = await requirePrimaryAdmin();
  if (error) return error;

  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET no esta configurado." }, { status: 503 });
  }

  const reconcileUrl = new URL("/api/payments/mercadopago/reconcile-checkouts", request.nextUrl.origin);
  const response = await fetch(reconcileUrl, {
    headers: { authorization: `Bearer ${secret}` },
    cache: "no-store"
  });
  const payload = await response.json().catch(() => ({ error: "No se pudo leer la respuesta de reconciliacion." }));

  return NextResponse.json(payload, { status: response.status });
}
