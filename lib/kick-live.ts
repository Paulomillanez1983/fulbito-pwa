/**
 * Transmisiones reales en el canal de Kick.
 *
 * A diferencia de YouTube, **Kick no tiene espera de 24 horas ni minimo de suscriptores**: con la
 * cuenta ya se puede transmitir. Lo que si pide es tener **2FA activado** en la cuenta para poder
 * crear la aplicacion de desarrollador.
 *
 * El API publico de Kick devuelve la direccion y la clave de ingesta del canal autorizado
 * (`GET /public/v1/channels` -> `stream.url` y `stream.key`), asi que Fulbito puede darle al que
 * transmite lo mismo que le da en YouTube: direccion y clave listas para pegar en Larix.
 *
 * Documentacion: docs.kick.com (OAuth 2.1 con PKCE obligatorio).
 */

import { createHash, randomBytes } from "node:crypto";
import { createSupabaseServiceClient } from "@/lib/supabase/server";

const oauthBase = "https://id.kick.com";
const apiBase = "https://api.kick.com/public/v1";

/**
 * Lo que se le pide al canal.
 *
 * `streamkey:read` es el permiso especifico para leer la direccion y la clave (sin el, el API no
 * las devuelve); `channel:write` es para poner el titulo y la categoria del vivo, que Kick avisa
 * que hacen falta para que la transmision arranque bien; `user:read` y `channel:read` son los
 * datos basicos del canal.
 */
export const kickScopes = ["user:read", "channel:read", "channel:write", "streamkey:read"];

export class ErrorDeKick extends Error {
  readonly detalle?: string;

  constructor(mensaje: string, detalle?: string) {
    super(detalle ? `${mensaje} (${detalle})` : mensaje);
    this.name = "ErrorDeKick";
    this.detalle = detalle;
  }
}

function clientId() {
  const valor = process.env.KICK_CLIENT_ID?.trim();
  if (!valor) throw new ErrorDeKick("Falta configurar la aplicacion de Kick (KICK_CLIENT_ID).");
  return valor;
}

function clientSecret() {
  const valor = process.env.KICK_CLIENT_SECRET?.trim();
  if (!valor) throw new ErrorDeKick("Falta configurar la aplicacion de Kick (KICK_CLIENT_SECRET).");
  return valor;
}

/** La direccion de vuelta tiene que ser EXACTAMENTE la registrada en la aplicacion de Kick. */
export function kickRedirectUri(origin?: string) {
  const base = origin ? origin.replace(/\/$/, "") : (process.env.NEXT_PUBLIC_SITE_URL ?? "https://fulbito-pwa.vercel.app").replace(/\/$/, "");
  return `${base}/api/live/kick/callback`;
}

function base64Url(bytes: Buffer) {
  return bytes.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** PKCE: Kick lo exige. El verificador se guarda en una cookie y el desafio viaja en la direccion. */
export function crearVerificacionDeKick() {
  const verificador = base64Url(randomBytes(48));
  const desafio = base64Url(createHash("sha256").update(verificador).digest());
  const estado = base64Url(randomBytes(16));
  return { verificador, desafio, estado };
}

export function urlDeAutorizacionDeKick({ desafio, estado, origin }: { desafio: string; estado: string; origin?: string }) {
  const url = new URL(`${oauthBase}/oauth/authorize`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId());
  url.searchParams.set("redirect_uri", kickRedirectUri(origin));
  url.searchParams.set("scope", kickScopes.join(" "));
  url.searchParams.set("code_challenge", desafio);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", estado);
  return url.toString();
}

/**
 * Lee la respuesta una sola vez y explica lo que llego.
 *
 * Misma idea que en YouTube: un cuerpo vacio no puede terminar en un mensaje que no dice nada.
 */
async function leerJson<T>(response: Response, etiqueta: string, url: string): Promise<T> {
  const texto = await response.text();
  if (!texto.trim()) {
    throw new ErrorDeKick(`Kick devolvio una respuesta vacia al ${etiqueta}.`, `HTTP ${response.status} · ${url}`);
  }
  try {
    return JSON.parse(texto) as T;
  } catch {
    throw new ErrorDeKick(`La respuesta de Kick al ${etiqueta} no es un JSON valido.`, texto.slice(0, 180));
  }
}

type RespuestaDeToken = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
};

