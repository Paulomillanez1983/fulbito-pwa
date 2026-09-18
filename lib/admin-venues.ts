import type { AccountEntitlement, ArenaVenue, PaymentRequest } from "@/lib/types";

export type AdminProfile = {
  id: string;
  display_name: string;
  avatar_url: string | null;
};

export type AdminVenue = ArenaVenue & {
  created_at?: string;
  updated_at?: string;
};

export type VenueFilter = "all" | "free" | "pro" | "pending";

export function isActiveVenueEntitlement(entitlement: AccountEntitlement) {
  return !entitlement.expires_at || new Date(entitlement.expires_at).getTime() >= Date.now();
}

/**
 * Formato de fecha unico del panel admin. Antes vivia solo aca con nombre de
 * canchas; al sumar profesores se generaliza para que todo el admin muestre la
 * misma fecha para el mismo dia.
 */
export function formatAdminDate(value?: string | null) {
  if (!value) return "Sin fecha";
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Sin fecha";
  const date = new Date(timestamp - 3 * 60 * 60 * 1000);
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = months[date.getUTCMonth()] ?? "mes";
  const year = date.getUTCFullYear();
  return `${day}-${month}-${year}`;
}

export function formatAdminVenueDate(value?: string | null) {
  return formatAdminDate(value);
}

export function venueRequestMetaText(request: PaymentRequest) {
  const freeMonths = Number(request.metadata?.free_months || 0);
  const renewalDiscount = Number(request.metadata?.renewal_discount_percent || 0);
  const promotionBadge = typeof request.metadata?.promotion_badge === "string" ? request.metadata.promotion_badge : "";
  const renewalEndsAt = typeof request.metadata?.renewal_discount_ends_at === "string" ? request.metadata.renewal_discount_ends_at : null;
  return [
    promotionBadge,
    freeMonths > 0 ? `${freeMonths} meses bonificados` : "",
    renewalDiscount > 0 ? `${renewalDiscount}% OFF posterior${renewalEndsAt ? ` hasta ${formatAdminVenueDate(renewalEndsAt)}` : ""}` : ""
  ].filter(Boolean).join(" / ");
}

export function venueRequestGoogleMapsUrl(request: PaymentRequest, venue?: AdminVenue | null) {
  const metadataUrl = typeof request.metadata?.google_maps_url === "string" ? request.metadata.google_maps_url : "";
  return metadataUrl || venue?.google_maps_url || "";
}

export function adminVenueOwnerLabel(profile?: AdminProfile | null) {
  return profile?.display_name || "Usuario Fulbito";
}
