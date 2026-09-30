/**
 * EL CUADRO DE LLAVES: DE LOS CLASIFICADOS AL ARBOL, Y DEL ARBOL A LA GEOMETRIA.
 *
 * POR QUE EXISTE
 *
 * El cierre de hoy muestra las ZONAS (la fase de grupos) y el fixture de cada zona. No muestra NUNCA
 * el cuadro de cruces: el equipo que sale tercero de su zona no ve contra quien juega en cuartos, ni
 * donde esta la copa. Eso es exactamente lo que el plan pidio ("cierre con el fixture tipo Mundial o
 * las llaves con la copa al medio") y lo que la placa nunca dibujo.
 *
 * Este archivo NO dibuja: solo piensa. Recibe los clasificados y devuelve (a) los cruces, ronda por
 * ronda, y (b) las cajas y los conectores en pixeles. Asi la geometria se puede probar sola -sin
 * lienzo, sin navegador- y el dibujo queda en `placa-de-llaves.ts`.
 *
 * DE DONDE SALEN LOS CRUCES
 *
 * Del ORDEN DE COPA, que es el que usa `lib/draw.ts` cuando arma el bracket: el primero de una zona
 * contra el segundo de la vecina, en espejo (el primero contra el ultimo) para que dos del mismo bombo
 * no se crucen temprano. Aqui se respeta el lenguaje de un Mundial: "1A", "2B".
 *
 * LO QUE NO HACE
 *
 * No recalcula el sorteo ni el fixture: recibe los clasificados ya resueltos. Si hubiera una segunda
 * cuenta, el cuadro del aire y el que se juega podrian no ser el mismo.
 */

/** Un equipo ya clasificado, reducido a lo que el cuadro necesita dibujar. */
export type EquipoDeLlave = {
  /** El escudo, tal como lo entrega el mismo camino que el tablero. Puede faltar: cae al respaldo. */
  badgeUrl?: string | null;
  /** El nombre corto del sorteo ("SEL13 CANA"). */
  shortName: string;
  /** La plaza de la que viene: "1A", "2B", "Mejor 3". Es el dato que da jerarquia al cuadro. */
  plaza: string;
};

/** Una llave: dos equipos, uno contra el otro. */
export type PartidoDeLlave = { local: EquipoDeLlave; visitante: EquipoDeLlave };

/** Una ronda: los cuartos, las semis o la final. */
export type RondaDeLlave = { nombre: string; partidos: PartidoDeLlave[] };

/** El cuadro entero, listo para dibujar: rondas de izquierda a derecha y, si se sabe, el campeon. */
export type CuadroDeLlaves = { rondas: RondaDeLlave[]; campeon?: string };

/** Una zona que ya tiene sus dos clasificados: el primero y el segundo. */
export type ZonaClasificada = { code: string; primero: EquipoDeLlave; segundo: EquipoDeLlave };

/**
 * EL ORDEN DE COPA. Toma las zonas con sus dos clasificados y arma la PRIMERA ronda del cuadro.
 *
 * Se cruzan en espejo: el primero de la zona i contra el segundo de la zona simetrica. Es la regla
 * del Mundial (1A-2B, 1C-2D, 1B-2A, 1D-2C para cuatro zonas) y es la que evita que los dos primeros
 * de la misma zona se vean las caras de entrada.
 */
export function crucesDeCopa(zonas: ZonaClasificada[]): PartidoDeLlave[] {
  const total = zonas.length;
  const cruces: PartidoDeLlave[] = [];
  for (let i = 0; i < total; i += 1) {
    const rival = zonas[total - 1 - i];
    cruces.push({ local: zonas[i].primero, visitante: rival.segundo });
  }
  return cruces;
}

/** El nombre de cada ronda segun cuantos partidos tenga. Es el lenguaje de una copa. */
export function nombreDeRonda(partidos: number): string {
  if (partidos >= 8) return "Octavos de final";
  if (partidos === 4) return "Cuartos de final";
  if (partidos === 2) return "Semifinales";
  return "Final";
}

/**
 * ARMA EL ARBOL COMPLETO a partir de los cruces de la primera ronda: cada ronda nueva junta de a dos
 * partidos de la anterior. El ganador de cada llave no se conoce (el sorteo reparte, no juega), asi
 * que las rondas siguientes van con las PLAZAS nombradas -"Ganador Llave 1"-, que es como se muestra
 * un cuadro antes de que se juegue, y NO con equipos inventados.
 */
