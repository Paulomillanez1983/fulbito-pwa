/**
 * UN CAMPO CON SU NOMBRE, SIEMPRE VISIBLE
 *
 * EL PROBLEMA QUE RESUELVE (medido en el panel real, no supuesto)
 *
 * Los formularios del panel indicaban cada campo solo con el texto de ejemplo. Eso tiene dos
 * consecuencias, y las dos se midieron sobre la pagina en el telefono:
 *
 * - Un lector de pantalla no tiene con que nombrar el campo: anunciaba "cuadro de edicion" y
 *   nada mas. La auditoria encontro 32 controles sin nombre en el panel y 18 en publicidad.
 * - El texto de ejemplo desaparece apenas la persona escribe. En un telefono, con el teclado
 *   tapando media pantalla, ya no queda ninguna indicacion de que era ese campo, y el error se
 *   descubre al guardar.
 *
 * Por eso el nombre va en un `label` de verdad, arriba del control: le da el nombre accesible
 * al campo y no se borra nunca. El texto de ejemplo queda para lo que de verdad es un ejemplo.
 *
 * POR QUE EL TEXTO DE AYUDA NO ES UN CAMPO APARTE
 *
 * Todo lo que este dentro del `label` forma parte del nombre que anuncia el lector de pantalla.
 * Un texto de ayuda metido adentro agrandaria el nombre con algo que no lo es, asi que lo que
 * haga falta aclarar se escribe dentro de la etiqueta misma.
 *
 * Sin ganchos ni estado: es una etiqueta y su control.
 */

import type { ReactNode } from "react";

export function Campo({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <label className="admin-field">
      <span className="admin-field__nombre">{etiqueta}</span>
      {children}
    </label>
  );
}
