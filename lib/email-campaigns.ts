/**
 * Generador de emails del admin.
 *
 * Los segmentos se calculan en el servidor (roles + beneficios vigentes) y el
 * envio queda desacoplado: hoy se generan los mensajes listos para mandar, y
 * conectar un proveedor despues es leer los `pending` de email_campaign_messages.
 */

export const emailAudiences = [
  { id: "todos", label: "Todos con email", description: "Toda cuenta registrada que tenga email disponible." },
  { id: "jugadores", label: "Jugadores y capitanes", description: "Cuentas con rol de jugador o capitan." },
  { id: "organizadores", label: "Organizadores", description: "Cuentas que organizan torneos." },
  { id: "canchas_pro", label: "Cancha PRO activa", description: "Sedes con Cancha PRO vigente." },
  { id: "professor_pro", label: "Professor PRO activo", description: "Profesores con Professor PRO vigente." },
  { id: "sin_beneficio", label: "Sin plan activo", description: "Cuentas sin ningun beneficio PRO: el mejor publico para una promo." }
] as const;

export type EmailAudienceId = (typeof emailAudiences)[number]["id"];

export type EmailRecipient = {
  user_id: string;
  email: string;
  display_name: string;
  audiences: string[];
};

export type EmailTemplate = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  subject: string;
  body: string;
};

export type EmailCampaign = {
  id: string;
  name: string;
  template_slug: string | null;
  subject: string;
  body: string;
  audience: string;
  status: string;
  recipient_count: number;
  notify_in_app: boolean;
  notified_count: number;
  created_at: string;
  sent_at: string | null;
};

export type EmailCampaignMessage = {
  id: string;
  campaign_id: string;
  email: string;
  display_name: string | null;
  subject: string;
  body: string;
  status: string;
  /** Motivo en castellano cuando el envio falla: lo escribe el servidor. */
  error?: string | null;
  sent_at?: string | null;
};

export function audienceLabel(id: string) {
  return emailAudiences.find((audience) => audience.id === id)?.label ?? id;
}

/**
 * A donde lleva el aviso dentro de la app segun el segmento. Se usa como
 * `action_url` de la notificacion, asi el aviso abre la pantalla que importa.
 */
export function audienceActionUrl(audience: string) {
  if (audience === "canchas_pro") return "/app?start=venues";
  if (audience === "professor_pro") return "/app?start=professors";
  if (audience === "organizadores") return "/app?tab=league";
  return "/app";
}

/**
 * Las notificaciones se leen en una lista corta, asi que el aviso lleva un
 * resumen y no el cuerpo entero del mail.
 */
export function notificationSummary(body: string, limit = 180) {
  const flat = body.replace(/\s+/g, " ").trim();
  if (flat.length <= limit) return flat;
  return `${flat.slice(0, limit - 1).trimEnd()}…`;
}

/** Reemplaza `{{nombre}}` y compañia por los datos de cada persona. */
export function renderEmailText(text: string, variables: Record<string, string>) {
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (match, key: string) => variables[key.toLowerCase()] ?? match);
}

export function recipientVariables(recipient: Pick<EmailRecipient, "display_name" | "email">) {
  const name = (recipient.display_name || "").trim();
  return {
    nombre: name || "jugador",
    email: recipient.email,
    // Se usa para saludar sin inventar un nombre cuando la cuenta no lo tiene.
    saludo: name || "jugador"
  };
}

export function recipientsForAudience(recipients: EmailRecipient[], audience: string) {
  if (audience === "todos") return recipients;
  return recipients.filter((recipient) => recipient.audiences.includes(audience));
}

export function audienceCounts(recipients: EmailRecipient[]) {
  const counts: Record<string, number> = {};
  for (const audience of emailAudiences) {
    counts[audience.id] = recipientsForAudience(recipients, audience.id).length;
  }
  return counts;
}

/** Deja el mensaje listo para abrir en el cliente de correo del admin. */
export function buildMailtoUrl(message: { email: string; subject: string; body: string }) {
  return `mailto:${message.email}?subject=${encodeURIComponent(message.subject)}&body=${encodeURIComponent(message.body)}`;
}

/** CSV para importar en cualquier herramienta de envio. */
export function messagesToCsv(messages: Array<{ email: string; display_name: string | null; subject: string; body: string }>) {
  const escape = (value: string) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const rows = [["email", "nombre", "asunto", "cuerpo"].map(escape).join(",")];
  for (const message of messages) {
    rows.push([message.email, message.display_name ?? "", message.subject, message.body].map(escape).join(","));
  }
  return rows.join("\r\n");
}

export function isActiveEntitlement(entitlement: { expires_at: string | null }) {
  return !entitlement.expires_at || new Date(entitlement.expires_at).getTime() >= Date.now();
}

/**
 * Arma el publico a partir de roles y beneficios. Se hace en el servidor para que
 * el panel solo tenga que filtrar y mostrar numeros.
 */
export function buildEmailRecipients({
  emails,
  entitlements,
  profiles,
  roles
}: {
  emails: Array<{ user_id: string; email: string }>;
  entitlements: Array<{ owner_id: string; plan_code: string; expires_at: string | null }>;
  profiles: Array<{ id: string; display_name: string }>;
  roles: Array<{ user_id: string; role: string }>;
}): EmailRecipient[] {
  const nameById = new Map(profiles.map((profile) => [profile.id, profile.display_name]));
  const rolesById = new Map<string, Set<string>>();
  for (const item of roles) {
    if (!rolesById.has(item.user_id)) rolesById.set(item.user_id, new Set());
    rolesById.get(item.user_id)?.add(item.role);
  }
  const activePlansById = new Map<string, Set<string>>();
  for (const entitlement of entitlements) {
    if (!isActiveEntitlement(entitlement)) continue;
    if (!activePlansById.has(entitlement.owner_id)) activePlansById.set(entitlement.owner_id, new Set());
    activePlansById.get(entitlement.owner_id)?.add(entitlement.plan_code);
  }

  return emails
    .filter((row) => Boolean(row.email))
    .map((row) => {
      const userRoles = rolesById.get(row.user_id) ?? new Set<string>();
      const plans = activePlansById.get(row.user_id) ?? new Set<string>();
      const audiences: string[] = [];
      if (userRoles.has("player") || userRoles.has("captain")) audiences.push("jugadores");
      if (userRoles.has("organizer")) audiences.push("organizadores");
      if (plans.has("featured_venue")) audiences.push("canchas_pro");
      if (plans.has("professor_pro")) audiences.push("professor_pro");
      if (plans.size === 0) audiences.push("sin_beneficio");
      return {
        user_id: row.user_id,
        email: row.email,
        display_name: nameById.get(row.user_id) ?? "Jugador Fulbito",
        audiences
      };
    })
    .sort((a, b) => a.display_name.localeCompare(b.display_name));
}
