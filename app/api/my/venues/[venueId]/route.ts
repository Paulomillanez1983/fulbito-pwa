import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { normalizarAmenities } from "@/lib/venue-amenities";
import type { FieldMode } from "@/lib/types";
import {
  composeInternationalPhone,
  getPhoneCountry,
  normalizePhoneNational,
  normalizeVenueSurfaces,
  primaryVenuePrice,
  type VenueSurfaceValue
} from "@/lib/venue-options";

type VenueUpdateBody = {
  name?: unknown;
  neighborhood?: unknown;
  address?: unknown;
  phoneCountryIso?: unknown;
  phoneNational?: unknown;
  googleMapsUrl?: unknown;
  amenities?: unknown;
  galleryUrls?: unknown;
  coverUrl?: unknown;
  cardUrl?: unknown;
  heroUrl?: unknown;
  openHours?: unknown;
  fieldModes?: unknown;
  formatPrices?: unknown;
  latitude?: unknown;
  longitude?: unknown;
};

/*
 * EL PIN, Y LA DIFERENCIA ENTRE NO MANDARLO Y MANDARLO VACIO.
 *
 * Devuelve `{}` cuando el cuerpo no trae el pin: asi un guardado de precios NO borra la ubicacion que ya
 * estaba. Devuelve las dos claves —con valor o con `null`— solo cuando el cuerpo SI habla del pin, y
 * valida el rango real del planeta: una latitud de 300 es un error de tipeo, no una cancha.
 *
 * `(0, 0)` se rechaza: es un punto en el atlantico, y es lo que aparece cuando alguien manda un campo
 * vacio convertido a numero. Es preferible "sin pin" —que el dueño ve y puede arreglar— que un pin en el
 * medio del mar, que parece un dato.
 */
function readCoordinates(latitude: unknown, longitude: unknown) {
  if (latitude === undefined && longitude === undefined) return {};
  const lat = Number(latitude);
  const lng = Number(longitude);
  const validas = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  return validas && (lat !== 0 || lng !== 0) ? { latitude: lat, longitude: lng } : { latitude: null, longitude: null };
}

function asText(value: unknown, maxLength: number) {
  const text = typeof value === "string" ? value.trim() : "";
  return text.length > maxLength ? text.slice(0, maxLength) : text;
}

function nullableText(value: unknown, maxLength: number) {
  const text = asText(value, maxLength);
  return text || null;
}

function isAllowedMapsUrl(value: string | null) {
  if (!value) return true;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    const host = url.hostname.toLowerCase();
    return host.includes("google.") || host === "maps.app.goo.gl" || host === "goo.gl";
  } catch {
    return false;
  }
}

function readModes(value: unknown) {
  if (!Array.isArray(value)) return ["5v5" as VenueSurfaceValue];
  return normalizeVenueSurfaces(value);
}