function formulario(datos: Record<string, string>) {
  const cuerpo = new URLSearchParams();
  Object.entries(datos).forEach(([clave, valor]) => cuerpo.set(clave, valor));
  return cuerpo;
}

async function pedirToken(datos: Record<string, string>) {
  const response = await fetch(`${oauthBase}/oauth/token`, {
    body: formulario(datos),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    method: "POST"
  });
  const resultado = await leerJson<RespuestaDeToken>(response, "pedir el acceso al canal", `${oauthBase}/oauth/token`);
  if (!response.ok || !resultado.access_token) {
    throw new ErrorDeKick(
      "Kick rechazo la autorizacion del canal. Hay que volver a conectar el canal.",
      resultado.error_description ?? resultado.error ?? `HTTP ${response.status}`
    );
  }
  return resultado;
}

/**
 * Guarda el refresh token del canal.
 *
 * Kick **rota** el refresh token: cada refresco devuelve uno nuevo y el anterior deja de servir.
 * Por eso se guarda en la base y no en una variable de entorno: la app necesita poder escribir el
 * nuevo. Solo lo toca el servidor con la clave de servicio.
 */
async function guardarRefreshToken(refreshToken: string) {
  const supabase = createSupabaseServiceClient();
  if (!supabase) throw new ErrorDeKick("Falta configurar la clave de servicio de Supabase.");
  const { error } = await supabase
    .from("live_stream_credentials")
    .upsert({ provider: "kick", refresh_token: refreshToken, updated_at: new Date().toISOString() }, { onConflict: "provider" });
  if (error) throw new ErrorDeKick("No se pudo guardar la autorizacion del canal de Kick.", error.message);
}

async function leerRefreshToken() {
  const supabase = createSupabaseServiceClient();
  if (!supabase) throw new ErrorDeKick("Falta configurar la clave de servicio de Supabase.");
  const { data, error } = await supabase
    .from("live_stream_credentials")
    .select("refresh_token")
    .eq("provider", "kick")
    .maybeSingle();
  if (error) throw new ErrorDeKick("No se pudo leer la autorizacion del canal de Kick.", error.message);
  return data?.refresh_token ?? null;
}

/** Paso 2 del permiso: el codigo que vuelve de Kick se cambia por los tokens del canal. */
export async function intercambiarCodigoDeKick({ codigo, verificador, origin }: { codigo: string; verificador: string; origin?: string }) {
  const tokens = await pedirToken({
    client_id: clientId(),
    client_secret: clientSecret(),
    code: codigo,
    code_verifier: verificador,
    grant_type: "authorization_code",
    redirect_uri: kickRedirectUri(origin)
  });
  if (!tokens.refresh_token) throw new ErrorDeKick("Kick no devolvio la autorizacion permanente del canal.");
  await guardarRefreshToken(tokens.refresh_token);
  return tokens;
}

export async function canalDeKickConectado() {
  return Boolean(await leerRefreshToken());
}

async function accessTokenDeKick() {
  const refreshToken = await leerRefreshToken();
  if (!refreshToken) throw new ErrorDeKick("El canal de Kick todavia no esta conectado.");
  const tokens = await pedirToken({
    client_id: clientId(),
    client_secret: clientSecret(),
    grant_type: "refresh_token",
    refresh_token: refreshToken
  });
  // Kick rota el token: si no se guarda el nuevo, la conexion se corta en el proximo intento.
  if (tokens.refresh_token) await guardarRefreshToken(tokens.refresh_token);
  return tokens.access_token!;
}