export function armarCuadro(cruces: PartidoDeLlave[]): CuadroDeLlaves {
  if (cruces.length < 2) return { rondas: [{ nombre: nombreDeRonda(Math.max(1, cruces.length)), partidos: cruces }] };
  const rondas: RondaDeLlave[] = [{ nombre: nombreDeRonda(cruces.length), partidos: cruces }];
  let actual = cruces;
  let numeroDeLlave = 1;
  while (actual.length > 1) {
    const siguiente: PartidoDeLlave[] = [];
    for (let i = 0; i < actual.length; i += 2) {
      siguiente.push({
        local: plazaPendiente(numeroDeLlave),
        visitante: plazaPendiente(numeroDeLlave + 1)
      });
      numeroDeLlave += 2;
    }
    rondas.push({ nombre: nombreDeRonda(siguiente.length), partidos: siguiente });
    if (siguiente.length === 1) rondas[rondas.length - 1].partidos = [
      { local: plazaPendiente("Gan. Semi 1"), visitante: plazaPendiente("Gan. Semi 2") }
    ];
    actual = siguiente;
  }
  return { rondas };
}

/** Un lugar todavia sin equipo: se dibuja como plaza ("Ganador 3"), no como un equipo que no existe. */
function plazaPendiente(llave: number | string): EquipoDeLlave {
  return { plaza: `Gan. ${llave}`, shortName: "POR DEFINIR", badgeUrl: null };
}

/** Una caja en pixeles: donde entra una llave. */
export type Caja = { x: number; y: number; ancho: number; alto: number };

/** Un conector: la polilinea que une a un equipo con su llave de la ronda siguiente. */
export type Conector = Array<[number, number]>;

/**
 * LA GEOMETRIA DEL ARBOL. Reparte las llaves en columnas y las centra: cada llave de la ronda nueva
 * cae justo entre las dos que la alimentan, que es lo que hace que el cuadro se lea de un vistazo.
 *
 * Devuelve las cajas en orden (ronda a ronda) y los conectores ya con sus cuatro puntos.
 */
export function ubicarCuadro(
  rondas: RondaDeLlave[],
  caja: { x: number; y: number; ancho: number; alto: number }
): { cajas: Caja[]; conectores: Conector[]; indiceDe: number[] } {
  const columnas = rondas.length;
  const hueco = columnas > 2 ? 34 : 28;
  const anchoColumna = (caja.ancho - hueco * (columnas - 1)) / columnas;
  const primera = rondas[0].partidos.length;

  const cajas: Caja[] = [];
  const indiceDe: number[] = [0];
  rondas.forEach((ronda) => {
    indiceDe.push(indiceDe[indiceDe.length - 1] + ronda.partidos.length);
  });

  // La primera ronda se reparte parejo en la altura disponible.
  const paso = caja.alto / Math.max(1, primera);
  const altoLlave = Math.min(paso * 0.62, 52);
  rondas.forEach((ronda, r) => {
    const x = caja.x + r * (anchoColumna + hueco);
    ronda.partidos.forEach((_, j) => {
      let y: number;
      if (r === 0) {
        y = caja.y + paso * j + (paso - altoLlave) / 2;
      } else {
        // Centrada entre las dos llaves que la alimentan.
        const a = cajas[indiceDe[r - 1] + j * 2];
        const b = cajas[indiceDe[r - 1] + j * 2 + 1];
        y = (a.y + b.y + b.alto) / 2 - altoLlave / 2;
      }
      cajas.push({ x, y, ancho: anchoColumna, alto: altoLlave });
    });
  });

  // Los conectores: del borde derecho de cada llave al borde izquierdo de la que sigue.
  const conectores: Conector[] = [];
  for (let r = 0; r < rondas.length - 1; r += 1) {
    rondas[r].partidos.forEach((_, j) => {
      const desde = cajas[indiceDe[r] + j];
      const hacia = cajas[indiceDe[r + 1] + Math.floor(j / 2)];
      const medio = (desde.x + desde.ancho + hacia.x) / 2;
      conectores.push([
        [desde.x + desde.ancho, desde.y + desde.alto / 2],
        [medio, desde.y + desde.alto / 2],
        [medio, hacia.y + hacia.alto / 2],
        [hacia.x, hacia.y + hacia.alto / 2]
      ]);
    });
  }

  return { cajas, conectores, indiceDe };
}

/** Cuantos partidos tiene el cuadro en total. Sirve para la etiqueta del pie. */
export function totalDeLlaves(rondas: RondaDeLlave[]): number {
  return rondas.reduce((n, ronda) => n + ronda.partidos.length, 0);
}
