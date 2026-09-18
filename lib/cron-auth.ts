import { timingSafeEqual } from "node:crypto";
import { type NextRequest } from "next/server";
import { requirePrimaryAdmin } from "@/lib/admin-server";

/**
 * Autoriza una corrida de cron o el webhook de la base.
 *
 * Dos caminos legitimos:
 * - Vercel manda `Authorization: Bearer <CRON_SECRET>` solo en las corridas de
 *   cron, cuando esa variable existe.
 * - El trigger de la base manda `x-fulbito-push-secret: <PUSH_WEBHOOK_SECRET>`
 *   al avisar de un aviso nuevo.
 *
 * Ademas se acepta una sesion de admin, para poder dispararlo a mano.
 *
 * Se exige uno de los tres, nunca ninguno: si faltaran los secretos, la ruta
 * queda protegida solo por la sesion de admin en vez de quedar abierta.
 */

const secretNames = ["PUSH_WEBHOOK_SECRET", "CRON_SECRET"] as const;

/** Compara en tiempo constante: una comparacion normal filtra la clave letra a letra. */
function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function cronSecretMatches(request: NextRequest) {
  const provided = [
    (request.headers.get("authorization") || "").trim().replace(/^bearer\s+/i, ""),
    (request.headers.get("x-fulbito-push-secret") || "").trim()
  ].filter(Boolean);

  if (!provided.length) return false;

  return provided.some((value) =>
    secretNames.some((name) => {
      const expected = (process.env[name] || "").trim();
      return Boolean(expected) && safeEqual(value, expected);
    })
  );
}

export async function authorizeCronRequest(request: NextRequest) {
  if (cronSecretMatches(request)) return null;
  const { error } = await requirePrimaryAdmin();
  if (error) return error;
  return null;
}
