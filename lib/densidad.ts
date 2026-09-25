/**
 * LA DENSIDAD DEL PANEL (LA PARTE PURA)
 *
 * QUE RESUELVE
 *
 * En `/admin`, de los 10815 px de contenido, la mitad son renglones repetidos: las tarjetas de
 * aceptaciones legales (12 de 420 px cada una), las de equipos (12 de 181) y los bloques del vivo
 * (4 de 1335). Quien entra a revisar pagos quiere ver cuantos mas, mejor; quien entra a leer una
 * ficha quiere aire. Los dos tienen razon, y por eso la densidad es una eleccion y no un valor
 * fijo: la correcta es la que eligio cada uno.
 *
 * LO QUE NO TOCA
 *
 * La tipografia. El antipatron que hay que evitar es achicar la letra para entrar mas filas: el
 * modo compacto saca aire, no legibilidad. Y el piso de las areas tactiles tampoco se mueve, en
 * ningun modo.
 *
 * POR QUE UN GUION DE ARRANQUE
 *
 * La eleccion se guarda en el navegador, y el primer pintado ocurre antes de que React pueda
 * leerla: sin el guion, la pagina aparece en el modo neutro y salta al elegido cada vez que se
 * entra. El guion va en el encabezado del panel y aplica el atributo antes de dibujar. Se arma
 * desde estas mismas constantes, para que la clave y los valores validos esten en un solo lugar.
 *
 * Pura: no toca el navegador ni la base, asi que se puede testear sin levantar nada.
 */

export const densidades = ["compacto", "comodo", "amplio"] as const;

export type Densidad = (typeof densidades)[number];

/** El modo neutro: es el que vale mientras nadie haya elegido. */
export const densidadPorDefecto: Densidad = "comodo";

export const nombreDeDensidad: Record<Densidad, string> = {
  compacto: "Compacto",
  comodo: "Comodo",
  amplio: "Amplio"
};

/** Para que se elige cada uno. Se dice en el control, no en un manual. */
export const descripcionDeDensidad: Record<Densidad, string> = {
  compacto: "Entran mas renglones en la pantalla",
  comodo: "El aire de siempre",
  amplio: "Mas aire para leer con calma"
};

/** Donde se guarda la eleccion, y como se llama el atributo que la aplica. */
export const claveDeDensidad = "fulbito.panel.densidad";
export const atributoDeDensidad = "data-densidad";

/** Valida un valor venido de afuera. Lo guardado en el navegador se puede editar: no se confia. */
export function esDensidad(valor: unknown): valor is Densidad {
  return typeof valor === "string" && (densidades as readonly string[]).includes(valor);
}

/** La densidad guardada, o el modo neutro si lo guardado no sirve. */
export function densidadDe(valorCrudo: string | null | undefined): Densidad {
  return esDensidad(valorCrudo) ? valorCrudo : densidadPorDefecto;
}

/** El modo que sigue, para poder recorrerlos de a uno. Vuelve al principio. */
export function siguienteDensidad(actual: Densidad): Densidad {
  const posicion = densidades.indexOf(actual);
  return densidades[(posicion + 1) % densidades.length];
}

/**
 * El guion que aplica la densidad antes del primer pintado.
 *
 * Va encerrado en un `try`: si el navegador tiene el almacenamiento bloqueado -pasa en modo
 * privado-, lo unico que se pierde es recordar la eleccion, no la pantalla.
 */
export function guionDeArranqueDeDensidad(): string {
  const validos = JSON.stringify([...densidades]);
  return [
    "(function () {",
    "  try {",
    `    var guardada = window.localStorage.getItem(${JSON.stringify(claveDeDensidad)});`,
    `    if (guardada && ${validos}.indexOf(guardada) !== -1) {`,
    `      document.documentElement.setAttribute(${JSON.stringify(atributoDeDensidad)}, guardada);`,
    "    }",
    "  } catch (error) {}",
    "})();"
  ].join("\n");
}
