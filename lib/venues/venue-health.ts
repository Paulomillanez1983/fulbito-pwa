import type { AccountEntitlement, ArenaVenue, PaymentRequest } from "@/lib/types";
import { primaryVenuePrice, venueSurfacesFromStored } from "@/lib/venue-options";

export type VenueHealthTone = "good" | "warning" | "danger";

export type VenueHealthCheck = {
  id: string;
  label: string;
  detail: string;
  done: boolean;
  action: string;
  tone: VenueHealthTone;
};

export type VenueHealth = {
  score: number;
  completed: number;
  total: number;
  proActive: boolean;
  proPending: boolean;
  proExpired: boolean;
  checks: VenueHealthCheck[];
};

function hasUsableText(value?: string | null) {
  return Boolean(String(value || "").trim());
}

export function isVenueProActive(venue: ArenaVenue, entitlements: AccountEntitlement[], now = Date.now()) {
  return entitlements.some((entitlement) => {
    if (entitlement.plan_code !== "featured_venue") return false;
    if (entitlement.target_type !== "venue") return false;
    if (entitlement.target_id !== venue.id) return false;
    if (!entitlement.expires_at) return true;
    const expiresAt = new Date(entitlement.expires_at).getTime();
    return Number.isFinite(expiresAt) && expiresAt > now;
  });
}

export function isVenueProExpired(venue: ArenaVenue, entitlements: AccountEntitlement[], now = Date.now()) {
  return entitlements.some((entitlement) => {
    if (entitlement.plan_code !== "featured_venue") return false;
    if (entitlement.target_type !== "venue") return false;
    if (entitlement.target_id !== venue.id) return false;
    if (!entitlement.expires_at) return false;
    const expiresAt = new Date(entitlement.expires_at).getTime();
    return Number.isFinite(expiresAt) && expiresAt <= now;
  });
}

export function latestVenueRequest(venue: ArenaVenue, requests: PaymentRequest[]) {
  return requests
    .filter((request) => request.plan_code === "featured_venue" && request.target_type === "venue" && request.target_id === venue.id)
    .sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime())[0] ?? null;
}

export function hasVenueProPending(venue: ArenaVenue, requests: PaymentRequest[]) {
  const latest = latestVenueRequest(venue, requests);
  return latest?.status === "checkout_pending" || latest?.status === "pending_review";
}

export function venueHasMedia(venue: ArenaVenue) {
  return Boolean(venue.hero_url || venue.card_url || venue.cover_url || venue.logo_url || venue.marker_url || venue.gallery_urls?.length);
}

export function venueHasPrices(venue: ArenaVenue) {
  const modes = venueSurfacesFromStored(venue.field_modes, venue.surface);
  const price = primaryVenuePrice(venue.format_prices ?? {}, modes);
  return price > 0 || Number(venue.price_per_hour || 0) > 0;
}

export function getVenueHealth(venue: ArenaVenue, entitlements: AccountEntitlement[], requests: PaymentRequest[], now = Date.now()): VenueHealth {
  const proActive = isVenueProActive(venue, entitlements, now);
  const proPending = hasVenueProPending(venue, requests);
  const proExpired = isVenueProExpired(venue, entitlements, now);
  const hasPhone = hasUsableText(venue.phone) || hasUsableText(venue.phone_national);
  const checks: VenueHealthCheck[] = [
    {
      id: "identity",
      label: "Nombre y barrio",
      detail: "La ficha se entiende rapido cuando el nombre y la zona estan claros.",
      done: hasUsableText(venue.name) && hasUsableText(venue.neighborhood),
      action: "Completar perfil",
      tone: "danger"
    },
    {
      id: "contact",
      label: "WhatsApp visible",
      detail: "El usuario puede consultar disponibilidad sin intermediarios.",
      done: hasPhone,
      action: "Agregar WhatsApp",
      tone: "danger"
    },
    {
      id: "maps",
      label: "Google Maps",
      detail: "Fulbito valida la sede y el jugador llega sin pedir direccion.",
      done: hasUsableText(venue.google_maps_url),
      action: "Pegar link de Maps",
      tone: "warning"
    },
    {
      id: "address",
      label: "Direccion",
      detail: "Ayuda a comparar sedes y evita chats innecesarios.",
      done: hasUsableText(venue.address),
      action: "Agregar direccion",
      tone: "warning"
    },
    {
      id: "prices",
      label: "Formatos y precios",
      detail: "5, 7 u 11 con precio visible reducen dudas antes del contacto.",
      done: venueHasPrices(venue),
      action: "Cargar precios",
      tone: "danger"
    },
    {
      id: "hours",
      label: "Horarios",
      detail: "El duenio evita preguntas repetidas por disponibilidad basica.",
      done: hasUsableText(venue.open_hours),
      action: "Agregar horarios",
      tone: "warning"
    },
    {
      id: "media",
      label: "Foto principal",
      detail: "La foto mejora confianza y conversion en mobile.",
      done: venueHasMedia(venue),
      action: "Subir foto",
      tone: "warning"
    },
    {
      id: "pro",
      label: "Cancha Pro",
      detail: "Destacado en mapa, ficha partner y contacto con mayor visibilidad.",
      done: proActive,
      action: proPending ? "Pago en proceso" : proExpired ? "Renovar Pro" : "Activar Pro",
      tone: proPending ? "warning" : "good"
    }
  ];
  const completed = checks.filter((check) => check.done).length;
  return {
    score: Math.round((completed / checks.length) * 100),
    completed,
    total: checks.length,
    proActive,
    proPending,
    proExpired,
    checks
  };
}
