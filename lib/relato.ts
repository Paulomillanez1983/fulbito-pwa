"use client";

import { sonidoDelSorteo } from "@/lib/draw-audio";
import { vozDelSorteo } from "@/lib/draw-voz";
/* LA VOZ YA VIENE HECHA DEL SERVIDOR (ver `lib/voz-servidor.ts`): es la que SIEMPRE entra al canal,
   porque es un audio que pasa por el motor de sonido. Se importa con el mismo nombre para que el
   relato no cambie ni una linea: la voz sigue siendo gratis, en español y argentina, pero deja de
   depender de que el telefono alcance a generarla antes de salir al aire. */
import { vozDelServidor as vozLocal } from "@/lib/voz-servidor";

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
  destinos,
  torneo,
  frases
}: {
  equipos: Array<{ nombre?: string; shortName: string }>;
  destinos: string[];
  /** El nombre del torneo, para el anuncio de apertura. Sin el, esa pieza no se genera. */
  torneo?: string;
  /** Las oraciones enteras por bolilla, cuando el sorteo ya esta hecho (ver `frasesDelSorteo`). */
  frases?: Array<{ clave: string; texto: string }>;
}): Array<{ clave: string; texto: string }> {
  const total = Math.max(2, equipos.length);
  const piezas: Array<{ clave: string; texto: string }> = [];
  // Los numeros: "Bolilla 7 de 16".
  for (let i = 1; i <= total; i += 1) piezas.push({ clave: `n-${i}-${total}`, texto: `Bolilla ${i} de ${total}` });
  // Los equipos, por el nombre corto que usa el sorteo.
  equipos.forEach((equipo) => piezas.push({ clave: `e-${equipo.shortName}`, texto: equipo.nombre ?? equipo.shortName }));
  // Los destinos: "Zona B", "Llave 12", "local".
  destinos.forEach((destino) => piezas.push({ clave: `d-${destino}`, texto: `${destino}.` }));
  /*
   * Y LAS DOS FRASES QUE NO SALEN DEL SORTEO: el anuncio de apertura y el de cierre.
   *
   * POR QUE ESTAN ACA Y NO EN EL CUADRO
   *
   * Son las dos unicas frases del show que no dependen de lo que salio en el bolillero -el torneo se
   * sabe antes y la despedida es siempre la misma-, asi que no se armaban como piezas: las cantaba el
   * cuadro con la voz del APARATO (`lib/draw-voz.ts`). Y esa voz sale por el parlante sin pasar por el
   * motor de sonido, o sea que **no entra al canal**: la apertura y el cierre se escuchaban en la
   * habitacion y el video los perdia.
   *
   * Medido antes de este arreglo, con el show del sorteo corriendo en el telefono: de las 16 bolillas,
   * **0 frases** por el aparato y **16** por la voz libre; y en el cierre, **1 llamada** al aparato con
   * "Sorteo terminado. Gracias por acompañarnos." -la unica frase que se quedaba afuera del video-.
   *
   * Con su pieza propia se piden igual que una bolilla y salen por la voz que si viaja. La clave lleva
   * el nombre del torneo porque la frase lo nombra: dos torneos distintos no pueden compartir la pieza.
   */
  if (torneo) piezas.push({ clave: `a-comienza-${torneo}`, texto: `Sorteo de ${torneo}. Empieza el sorteo.` });
  piezas.push({ clave: "a-cierra", texto: "Sorteo terminado. Gracias por acompañarnos." });
  // Y las oraciones enteras, si el sorteo ya se hizo: son las que van a usarse en lugar de las piezas.
  (frases ?? []).forEach((frase) => piezas.push({ clave: frase.clave, texto: frase.texto }));
  return piezas;
}

/**
 * LAS ORACIONES ENTERAS DEL RELATO: UNA POR BOLILLA.
 *
 * POR QUE EXISTEN
 *
 * Con el sorteo ya hecho el orden esta escrito (`ordenDelSorteo`), asi que cada bolilla se puede
 * sintetizar como UNA oracion en vez de encadenar cuatro audios sueltos. Y esa diferencia es la que se
 * escuchaba: "Bolilla 1 de 16" + "EQ08" + "Llave 1" + "local" son cuatro grabaciones, cada una con su
 * curva de entonacion y su silencio final. Pegadas suenan a alguien leyendo palabras salteadas -y asi lo
 * describio el dueño: "se escucha como borracho"-. Medido, el audio de cada pieza estaba sano (22050 Hz,
 * f0 mediana 165,8 Hz, 3,52 silabas por segundo), o sea que el defecto no era la voz: era el pegado.
 *
 * La clave lleva el destino ademas del indice y el nombre corto. Asi una frase no se puede confundir con
 * la de otra bolilla ni con la de otro torneo, aunque compartan numero y equipo: si la clave no coincide
 * exactamente, la bolilla se canta con las piezas de siempre en vez de decir algo equivocado.
 *
 * Un destino vacio NO genera frase. Preferimos no tenerla -y volver a las piezas- antes que cantar una
 * oracion a la que le falta el final.
 */
export function frasesDelSorteo({
  bolillas
}: {
  bolillas: Array<{ nombre?: string; shortName: string; destino: string }>;
}): Array<{ clave: string; texto: string }> {
  const total = Math.max(2, bolillas.length);
  const frases: Array<{ clave: string; texto: string }> = [];
  bolillas.forEach((bolilla, indice) => {
    if (!bolilla.destino) return;
    // El destino se dice con una coma y no con la barra de la clave: "Llave 1, local" y no "Llave 1 / local".
    const destino = bolilla.destino.replace(" / ", ", ");
    frases.push({
      clave: claveDeLaFrase({ corto: bolilla.shortName, destino: bolilla.destino, indice: indice + 1 }),
      texto: `Bolilla ${indice + 1} de ${total}: ${bolilla.nombre ?? bolilla.shortName}, ${destino}.`
    });
  });
  return frases;
}

