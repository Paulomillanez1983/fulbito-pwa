/**
 * LA ETIQUETA DE LA CATEGORIA DE UNA COPA: EL ROTULO QUE NUNCA PUEDE VIAJAR VACIO.
 *
 * ---------------------------------------------------------------------------
 * EL DEFECTO QUE ESTE ARCHIVO CIERRA (medido en el telefono del dueno)
 * ---------------------------------------------------------------------------
 *
 * `public.tournaments.category_label` es NOT NULL. La creo la migracion
 * `20260626123000_add_competition_portal_sponsor_ops.sql`, linea 3:
 *
 *     add column if not exists category_label text not null default 'Libre',
 *
 * El DEFAULT NO se aplica cuando el INSERT manda la columna con un valor EXPLICITO: mandar `null` la
 * viola. Por eso el alta institucional fallaba siempre con:
 *
 *     null value in column "category_label" of relation "tournaments" violates not-null constraint
 *
 * El formulario mandaba `categoryLabel: ""` en LOS DOS modos: en "libre" porque `CATEGORIA_VACIA` trae la
 * etiqueta en blanco, y en "por edad" porque el paso 3 ("como la llama tu club") es opcional y arranca
 * vacio. `readCategoria` convierte el texto vacio en `null`, y ese `null` llegaba a la columna. Es UNA
 * sola causa para los dos sintomas.
 *
 * ---------------------------------------------------------------------------
 * LO QUE ESTE ARCHIVO *NO* TOCA: LA BANDA
 * ---------------------------------------------------------------------------
 *
 * La banda de anios sigue igual. En modo libre la copa viaja con cero banda, que es lo que el trigger
 * `app_private.validar_categoria_de_la_copa` ya entiende por una copa sin categoria: `return new`
 * cuando no hay banda (migracion 20260929200000, lineas 141-144). El trigger decide por las BANDAS y no
 * por el rotulo, asi que poner "Categoria libre" como etiqueta no cambia quien puede inscribirse: la copa
 * sigue siendo libre. Lo unico que se resuelve aca es como se NOMBRA la fila.
 */

import { categoryByKey } from "@/lib/categories";

/** La etiqueta que identifica una copa que no juega ninguna banda de anios. */
export const CATEGORIA_LIBRE_LABEL = "Categoria libre";

/** Los dos modos del formulario institucional. */
export type ModoDeCategoriaDeLaCopa = "libre" | "categoria";

/** Lo minimo que hace falta para nombrar la categoria de una copa. */
export type CategoriaDeLaCopa = {
  ageGroupKey: string;
  birthYearFrom: number | null;
  birthYearTo: number | null;
  categoryLabel: string;
};

/** La banda dicha en palabras, para cuando la liga no escribio su propia etiqueta. */
function bandaEnPalabras(categoria: CategoriaDeLaCopa): string {
  const { birthYearFrom: desde, birthYearTo: hasta } = categoria;
  if (desde !== null && hasta !== null) return desde === hasta ? String(desde) : `${desde}-${hasta}`;
  if (hasta !== null) return `hasta ${hasta}`;
  if (desde !== null) return `${desde} o despues`;
  return "";
}

/**
 * La etiqueta de la copa, NUNCA vacia.
 *
 * - Si el organizador escribio como la llama su club, se respeta esa palabra.
 * - "Categoria libre" (sin banda) usa su propio rotulo.
 * - Una categoria por edad sin etiqueta escrita cae al nombre del catalogo y, si la liga tiene una banda
 *   propia (fuera del catalogo), a la banda en palabras.
 *
 * En ningun camino queda en blanco: la columna es NOT NULL y un rotulo vacio seria el mismo error que el
 * `null` con otra cara.
 */
export function etiquetaDeLaCopa(modo: ModoDeCategoriaDeLaCopa, categoria: CategoriaDeLaCopa): string {
  const escrita = (categoria.categoryLabel ?? "").trim();
  if (escrita) return escrita;
  if (modo === "libre") return CATEGORIA_LIBRE_LABEL;
  const delCatalogo = categoria.ageGroupKey ? categoryByKey(categoria.ageGroupKey)?.label ?? "" : "";
  return delCatalogo || bandaEnPalabras(categoria) || CATEGORIA_LIBRE_LABEL;
}
