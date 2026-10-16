/**
 * EL PRIMER VALOR QUE EXISTE **Y NO ESTA VACIO**.
 *
 * POR QUE EXISTE, con el defecto que lo justifica (16/10/2026). La ficha se precargaba con una cadena de
 * `??`:
 *
 *     slotDraft?.position ?? ownManagedPlayer?.position ?? puestoOfrecido ?? miFicha?.position ?? ""
 *
 * Y `??` NO saltea los textos vacios: solo saltea `null` y `undefined`. Como `puestoOfrecido` vale `""`
 * cuando el enlace no ofrece ningun puesto, la cadena se FRENABA ahi y `miFicha?.position` no se miraba
 * nunca. Lo que se vio en la app ya desplegada: el nombre, el apodo y el dorsal llegaban precargados, y el
 * puesto llegaba VACIO teniendolo guardado. Un `??` de mas es un dato de menos, y no avisa de nada.
 *
 * Con `||` tampoco alcanza, por el otro lado: `0` es un dorsal valido y `||` lo descartaria.
 *
 * Vive en `lib` y no adentro del componente para poder probarlo de verdad, con casos, y no leyendo el
 * codigo fuente. El unico valor que se saltea es el vacio de verdad: `null`, `undefined`, o un texto que
 * queda vacio al sacarle los espacios.
 */
export function primerValorConContenido(...valores: (string | number | null | undefined)[]): string {
  for (const valor of valores) {
    if (valor === null || valor === undefined) continue;
    const texto = String(valor).trim();
    if (texto) return texto;
  }
  return "";
}
