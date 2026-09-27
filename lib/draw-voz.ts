"use client";

/**
 * LA VOZ DEL SORTEO (relator).
 *
 * Se pidio agregarle voz al sorteo, "como sea". Se usa la voz del propio telefono (la misma que lee
 * los mensajes en voz alta): es gratis, no hay que bajar nada y suena natural en castellano.
 *
 * LO QUE HAY QUE SABER, Y ES IMPORTANTE: la voz del telefono NO se puede mandar al canal. El audio de
 * esta voz sale por el parlante sin pasar por el motor de sonido de la pagina, y lo que se transmite
 * es lo que pasa por el motor. O sea: la voz se escucha EN EL LUGAR (por el parlante del telefono) y
 * el canal lleva el bolillero, los golpes y la musica. Para que la voz TAMBIEN vaya al canal hay que
 * pasar por archivos de audio o por una voz sintetizada por nosotros; queda anotado como lo que sigue.
 *
 * El relator no habla encima de si mismo: si todavia esta diciendo algo, la frase nueva espera.
 */

export type VozDelSorteo = {
  /** Antes de arrancar: el torneo y que empieza. */
  comienza: (torneo: string) => void;
  /** Cada bolilla: el numero, el equipo y a donde va. */
  bolilla: (equipo: string, destino: string, numero: number, total: number) => void;
  /** Cuando termina. */
  cierra: () => void;
  /** Corta lo que este diciendo. */
  callar: () => void;
};

let instancia: VozDelSorteo | null = null;

/** Deja el texto listo para leerlo en voz alta: "Llave 6 / local" se lee "Llave 6, local". */
function paraLeer(texto: string) {
  return texto
    .replace(/\s*\/\s*/g, ", ")
    .replace(/\bvs\b/gi, " contra ")
    .replace(/\s+/g, " ")
    .trim();
}

export function vozDelSorteo(): VozDelSorteo | null {
  if (typeof window === "undefined") return null;
  if (instancia) return instancia;
  const sintesis = window.speechSynthesis;
  if (!sintesis || typeof window.SpeechSynthesisUtterance !== "function") return null;

  let ocupada = false;

  function decir(texto: string, espera = 0) {
    const frase = texto.trim();
    if (!frase) return;
    const hablar = () => {
      if (ocupada) return;
      try {
        const dicho = new SpeechSynthesisUtterance(frase);
        dicho.lang = "es-AR";
        dicho.rate = 1.06;
        dicho.pitch = 1.02;
        dicho.volume = 1;
        dicho.onend = () => { ocupada = false; };
        dicho.onerror = () => { ocupada = false; };
        ocupada = true;
        sintesis.speak(dicho);
      } catch {
        ocupada = false;
      }
    };
    if (espera > 0) window.setTimeout(hablar, espera);
    else hablar();
  }

  const voz: VozDelSorteo = {
    comienza(torneo: string) {
      decir(`Sorteo de ${torneo}. Empieza el sorteo.`);
    },
    bolilla(equipo: string, destino: string, numero: number, total: number) {
      // El numero y el total, y despues el equipo: es el orden en que lo cuenta un relator.
      decir(`Bolilla ${numero} de ${total}: ${equipo}. ${paraLeer(destino)}.`);
    },
    cierra() {
      decir("Sorteo terminado. Gracias por acompañarnos.");
    },
    callar() {
      ocupada = false;
      try {
        sintesis.cancel();
      } catch {
        // Si el telefono no tiene voz, no hay nada que cortar.
      }
    }
  };
  instancia = voz;
  return voz;
}