function readPrices(value: unknown, modes: VenueSurfaceValue[]) {
  const source = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return modes.reduce<Partial<Record<FieldMode, number>>>((prices, mode) => {
    const raw = Number(source[mode] ?? 0);
    prices[mode] = Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0;
    return prices;
  }, {});
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ venueId: string }> }) {
  const { venueId } = await context.params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no configurado." }, { status: 503 });

  const { data: authData, error: authError } = await supabase.auth.getUser();
  const authUser = authData.user;
  if (authError || !authUser) return NextResponse.json({ error: "Sesion requerida." }, { status: 401 });

  let body: VenueUpdateBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON invalido." }, { status: 400 });
  }

  const name = asText(body.name, 80);
  const neighborhood = asText(body.neighborhood, 80);
  if (name.length < 2) return NextResponse.json({ error: "El nombre de la cancha es obligatorio." }, { status: 400 });
  if (neighborhood.length < 2) return NextResponse.json({ error: "El barrio o zona es obligatorio." }, { status: 400 });

  const phoneCountry = getPhoneCountry(typeof body.phoneCountryIso === "string" ? body.phoneCountryIso : "AR");
  const phoneNational = normalizePhoneNational(typeof body.phoneNational === "string" ? body.phoneNational : "");
  const phone = composeInternationalPhone(phoneCountry.iso, phoneNational);
  const googleMapsUrl = nullableText(body.googleMapsUrl, 500);
  if (!isAllowedMapsUrl(googleMapsUrl)) {
    return NextResponse.json({ error: "Usa un link valido de Google Maps." }, { status: 400 });
  }

  const fieldModes = readModes(body.fieldModes);
  const formatPrices = readPrices(body.formatPrices, fieldModes);
  const pricePerHour = primaryVenuePrice(formatPrices, fieldModes);

  const photoUrl = (value: unknown) => {
    if (typeof value !== "string" || !value.trim()) return null;
    try {
      const url = new URL(value);
      if (url.protocol !== "https:") return null;
      // Solo URLs de nuestro storage (Supabase o R2): evita que se guarde una imagen ajena.
      const host = url.hostname.toLowerCase();
      if (!host.endsWith("supabase.co") && !host.endsWith(".r2.dev")) return null;
      return url.toString();
    } catch {
      return null;
    }
  };
  const coverUrl = photoUrl(body.coverUrl);
  const cardUrl = photoUrl(body.cardUrl);
  const heroUrl = photoUrl(body.heroUrl);

  /*
    FOTOS: HASTA 3 Y TRES CAMBIOS POR MES.

    El limite se valida aca, en el servidor, y no en el navegador: si viviera solo en la pantalla,
    cualquiera podria saltearlo llamando a la API. Cada guardado que trae fotos consume un cambio;
    guardar solo el nombre o el precio no consume nada.
  */
  const galeria = Array.isArray(body.galleryUrls)
    ? body.galleryUrls.map(photoUrl).filter((url): url is string => Boolean(url)).slice(0, 3)
    : null;

  let cupo: { mes: string; usados: number; restantes: number } | null = null;

  if (galeria) {
    if (galeria.length === 0) {
      return NextResponse.json({ error: "No se recibio ninguna foto valida." }, { status: 400 });
    }

    const mes = new Date().toISOString().slice(0, 7);
    const { data: actual } = await supabase
      .from("venues")
      .select("photo_quota_month, photo_quota_used")
      .eq("id", venueId)
      .maybeSingle();

    const usados = actual?.photo_quota_month === mes ? (actual.photo_quota_used ?? 0) : 0;

    if (usados >= 3) {
      return NextResponse.json(
        { error: "Ya usaste los 3 cambios de fotos de este mes.", restantes: 0 },
        { status: 429 }
      );
    }

    cupo = { mes, usados: usados + 1, restantes: Math.max(0, 2 - usados) };
  }

  // Servicios declarados: se filtran contra el catalogo, nunca se guarda texto libre.
  const amenities = Array.isArray(body.amenities) ? normalizarAmenities(body.amenities) : null;

  const updatePayload = {
    ...(amenities ? { amenities } : {}),
    ...(galeria && cupo
      ? {
          gallery_urls: galeria,
          cover_url: galeria[0],
          hero_url: galeria[0],
          card_url: galeria[0],
          photo_quota_month: cupo.mes,
          photo_quota_used: cupo.usados
        }
      : {}),
    ...(coverUrl ? { cover_url: coverUrl } : {}),
    ...(cardUrl ? { card_url: cardUrl } : {}),
    ...(heroUrl ? { hero_url: heroUrl } : {}),
    ...readCoordinates(body.latitude, body.longitude),
    address: nullableText(body.address, 180),
    field_modes: fieldModes,
    format_prices: formatPrices,
    google_maps_url: googleMapsUrl,
    name,
    neighborhood,
    open_hours: nullableText(body.openHours, 180),
    phone,
    phone_country_code: phone ? phoneCountry.dialCode : null,
    phone_country_iso: phone ? phoneCountry.iso : null,
    phone_national: phone ? phoneNational : null,
    price_per_hour: pricePerHour,
    surface: fieldModes.join(",")
  };

  const { data: venue, error } = await supabase
    .from("venues")
    .update(updatePayload)
    .eq("id", venueId)
    .eq("owner_id", authUser.id)
    .select("*")
    .single();

  if (error) {
    const status = error.code === "PGRST116" ? 404 : 400;
    return NextResponse.json({ error: status === 404 ? "Cancha no encontrada para esta cuenta." : error.message }, { status });
  }

  return NextResponse.json({ venue, restantes: cupo?.restantes ?? null });
}