/**
 * Direccion y clave guardadas a mano, sin pasar por la API.
 *
 * Es el camino corto: se copian una vez del panel de Kick (`dashboard.kick.com/stream`) y **no
 * rotan**, asi que la app puede repartirlas sin depender de la aplicacion de la API (que exige 2FA
 * en la cuenta). Si mas adelante se conecta la API, `canalDeKick()` las prefiere: son las oficiales.
 */
export async function credencialesGuardadasDeKick() {
  const supabase = createSupabaseServiceClient();
  if (!supabase) throw new ErrorDeKick("Falta configurar la clave de servicio de Supabase.");
  const { data, error } = await supabase
    .from("live_stream_credentials")
    .select("stream_url, stream_key")
    .eq("provider", "kick")
    .maybeSingle();
  if (error) throw new ErrorDeKick("No se pudo leer la direccion y la clave de Kick.", error.message);
  if (!data?.stream_url || !data.stream_key) return null;
  return { clave: data.stream_key as string, servidor: data.stream_url as string };
}

/** Deja el canal de Kick listo para transmitir, con lo que haya guardado. */
export async function datosParaTransmitirEnKick() {
  const guardadas = await credencialesGuardadasDeKick();
  if (guardadas) return { ...guardadas, origen: "guardadas" as const, titulo: "" };
  const canal = await canalDeKick();
  return { clave: canal.clave, servidor: canal.servidor, origen: "api" as const, titulo: canal.titulo };
}

export type CanalDeKick = {
  alAire: boolean;
  clave: string;
  espectadores: number;
  slug: string;
  servidor: string;
  titulo: string;
  categoriaId: number | null;
};

/**
 * La direccion y la clave para transmitir.
 *
 * Sin parametros, `GET /public/v1/channels` devuelve el canal del usuario autorizado: el de Fulbito.
 */
export async function canalDeKick(): Promise<CanalDeKick> {
  const token = await accessTokenDeKick();
  const response = await fetch(`${apiBase}/channels`, {
    headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    method: "GET",
    cache: "no-store"
  });
  const datos = await leerJson<{
    data?: Array<{
      category?: { id?: number };
      slug?: string;
      stream?: { is_live?: boolean; key?: string; url?: string; viewer_count?: number };
      stream_title?: string;
    }>;
    message?: string;
  }>(response, "leer el canal", `${apiBase}/channels`);
  const canal = datos.data?.[0];
  if (!canal?.stream?.key || !canal.stream.url) {
    throw new ErrorDeKick(
      "Kick no devolvio la direccion y la clave del canal.",
      datos.message ?? `HTTP ${response.status}`
    );
  }
  return {
    alAire: Boolean(canal.stream.is_live),
    categoriaId: canal.category?.id ?? null,
    clave: canal.stream.key,
    espectadores: canal.stream.viewer_count ?? 0,
    servidor: canal.stream.url,
    slug: canal.slug ?? "",
    titulo: canal.stream_title ?? ""
  };
}

/**
 * Le pone titulo y categoria al vivo.
 *
 * La ayuda de Kick avisa que sin titulo y categoria la transmision **puede no arrancar bien**, asi
 * que el titulo del partido no es un adorno: es parte de que funcione.
 */
export async function actualizarVivoDeKick({ titulo, categoriaId }: { titulo: string; categoriaId?: number | null }) {
  const token = await accessTokenDeKick();
  const cuerpo: Record<string, unknown> = { stream_title: titulo };
  if (categoriaId) cuerpo.category_id = categoriaId;
  const response = await fetch(`${apiBase}/channels`, {
    body: JSON.stringify(cuerpo),
    headers: { Accept: "application/json", Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    method: "PATCH"
  });
  if (!response.ok) {
    const detalle = await response.text();
    throw new ErrorDeKick("Kick no acepto el titulo del vivo.", detalle.slice(0, 180) || `HTTP ${response.status}`);
  }
  return true;
}
