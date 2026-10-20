import type { ArenaVenue } from "@/lib/types";
import { primaryVenuePrice, venueSurfacesFromStored } from "@/lib/venue-options";

export type VenueGeoPoint = {
  latitude: number;
  longitude: number;
};

export function venueMoney(value: number) {
  return `$ ${Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

/*
  LA DURACION DEL TURNO ES PARTE DEL PRECIO (20/10/2026).

  La tarjeta decisia "por hora" y el turnero ya vende bloques de 60 o 90 minutos segun el
  formato. Con futbol 7 a $ 11.000, "$ 11.000 por hora" y un turno de 90 minutos son dos
  afirmaciones distintas en la misma pantalla. La tabla vive aca, en un solo lugar, y la
  usan la tarjeta, la ficha publica y la grilla de horarios.
*/
export const VENUE_FORMAT_MINUTES: Record<string, number> = {
  "5v5": 60,
  "7v7": 90,
  "11v11": 90,
  futsal: 60
};

export function venueFormatMinutes(mode: string, slotMinutes?: number | null) {
  return VENUE_FORMAT_MINUTES[mode] ?? slotMinutes ?? 60;
}

/** "1 h" / "1 h 30" — como se dice en la cancha, no como se escribe en un sistema. */
export function venueMinutesLabel(minutos: number) {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  if (!horas) return `${resto} min`;
  return resto ? `${horas} h ${resto}` : `${horas} h`;
}

/**
 * Las filas de la pizarra de precios: una por formato, con su duracion real.
 *
 * Se devuelven TAMBIEN los formatos sin precio, con `hasPrice: false`. Esconderlos era
 * peor: el jugador leia "5 vs 5 y 7 vs 7" y creia que no habia futbol 11.
 */
/*
  UNA FOTO DE CANCHA NO ES UNA FOTO DE ESCRITORIO (20/10/2026).

  Las fotos ya se suben en WebP —eso esta bien resuelto—, pero se servian a resolucion completa:
  medido en la ficha de Villa Allende, 214 KB + 189 KB + 106 KB para una pantalla de 412 px. En un
  telefono en la calle eso es medio segundo de espera por foto, y la foto grande es justo la que
  decide si alguien sigue leyendo.

  Supabase Storage puede entregar la misma imagen redimensionada en el origen: se cambia
  `/storage/v1/object/public/` por `/storage/v1/render/image/public/` y se pide `width`. Verificado
  contra el proyecto real: la portada de 214 KB baja a 137 KB en 800 px.

  La funcion devuelve `src` y `srcSet` para que el navegador elija. Si la direccion no es de
  Supabase (un logo externo, un data URL), se devuelve tal cual: no se reescribe lo que no se entiende.
*/
export function venueImageSet(url?: string | null, ancho = 800) {
  if (!url) return null;
  if (!url.includes("/storage/v1/object/public/")) return { src: url, srcSet: undefined };

  const base = url.replace("/storage/v1/object/public/", "/storage/v1/render/image/public/");
  const separador = base.includes("?") ? "&" : "?";
  const variante = (ancho: number) => `${base}${separador}width=${ancho}&quality=72`;

  return {
    src: variante(ancho),
    srcSet: [480, 800, 1200].map((w) => `${variante(w)} ${w}w`).join(", ")
  };
}

export function venuePriceRows(venue: ArenaVenue) {
  const modes = venueSurfacesFromStored(venue.field_modes, venue.surface);
  const prices = venue.format_prices ?? {};
  return modes.map((mode) => {
    const precio = Number(prices[mode] || 0);
    return {
      mode,
      label: mode.replace("v", " vs "),
      minutos: venueFormatMinutes(mode, venue.slot_minutes),
      precio,
      hasPrice: precio > 0
    };
  });
}

export function venuePriceSummary(venue: ArenaVenue) {
  const rows = venuePriceRows(venue);
  /* Todos los formatos que la cancha ofrece, tengan precio o no. Un formato sin precio se
     dice "a consultar" y no queda como una etiqueta suelta que parece un error de carga. */
  if (rows.length) {
    return rows
      .map((row) => (row.hasPrice ? `${row.label} ${venueMoney(row.precio)}` : `${row.label} a consultar`))
      .join(" / ");
  }
  const modes = venueSurfacesFromStored(venue.field_modes, venue.surface);
  const prices = venue.format_prices ?? {};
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

/*
  LA DIRECCION MANDA SOBRE LAS COORDENADAS (18/10/2026).

  Antes, si la cancha tenia coordenadas, el enlace se armaba con ellas. Parece lo mas preciso, y es
  al reves cuando el dato esta mal: medido en la ficha publica de una cancha de Villa Allende, "Ver
  en Maps" abria -34.598781, -58.387175, que es el centro de Buenos Aires. La cancha se habia creado
  cuando el mapa todavia arrancaba en CABA, asi que quedo con esas coordenadas y el enlace mandaba a
  otra provincia.

  El domicilio escrito es el dato que la persona tipeo y el que Google puede interpretar con la
  ciudad incluida. Se usa primero. Las coordenadas quedan como respaldo para cuando no hay domicilio.
*/
export function venueMapsUrl(venue?: ArenaVenue | null) {
  if (!venue) return "";
  const direccion = [venue.address, venue.neighborhood, "Argentina"].filter(Boolean).join(", ");
  if (venue.address && direccion.length > 8) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(direccion)}`;
  }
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

