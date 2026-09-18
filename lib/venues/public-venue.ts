import type { ArenaVenue } from "@/lib/types";
import { primaryVenuePrice, venueSurfacesFromStored } from "@/lib/venue-options";

export type VenueGeoPoint = {
  latitude: number;
  longitude: number;
};

export function venueMoney(value: number) {
  return `$ ${Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

export function venuePriceSummary(venue: ArenaVenue) {
  const modes = venueSurfacesFromStored(venue.field_modes, venue.surface);
  const prices = venue.format_prices ?? {};
  const pricedModes = modes
    .map((mode) => {
      const value = Number(prices[mode] || 0);
      return value > 0 ? `${mode.replace("v", " vs ")} ${venueMoney(value)}` : null;
    })
    .filter(Boolean);
  if (pricedModes.length) return pricedModes.join(" / ");
  const fallbackPrice = primaryVenuePrice(prices, modes) || venue.price_per_hour || 0;
  return fallbackPrice > 0 ? venueMoney(fallbackPrice) : "Consultar";
}

export function hasVenueCoordinates(venue: ArenaVenue) {
  return typeof venue.latitude === "number" && typeof venue.longitude === "number";
}

export function distanceKm(from: VenueGeoPoint, venue: ArenaVenue) {
  if (!hasVenueCoordinates(venue)) return Number.POSITIVE_INFINITY;
  const earthRadius = 6371;
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad((venue.latitude ?? 0) - from.latitude);
  const dLon = toRad((venue.longitude ?? 0) - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.latitude)) * Math.cos(toRad(venue.latitude ?? 0)) * Math.sin(dLon / 2) ** 2;
  return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function venueWhatsappUrl(phone?: string | null) {
  const digits = phone?.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}` : "";
}

export function venueMapsUrl(venue?: ArenaVenue | null) {
  if (!venue) return "";
  if (typeof venue.latitude === "number" && typeof venue.longitude === "number") {
    return `https://www.google.com/maps/dir/?api=1&destination=${venue.latitude},${venue.longitude}`;
  }
  const query = [venue.name, venue.address, venue.neighborhood].filter(Boolean).join(", ");
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : "";
}

export function venueHeroImage(venue: ArenaVenue) {
  return venue.hero_url || venue.cover_url || venue.gallery_urls?.[0] || venue.card_url || venue.logo_url || "";
}

export function venueGallery(venue: ArenaVenue) {
  const gallery = venue.gallery_urls?.filter(Boolean) ?? [];
  if (gallery.length) return gallery.slice(0, 5);
  const fallback = venueHeroImage(venue);
  return fallback ? [fallback] : [];
}

export function venueCardImage(venue: ArenaVenue) {
  return venue.card_url || venue.logo_url || venue.cover_url || venue.gallery_urls?.[0] || "";
}

export function venueLogoImage(venue: ArenaVenue) {
  return venue.logo_url || venue.marker_url || venue.card_url || venue.cover_url || venue.gallery_urls?.[0] || "";
}

export function venueIsPro(venue: ArenaVenue) {
  return Boolean(venueGallery(venue).length || venue.price_per_hour > 0 || ["verified", "pending_pro"].includes(venue.status));
}

export function venueAddressLine(venue: ArenaVenue) {
  return [venue.address, venue.neighborhood].filter(Boolean).join(" / ") || "Domicilio pendiente";
}

export function venuePhoneLabel(venue: ArenaVenue) {
  return venue.phone?.replace(/\s+/g, " ").trim() || "WhatsApp a cargar";
}

export function venueModePriceItems(venue: ArenaVenue) {
  const modes = venueSurfacesFromStored(venue.field_modes, venue.surface);
  const prices = venue.format_prices ?? {};
  return modes.map((mode) => {
    const value = Number(prices[mode] || 0);
    return {
      label: mode.replace("v", " vs "),
      mode,
      price: value > 0 ? venueMoney(value) : venue.price_per_hour > 0 ? venueMoney(venue.price_per_hour) : "Consultar"
    };
  });
}

export function venueReservationWhatsappUrl(venue?: ArenaVenue | null) {
  const baseUrl = venueWhatsappUrl(venue?.phone);
  if (!baseUrl || !venue) return "";
  const text = `Hola, vi ${venue.name} en Fulbito Arena. Queria consultar disponibilidad, precio y horarios para jugar un amistoso.`;
  return `${baseUrl}?text=${encodeURIComponent(text)}`;
}
