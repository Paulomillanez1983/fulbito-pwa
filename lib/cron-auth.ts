import { type NextRequest } from "next/server";
import { requirePrimaryAdmin } from "@/lib/admin-server";

/**
 * Autoriza una corrida de cron o un webhook interno.
 *
 * Vercel manda `Authorization: Bearer <CRON_SECRET>` automaticamente en las
 * corridas de cron cuando esa variable existe, asi que ese es el camino normal.
 * Tambien se acepta una sesion de admin, para poder dispararlo a mano.
 *
 * Se exige una de las dos cosas, nunca ninguna: si CRON_SECRET no estuviera
 * configurado, la ruta queda protegida solo por la sesion de admin en vez de
 * quedar abierta.
 */
export function cronSecretMatches(request: NextRequest) {
  const secret = (process.env.CRON_SECRET || "").trim();
  if (!secret) return false;
  const header = (request.headers.get("authorization") || "").trim();
  const sharedHeader = (request.headers.get("x-fulbito-push-secret") || "").trim();
  return header === `Bearer ${secret}` || sharedHeader === secret;
}

export async function authorizeCronRequest(request: NextRequest) {
  if (cronSecretMatches(request)) return null;
  const { error } = await requirePrimaryAdmin();
  if (error) return error;
  return null;
}
