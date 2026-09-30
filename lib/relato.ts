"use client";

import { sonidoDelSorteo } from "@/lib/draw-audio";
import { vozDelSorteo } from "@/lib/draw-voz";
import { vozLocal } from "@/lib/voz-local";

/**
 * EL RELATOR DEL SORTEO, EN UN SOLO LUGAR Y CON UNA SOLA VOZ.
 *
 * POR QUE SE MUDO ACA
 *
 * El relato vivia adentro del cuadro (`draw-machine-canvas`): la maquina se daba cuenta sola de que
 * habia salido una bolilla nueva y cantaba. Sonaba razonable, pero tenia un problema que se vio al
 * aire: **el cuadro no puede frenar al show**. El show sacaba la bolilla siguiente por reloj, mientras
 * el relato iba por el suyo, y los dos relojes se separaban. Con dieciseis bolillas la diferencia se
 * acumula y el relato termina hablando de un equipo que ya salio hace rato.
 *
 * Ahora el relato es una funcion que **devuelve cuanto tarda**, y el show la espera. El ritmo del
 * sorteo lo pone el relator: la bolilla siguiente sale cuando este termino de decir esta.
 *
 * LAS DOS VOCES, Y CUAL LLEGA AL CANAL
 *
 * 1. La voz libre (`lib/voz-local.ts`): se arma con piezas de audio ya generadas en el propio telefono
 *    y viaja DENTRO del motor de sonido, asi que **llega al canal**. Es la principal.
 * 2. La voz del telefono (`lib/draw-voz.ts`): sale por el parlante sin pasar por el motor, asi que
 *    **se escucha en el lugar y no llega al canal**. Es la red de seguridad.
 *
 * Cual de las dos canta lo decide la disponibilidad, no la pantalla: si las piezas estan listas se usa
 * la que llega al canal, y si no, la de respaldo. El sorteo nunca se queda sin relator.
 */

/** Lo minimo que hace falta saber de un equipo para cantarlo. */
export type EquipoCantado = { name?: string; shortName: string };

/**
 * LAS PIEZAS DE VOZ, EN UN SOLO LUGAR.
 *
 * Antes se armaban dos veces: una en el cuadro -para generarlas antes del aire- y otra aca -para
 * pedirlas durante el show-. Dos listas de claves para el mismo texto, y si una sola letra cambia en
 * una de las dos, la pieza no se encuentra: la frase entera se cae al respaldo del telefono, y ese
 * respaldo **no llega al canal**. O sea: el video se queda sin voz, con el relato sonando solo en la
 * habitacion. Como el sintoma aparece unicamente en el aire, es de los peores de diagnosticar.
 *
 * Con una sola funcion no se pueden desincronizar.
 */
export function piezasDelRelato({
  equipos,
  destinos
}: {
  equipos: Array<{ nombre?: string; shortName: string }>;
  destinos: string[];
}): Array<{ clave: string; texto: string }> {
  const total = Math.max(2, equipos.length);
  const piezas: Array<{ clave: string; texto: string }> = [];
  // Los numeros: "Bolilla 7 de 16".
  for (let i = 1; i <= total; i += 1) piezas.push({ clave: `n-${i}-${total}`, texto: `Bolilla ${i} de ${total}` });
  // Los equipos, por el nombre corto que usa el sorteo.
  equipos.forEach((equipo) => piezas.push({ clave: `e-${equipo.shortName}`, texto: equipo.nombre ?? equipo.shortName }));
  // Los destinos: "Zona B", "Llave 12", "local".
  destinos.forEach((destino) => piezas.push({ clave: `d-${destino}`, texto: `${destino}.` }));
  return piezas;
}

/** Las claves que se encadenan para cantar una bolilla, en el orden en que se dicen. */
export function clavesDeLaBolilla({
  corto,
  destino,
  indice,
  total
}: {
  corto: string;
  destino: string;
  indice: number;
  total: number;
}): string[] {
  return [`n-${indice}-${total}`, `e-${corto}`, ...destino.split(" / ").map((parte) => `d-${parte.trim()}`)];
}

/** Cuantas palabras por segundo dice la voz del telefono. Sirve para estimar lo que no se puede medir. */
const PALABRAS_POR_SEGUNDO = 2.6;

/** Lo menos que puede durar una frase, aunque sea corta: el oido necesita ese respiro. */
const MINIMO_SEGUNDOS = 1.8;

/**
 * Canta una bolilla y devuelve cuantos segundos tarda.
 *
 * El `await` importa: quien llama tiene que esperar a que la frase TERMINE antes de seguir, y eso es
 * lo que sincroniza el relato con las bolillas.
 */
export async function cantarLaBolilla(
  equipo: EquipoCantado,
  destino: string,
  indice: number,
  total: number
): Promise<number> {
  const local = vozLocal();
  const motor = sonidoDelSorteo();

  if (local && motor && local.estado() === "lista") {
    // El orden en que lo cuenta un relator: el numero, el equipo y a donde va.
    const claves = clavesDeLaBolilla({ corto: equipo.shortName, destino, indice, total });
    const clips = claves.map((clave) => local.pieza(clave)).filter((clip): clip is Blob => Boolean(clip));
    /* Se encadena solo si estan TODAS las piezas. Media frase -"Bolilla 7 de", y despues silencio- es
       peor que no decirla: suena a transmision rota. Si falta una, se cae al respaldo, que dice la
       frase entera aunque no llegue al canal. */
    if (clips.length === claves.length) return motor.decirPiezas(clips);
  }

  /* El respaldo: la voz del aparato. Se escucha en el lugar y no viaja al canal, pero SI se puede medir:
     el aparato avisa cuando termino la frase. Se mide, no se estima.
     
     Estimarla fue un error que se vio al aire: la estimacion quedaba corta, el show sacaba la bolilla
     siguiente mientras el relator todavia hablaba, y la frase nueva se descartaba por estar ocupado. De
     dieciseis bolillas se cantaban cinco, salteadas. */
  const nombre = equipo.name ?? equipo.shortName;
  const hablado = vozDelSorteo()?.bolilla(nombre, destino, indice, total);
  if (hablado) return hablado;
  // Sin ninguna voz en el aparato no hay nada que medir: queda la estimacion, solo para que el paso no
  // sea instantaneo y la escena se vea entera.
  return Math.max(MINIMO_SEGUNDOS, `Bolilla ${indice} de ${total}: ${nombre}. ${destino}.`.split(/\s+/).length / PALABRAS_POR_SEGUNDO);
}