/** La clave de la oracion entera de una bolilla. La usan el que la genera y el que la pide, y es la misma. */
export function claveDeLaFrase({ corto, destino, indice }: { corto: string; destino: string; indice: number }) {
  return `f-${indice}-${corto}-${destino}`;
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
/**
 * LA VOZ DEL RELATO, APAGADA A PROPOSITO (2026-10-01).
 *
 * POR QUE. Preparar la voz de un torneo entero tarda minutos: el motor libre que corre en nuestro
 * servidor hace unos segundos por frase y un sorteo tiene decenas. Eso obligaba a esperar antes de
 * transmitir, y esperar para salir al aire no es aceptable en un producto. El dueño lo corto con razon:
 * "no quiero estar esperando para transmitir".
 *
 * QUE SE APAGA Y QUE NO. Se apaga la VOZ, no el show. El bolillero, la cuenta, el golpe de cada bolilla
 * y el cierre siguen sonando y siguen llegando al canal. Lo que no se dice es el relato.
 *
 * POR QUE NO ALCANZA CON DEJAR QUE CAIGA AL RESPALDO. El respaldo es la voz del aparato, que sale por el
 * parlante y NO viaja al canal: el organizador la escucha y el canal queda mudo. Esa mezcla -"en la app
 * si se escucha, en Kick no"- confunde mas que no tener voz, porque no se ve de donde viene el problema.
 * Apagada, se entiende: no hay voz y no se espera por ella.
 *
 * COMO SE VUELVE A ENCENDER. Poniendo esto en `false`. El motor de voz, la ruta y el cache quedan
 * enteros. Para que vuelva SIN espera hacen falta las frases ya generadas de antemano, o una API de voz
 * mucho mas rapida: las gratuitas existen, pero piden cuenta en la nube con tarjeta.
 */
// Se declara con tipo a proposito: asi queda como una llave que se puede accionar y no como una
// constante que el compilador da por siempre verdadera -lo que volveria "inalcanzable" todo el relato
// que viene abajo y taparia errores reales el dia que se vuelva a encender-.
export const VOZ_APAGADA: boolean = true;

export async function cantarLaBolilla(
  equipo: EquipoCantado,
  destino: string,
  indice: number,
  total: number
): Promise<number> {
  // Con la voz apagada no se canta: el paso sigue solo, sostenido por el sonido del bolillero.
  if (VOZ_APAGADA) return 0;

  const local = vozLocal();
  const motor = sonidoDelSorteo();

  if (local && motor && local.estado() === "lista") {
    /* PRIMERO LA ORACION ENTERA. Cuando el sorteo ya esta hecho el orden se conoce, asi que la frase se
       sintetizo completa y sale con UNA sola entonacion, como la diria una persona. Es la diferencia que
       el dueño escucho: con las piezas sueltas cada bolilla eran cuatro audios pegados, y ese pegado es
       lo que sonaba borracho (ver `frasesDelSorteo`). */
    const entera = local.pieza(claveDeLaFrase({ corto: equipo.shortName, destino, indice }));
    if (entera) return motor.decirPiezas([entera]);

    // Si no esta -un ensayo sin sorteo guardado-, se encadena por piezas: el numero, el equipo y el destino.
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

/**
 * UNA FRASE DEL SHOW QUE NO SALE DEL SORTEO (la apertura o el cierre), POR LA MISMA VOZ QUE LAS BOLILLAS.
 *
 * POR QUE ESTO EXISTE
 *
 * El cuadro cantaba estas dos frases con la voz del aparato -que sale por el parlante y NO viaja al
 * canal-, mientras las dieciseis bolillas ya salian por la voz libre. El sintoma era una transmision
 * muda justo en los dos momentos mas televisivos: la presentacion del torneo y la despedida. Medido en
 * el telefono antes del arreglo: 0 frases por el aparato durante las 16 bolillas, y 1 en el cierre, esa
 * sola. O sea que el canal recibia el show entero menos su apertura y su cierre.
 *
 * Ahora se piden como una bolilla: si la pieza esta generada se encadena por el motor de sonido y
 * **llega al canal**; si no, se cae al respaldo del aparato, que se escucha donde estas. El sorteo nunca
 * se queda sin anuncio -ni con el video mudo-, que es la misma regla que gobierna el relato entero.
 */
async function decirElAnuncio(clave: string, respaldo: () => void): Promise<number> {
  // La apertura y el cierre tampoco se dicen con la voz apagada (ver `VOZ_APAGADA`).
  if (VOZ_APAGADA) return 0;

  const local = vozLocal();
  const motor = sonidoDelSorteo();
  if (local && motor && local.estado() === "lista") {
    const pieza = local.pieza(clave);
    if (pieza) return motor.decirPiezas([pieza]);
  }
  respaldo();
  return 0;
}

/** Antes de la primera bolilla: el torneo y que empieza. */
export function anunciarElComienzo(torneo: string): Promise<number> {
  return decirElAnuncio(`a-comienza-${torneo}`, () => vozDelSorteo()?.comienza(torneo));
}

/** Cuando sale la ultima bolilla y el bolillero se apaga. */
export function anunciarElCierre(): Promise<number> {
  return decirElAnuncio("a-cierra", () => vozDelSorteo()?.cierra());
}
