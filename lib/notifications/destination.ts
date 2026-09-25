/**
 * A DONDE LLEVA UN AVISO, Y CUANDO NO CONVIENE LLEVAR A NINGUN LADO
 *
 * EL PROBLEMA QUE RESUELVE (medido en produccion)
 *
 * Los avisos de bienvenida y el de "que te parecio Fulbito" salieron con `action_url = '/app'`.
 * Eso es la pantalla donde la persona YA ESTA cuando toca el aviso. Resultado: el boton
 * "Abrir" no hace nada, la persona toca y no pasa nada, y deja de creerle a los avisos. Un
 * boton que no lleva a ningun lado es peor que no tener boton.
 *
 * LAS TRES REGLAS
 *
 * 1. Solo caminos de la propia app. Una direccion de otro sitio no se abre desde un aviso.
 * 2. La pestaña tiene que EXISTIR. `isTabId` del shell rechaza cualquier cosa que no este en su
 *    lista, y lo hace en SILENCIO: la persona aterriza en la pantalla de inicio y cree que el
 *    aviso no funciono. Por eso se valida antes de mostrar el boton.
 * 3. Si el destino es la misma pantalla donde esta, no se muestra el boton: no hay nada que
 *    hacer con el.
 *
 * Cuando no hay destino util, el aviso NO queda muerto: se puede marcar como leido y ocultar,
 * que es lo que la persona quiere hacer con el.
 */

/** Las pestañas que el shell acepta de verdad. Tiene que ser espejo de `TabId`. */
export const AVISOS_TABS = ["home", "matches", "league", "squad", "venues", "professors", "stores"] as const;

export function esTabDeAviso(valor: string | null | undefined) {
  return Boolean(valor) && (AVISOS_TABS as readonly string[]).includes(String(valor));
}

/**
 * Devuelve el destino si sirve, o `null` si el aviso no deberia mostrar boton.
 *
 * `rutaActual` es el camino donde esta la persona ahora (`/app`, `/admin`, ...), sin consulta.
 */
export function destinoDeAviso(actionUrl: string | null | undefined, rutaActual: string | null | undefined) {
  const crudo = String(actionUrl || "").trim();
  if (!crudo) return null;

  // 1. Solo la propia app.
  if (!crudo.startsWith("/") || crudo.startsWith("//")) return null;

  const [camino, consulta] = crudo.split("?");
  const pestana = new URLSearchParams(consulta || "").get("tab");

  // 2. La pestana tiene que existir de verdad.
  if (consulta && consulta.includes("tab=") && !esTabDeAviso(pestana)) return null;

  // 3. Si es la misma pantalla, no hay nada que abrir.
  const actual = String(rutaActual || "").split("?")[0];
  if (camino === actual && !pestana) return null;

  return crudo;
}
