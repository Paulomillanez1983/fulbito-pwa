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

/**
 * El orden del directorio de canchas cuando hay ubicacion.
 *
 * EL DEFECTO QUE ESTO ARREGLA, Y ERA GRAVE
 *
 * El filtro era:
 *
 *     .filter((item) => item.distance <= 50 || item.venue.owner_id === user?.id)
 *
 * Y una cancha SIN COORDENADAS no tiene distancia calculable, asi que quedaba afuera. O sea: apenas
 * el visitante activaba su ubicacion —que es justo lo que la pantalla le pide hacer— desaparecian del
 * directorio TODAS las canchas que todavia no habian cargado su ubicacion. Con 4 canchas cargadas y 1
 * sola con coordenadas, el directorio mostraba 1. Y en el lanzamiento la mayoria no va a tener
 * coordenadas el primer dia, asi que el filtro escondia la oferta justo cuando mas falta hacia
 * mostrarla.
 *
 * Esconder una cancha por no saber donde queda es castigar al que todavia no completo el dato.
 *
 * QUE HACE AHORA
 *
 *  - Una cancha sin coordenadas NO se descarta: se va AL FINAL. Primero lo que se puede ubicar cerca,
 *    despues lo que existe pero no sabemos donde queda.
 *  - El dueño siempre ve la suya, este donde este.
 *
 * La idea que ordena esto: LA LISTA ES LA VERDAD, EL MAPA MUESTRA LO QUE PUEDE. El mapa ya sabe contar
 * y avisar las canchas que no puede ubicar; la lista no tiene por que fingir que no existen.
 *
 * Vive en este modulo y no en uno nuevo para seguir siendo UNA sola fuente: aca estan `distanceKm` y
 * `hasVenueCoordinates`, que son las piezas de las que sale este orden.
 */

/** El radio que la pantalla anuncia: "hasta 50 km". Si cambia uno, tiene que cambiar el otro. */
export const RADIO_CERCANIA_KM = 50;

export function canchasPorCercania(
  venues: ArenaVenue[],
  location: VenueGeoPoint | null,
  userId?: string
): ArenaVenue[] {
  /* Sin ubicacion no hay nada que ordenar: se muestran todas. */
  if (!location) return venues;

  return venues
    .map((venue) => ({
      distance: hasVenueCoordinates(venue) ? distanceKm(location, venue) : Number.POSITIVE_INFINITY,
      venue
    }))
    /* `!Number.isFinite` deja pasar justamente a las que no tienen coordenadas: no es que esten lejos,
       es que no sabemos donde estan, y eso no es motivo para esconderlas. */
    .filter(
      (item) =>
        item.distance <= RADIO_CERCANIA_KM ||
        !Number.isFinite(item.distance) ||
        item.venue.owner_id === userId
    )
    /* `Infinity` ordena al final solo: las ubicables quedan primero, de mas cerca a mas lejos. */
    .sort((a, b) => a.distance - b.distance)
    .map((item) => item.venue);
}
