/**
 * Envio real de los emails del admin.
 *
 * El problema que resuelve este modulo: el boton viejo usaba `mailto:`, que solo
 * abre un borrador en el cliente de correo de quien esta en el panel. Nunca
 * envia nada, y el nombre que se ve arriba es el que tenga configurado ese
 * cliente — por eso los mails salian como "emunastor" en vez de Fulbito.
 *
 * El envio de verdad lo hace el servidor por SMTP de Gmail, y ahi el `From` lo
 * controla este codigo. Este archivo es logica pura (sin `nodemailer`, sin red,
 * sin variables de entorno leidas directamente) para poder testearlo sin
 * credenciales.
 */

/** El nombre que ve el destinatario. Es lo unico que el usuario final nota. */
export const fulbitoEmailFromName = "Fulbito Arena";

/** El buzon desde el que sale Fulbito. No es un secreto: es publico. */
export const fulbitoEmailDefaultUser = "fulbitoarena@gmail.com";

/** Cuantos mails por respuesta: Gmail corta la conexion si se le manda de golpe. */
export const emailBatchSize = 20;

/** Tope de lotes por click, para no pasar el tiempo maximo de la funcion. */
export const emailMaxBatchesPerRequest = 3;

export type EmailDeliveryConfig = {
  user: string;
  password: string;
};

export type EmailDeliveryDiagnostic = {
  configured: boolean;
  from: string;
  user: string;
  missing: string[];
};

/**
 * Las credenciales son de servidor: nunca `NEXT_PUBLIC_`. El sufijo publico
 * empaqueta el valor en el bundle del navegador y cualquiera podria leer la
 * contraseña de aplicacion de Gmail.
 */
export function resolveEmailDeliveryConfig(env: Record<string, string | undefined>): EmailDeliveryConfig | null {
  const user = (env.GMAIL_USER || fulbitoEmailDefaultUser).trim();
  // Google muestra la contraseña de aplicacion en cuatro bloques ("abcd efgh
  // ijkl mnop"). Si viene pegada con espacios hay que sacarlos o el AUTH falla.
  const password = (env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
  if (!user || !password) return null;
  return { user, password };
}

/** Estado del envio, para que el panel pueda decir que falta sin adivinar. */
export function emailDeliveryDiagnostic(env: Record<string, string | undefined>): EmailDeliveryDiagnostic {
  const user = (env.GMAIL_USER || fulbitoEmailDefaultUser).trim() || fulbitoEmailDefaultUser;
  const password = (env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
  const missing: string[] = [];
  if (!(env.GMAIL_USER || "").trim()) missing.push("GMAIL_USER (opcional: si falta se usa " + fulbitoEmailDefaultUser + ")");
  if (!password) missing.push("GMAIL_APP_PASSWORD");
  return {
    configured: Boolean(password),
    from: buildEmailFromHeader(user),
    user,
    missing
  };
}

/**
 * El destinatario tiene que ver exactamente `"Fulbito Arena" <fulbitoarena@gmail.com>`.
 * Gmail reescribe el remitente si no coincide con la cuenta autenticada, asi que
 * el nombre va entre comillas y la direccion es la que se autentico.
 */
export function buildEmailFromHeader(user: string) {
  return `${fulbitoEmailFromName} <${user}>`;
}

/** Todo lo que se le responda a Fulbito va al mismo buzon. */
export function buildEmailReplyTo(user: string) {
  return `${fulbitoEmailFromName} <${user}>`;
}

export function escapeEmailHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Un mail solo de texto se ve pobre en el celular, que es donde se lee esto.
 * Se convierte el texto plano en parrafos, con la marca Fulbito arriba y abajo.
 * Se escapa el HTML: el cuerpo lo escribe el admin y no queremos inyeccion.
 */
export function buildEmailHtml(body: string, options?: { preheader?: string }) {
  const paragraphs = body
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p style="margin:0 0 14px;">${escapeEmailHtml(block).replace(/\n/g, "<br />")}</p>`)
    .join("");

  const preheader = options?.preheader ? escapeEmailHtml(options.preheader) : "";

  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeEmailHtml(fulbitoEmailFromName)}</title>
  </head>
  <body style="margin:0;padding:0;background:#0b1114;">
    ${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${preheader}</div>` : ""}
    <div style="max-width:560px;margin:0 auto;padding:24px 18px;">
      <div style="background:#111b1f;border:1px solid #1f2c31;border-radius:18px;padding:22px 20px;">
        <div style="font:600 13px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#3ddc97;margin-bottom:16px;">${escapeEmailHtml(fulbitoEmailFromName)}</div>
        <div style="font:400 16px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#e7f0ee;">${paragraphs}</div>
      </div>
      <p style="font:400 12px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#5e7378;margin:14px 2px 0;">Te escribimos porque tenes cuenta en ${escapeEmailHtml(fulbitoEmailFromName)}. Respondé este mail y lo leemos.</p>
    </div>
  </body>
</html>`;
}

/**
 * Los errores de SMTP vienen en ingles y con codigos. Traducirlos importa: si el
 * admin ve "Invalid login: 535-5.7.8" no sabe que hacer; si ve "la contraseña de
 * aplicacion vencio" si.
 */
export function readableSmtpError(error: unknown) {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "Error desconocido al enviar.";
  const code = typeof (error as { code?: unknown } | null)?.code === "string" ? String((error as { code?: string }).code) : "";
  const text = `${code} ${raw}`;

  if (/EAUTH|535|534-5\.7\.9|Invalid login|Username and Password not accepted/i.test(text)) {
    return "Gmail rechazo la contraseña. Genera una nueva contraseña de aplicacion (16 letras) y actualiza GMAIL_APP_PASSWORD en Vercel. Ojo: la cuenta necesita verificacion en dos pasos activada y la clave vieja se revoca al cambiarla.";
  }
  if (/ECONNECTION|ETIMEDOUT|ESOCKET|ENOTFOUND|Greeting never received/i.test(text)) {
    return "No pudimos conectar con Gmail (smtp.gmail.com:465). Revisa la conexion del servidor y vuelve a intentar.";
  }
  if (/EENVELOPE|550|553|Recipient address rejected/i.test(text)) {
    return "Gmail rechazo el destinatario. Puede ser una direccion inexistente o un rebote previo. Corregi el email de esa persona y reintenta.";
  }
  if (/454|421|Too many login attempts|rate limit|Daily user sending limit/i.test(text)) {
    return "Gmail limitó el envio por ahora (cuentas gratuitas tienen tope diario). Espera un rato y segui con el resto: los que quedan en pendiente se reenvian solos al reintentar.";
  }
  return raw.slice(0, 300);
}

/** Un email valido o nada: evita que un dato sucio rompa el lote entero. */
export function isSendableEmail(value: string) {
  const email = (value || "").trim();
  if (!email || email.length > 254) return false;
  if (/[\s,;]/.test(email)) return false;
  return /^[^@]+@[^@.]+(\.[^@.]+)+$/.test(email);
}

/**
 * Los mensajes guardados por el panel se llaman `pending`. Este tipo mantiene el
 * nombre corto para que la ruta de API sea legible.
 */
export type PendingEmailMessage = {
  id: string;
  campaign_id: string;
  email: string;
  display_name: string | null;
  subject: string;
  body: string;
};