/*
  RESERVAR NO ES CONSULTAR (19/10/2026).

  El mensaje de siempre pedia "disponibilidad, precio y horarios" — una consulta. Cuando alguien
  toca un boton que dice Reservar, ya decidio: lo que necesita es decir que quiere el turno y que
  le respondan con los horarios libres. Que el texto diga lo mismo que el boton es lo que hace que
  la cancha conteste rapido y no vuelva a preguntar lo que ya esta en la ficha.
*/
export function venueBookingWhatsappUrl(venue?: ArenaVenue | null) {
  const baseUrl = venueWhatsappUrl(venue?.phone);
  if (!baseUrl || !venue) return "";
  const text = `Hola, quiero reservar un turno en ${venue.name} (Fulbito Arena). ¿Que horarios tenes libres?`;
  return `${baseUrl}?text=${encodeURIComponent(text)}`;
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

/**
 * EL PRECIO POR JUGADOR, QUE ES COMO LA GENTE PIENSA EL PRECIO.
 *
 * "38.000 la hora" es un numero grande y abstracto. "≈ 3.800 por jugador" es el mismo numero, pero del
 * tamaño de una gaseosa, y es exactamente como se reparte en la vida real: el que junta la cancha
 * divide entre los que van.
 *
 * La investigacion de presentacion de precios es clara en que el MISMO numero se percibe distinto
 * segun como se enmarque, y que el marco util es el que coincide con la decision real. Aca la decision
 * real es "cuanto me sale a mi", no "cuanto sale la cancha".
 *
 * SE CALCULA SOLO CUANDO ES HONESTO:
 *
 *  - Hace falta saber el formato (es lo que define cuantos juegan por lado).
 *  - Se usa el precio MAS BAJO de los formatos cargados: es el que hace que la persona entre, y los
 *    demas quedan a la vista en la ficha.
 *
 * Sin formato no hay division que hacer, asi que devuelve null y la ficha no muestra nada — es mejor no
 * dar el dato que inventar un promedio con el que nadie se va a encontrar.
 */
const JUGADORES_POR_FORMATO: Record<string, number> = {
  "5v5": 10,
  "7v7": 14,
  "11v11": 22
};

export function venuePricePerPlayer(venue: ArenaVenue) {
  const formatos = venueSurfacesFromStored(venue.field_modes, venue.surface);
  const jugadores = formatos.map((formato) => JUGADORES_POR_FORMATO[formato] ?? 0).filter((n) => n > 0);
  const precio = Number(venue.price_per_hour ?? 0);
  if (!jugadores.length || !Number.isFinite(precio) || precio <= 0) return null;

  /* Con varios formatos se toma el de menos jugadores para el calculo: es el caso mas caro por cabeza,
     asi el numero nunca promete menos de lo que va a salir. */
  const porJugador = Math.round(precio / Math.min(...jugadores));
  if (porJugador <= 0) return null;

  return {
    jugadores: Math.min(...jugadores),
    monto: venueMoney(porJugador)
  };
}
