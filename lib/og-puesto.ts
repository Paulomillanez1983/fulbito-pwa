/**
 * El puesto, traducido al nombre del archivo de imagen que se muestra como preview al compartir la
 * invitacion por WhatsApp.
 *
 * POR QUE HACE FALTA UN MAPA
 * --------------------------
 * El puesto de un jugador es TEXTO LIBRE en la base: en un mismo plantel conviven "Defensa",
 * "MP", "Mp", "Pivot", "Volante". Si la imagen se eligiera por el texto crudo, la mitad del
 * plantel caeria siempre en la imagen generica y escribir el puesto no cambiaria nada.
 *
 * Los sinonimos se agrupan en los cuatro puestos que la app usa de verdad en sus formaciones
 * (ARQ / DEF / VOL / DEL, ver `positionLabels` en el panel del club), asi que cualquier forma de
 * escribir esos cuatro cae donde tiene que caer. Se normaliza sin acentos y sin mayusculas para que
 * "Delantero", "delantero" y "DELANTERO" sean lo mismo.
 *
 * El archivo de imagen tiene que existir en `public/og/puesto-<slug>.jpg`: los genera
 * `scripts/renderizar-og-puestos.mjs`.
 */
export type OgPuesto = { nombre: string; slug: string };

export const OG_PUESTOS: OgPuesto[] = [
  { nombre: "Arquero", slug: "arquero" },
  { nombre: "Defensa", slug: "defensa" },
  { nombre: "Volante", slug: "volante" },
  { nombre: "Delantero", slug: "delantero" }
];

const SINONIMOS: Record<string, string> = {
  arq: "arquero",
  arquero: "arquero",
  golero: "arquero",
  guardameta: "arquero",
  portero: "arquero",
  central: "defensa",
  def: "defensa",
  defensa: "defensa",
  defensor: "defensa",
  lateral: "defensa",
  zaguero: "defensa",
  "5": "volante",
  enganche: "volante",
  mc: "volante",
  medio: "volante",
  mediocampista: "volante",
  mediocampo: "volante",
  mp: "volante",
  pivot: "volante",
  pivote: "volante",
  vol: "volante",
  volante: "volante",
  "9": "delantero",
  atacante: "delantero",
  del: "delantero",
  delantero: "delantero",
  extremo: "delantero",
  punta: "delantero"
};

export function normalizarPuesto(position: string) {
  return position
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

/** El puesto de la imagen, o `null` si no se reconoce (ahi se cae a la imagen generica de marca). */
export function ogPuestoDe(position?: string | null): OgPuesto | null {
  if (!position) return null;
  const slug = SINONIMOS[normalizarPuesto(position)];
  if (!slug) return null;
  return OG_PUESTOS.find((puesto) => puesto.slug === slug) ?? null;
}

/** El camino publico de la imagen de preview de ese puesto. */
export function ogImagenDe(position?: string | null) {
  const puesto = ogPuestoDe(position);
  return puesto ? `/og/puesto-${puesto.slug}.jpg` : null;
}
