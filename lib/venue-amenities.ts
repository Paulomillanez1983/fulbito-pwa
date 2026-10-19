/**
 * LOS SERVICIOS DE LA CANCHA.
 *
 * En Argentina el "tercer tiempo" es la razon por la que muchos eligen una cancha y no otra:
 * si hay parrilla, si hay quien la prenda, si hay duchas despues. Eso no entra en una descripcion
 * libre sin volverse un parrafo que nadie lee. Va como etiquetas fijas: se eligen, se muestran
 * y viajan a la publicidad sin que el dueno tenga que escribir nada.
 *
 * Lista cerrada a proposito: texto libre garantiza que cada cancha invente su propio vocabulario
 * ("asador", "asado", "parrillero") y que despues no se puedan filtrar ni contar.
 */

export const AMENITIES = [
  { key: "parrilla", label: "Parrilla", icono: "🔥" },
  { key: "asador", label: "Servicio de asador", icono: "🧑‍🍳" },
  { key: "tercer_tiempo", label: "Tercer tiempo", icono: "🍖" },
  { key: "duchas", label: "Duchas", icono: "🚿" },
  { key: "vestuarios", label: "Vestuarios", icono: "🚪" },
  { key: "wifi", label: "WiFi", icono: "📶" },
  { key: "buffet", label: "Buffet", icono: "🥤" },
  { key: "estacionamiento", label: "Estacionamiento", icono: "🅿️" },
  { key: "tribunas", label: "Tribunas", icono: "🪑" },
  { key: "techada", label: "Techada", icono: "🏠" },
  { key: "iluminacion", label: "Iluminación", icono: "💡" },
  { key: "cantina", label: "Cantina", icono: "🍔" },
  { key: "seguridad", label: "Seguridad", icono: "🛡️" },
  { key: "enfermeria", label: "Enfermería", icono: "🩹" }
] as const;

export type AmenityKey = (typeof AMENITIES)[number]["key"];

export const AMENITY_KEYS = AMENITIES.map((item) => item.key) as AmenityKey[];

/** Deja solo claves conocidas y sin repetir. Lo que llega del cliente nunca se guarda crudo. */
export function normalizarAmenities(valor: unknown): AmenityKey[] {
  if (!Array.isArray(valor)) return [];
  const vistas = new Set<string>();
  for (const item of valor) {
    if (typeof item === "string" && (AMENITY_KEYS as string[]).includes(item)) vistas.add(item);
  }
  return Array.from(vistas) as AmenityKey[];
}

export function amenityLabel(key: string): string {
  return AMENITIES.find((item) => item.key === key)?.label ?? key;
}

export function amenityLabels(keys?: string[] | null): string[] {
  if (!keys?.length) return [];
  return keys.map(amenityLabel);
}
