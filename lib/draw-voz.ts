"use client";

/**
 * LA VOZ DE RESCATE DEL SORTEO (relator).
 *
 * Esta es la voz del propio telefono (la misma que lee los mensajes en voz alta). Ya NO es la voz
 * principal: la principal es la voz libre de lib/voz-local.ts, que ademas llega al canal. Esta queda
 * como red de seguridad, para que el sorteo nunca se quede sin relator si el motor libre no arranca.
 *
 * EL ACENTO NO SE DEJA LIBRADO AL APARATO. Pedir "es-AR" y confiar en que el navegador acierte fue el
 * motivo de que el sorteo sonara con el "z" de España: cuando el telefono no tiene la voz argentina,
 * el navegador agarra la castellana y nadie se entera. Ahora la voz se elige de la lista del aparato,
 * con los acentos latinoamericanos por delante (ver ACENTOS_CERCA).
 *
 * LO QUE HAY QUE SABER, Y ES IMPORTANTE: la voz del telefono NO se puede mandar al canal. El audio de
 * esta voz sale por el parlante sin pasar por el motor de sonido de la pagina, y lo que se transmite
 * es lo que pasa por el motor. O sea: ESTA voz se escucha EN EL LUGAR (por el parlante del telefono) y
 * el canal lleva el bolillero, los golpes y la musica. La que SI viaja al canal es la voz libre de
 * lib/voz-local.ts, porque esa se arma con archivos de audio que si pasan por el motor de sonido.
 *
 * El relator no habla encima de si mismo: si todavia esta diciendo algo, la frase nueva espera.
 */

export type VozDelSorteo = {
  /** Antes de arrancar: el torneo y que empieza. */
  comienza: (torneo: string) => void;
  /**
   * Cada bolilla: el numero, el equipo y a donde va.
   *
   * Devuelve CUANTO TARDO, en segundos, y no es un detalle: de ese numero sale el ritmo del sorteo. El
   * aparato es el unico que sabe cuanto va a tardar con la voz que eligio, asi que la duracion se mide
   * -se espera el aviso de fin-, no se estima. Estimarla fue lo que hizo que el relato salteara
   * bolillas: cada frase nueva se descartaba si la anterior seguia sonando, y de dieciseis bolillas se
   * cantaban cinco.
   */
  bolilla: (equipo: string, destino: string, numero: number, total: number) => Promise<number>;
  /** Cuando termina. */
  cierra: () => void;
  /** Corta lo que este diciendo. */
  callar: () => void;
};

let instancia: VozDelSorteo | null = null;

/**
 * Los acentos que suenan de casa, del mas cercano al mas lejano. La argentina primero (es la liga), y
 * despues el resto de Latinoamerica. España no esta en la lista a proposito: se usa solo si no hay
 * ninguna otra, y de eso se ocupa `elegirAcento`.
 */
const ACENTOS_CERCA = [
  "es-AR",
  "es-UY",
  "es-PY",
  "es-CL",
  "es-BO",
  "es-PE",
  "es-EC",
  "es-CO",
  "es-VE",
  "es-MX",
  "es-US",
  "es-419",
  "es-005",
  "es-CR",
  "es-GT",
  "es-PA",
  "es-DO",
  "es-PR",
  "es-HN",
  "es-SV",
  "es-NI",
  "es-CU"
];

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
  let acento: SpeechSynthesisVoice | null = null;

  /**
   * EL ACENTO DEL RELATOR DE RESPALDO, ELEGIDO A MANO.
   *
   * El aparato trae sus propias voces y, si solo se le pide "es-AR", el navegador agarra la que le
   * parece: en muchos telefonos eso termina en la voz de España, con el "z" castellano, y en una liga
   * de barrio argentina suena extranisimo. Por eso se elige de la lista, de la mas cercana a la mas
   * lejana: primero la argentina, despues las latinoamericanas, y la de España solo si no hay otra.
   * La lista de voces puede venir vacia en la primera llamada (el aparato la arma tarde): si eso pasa,
   * no se guarda nada y se vuelve a mirar en la proxima frase.
   */
  function elegirAcento(): SpeechSynthesisVoice | null {
    if (acento) return acento;
    if (typeof sintesis.getVoices !== "function") return null;
    const voces = sintesis.getVoices().filter((voz) => voz.lang.toLowerCase().startsWith("es"));
    if (!voces.length) return null;
    const normal = (texto: string) => texto.replace("_", "-").toLowerCase();
    for (const buscado of ACENTOS_CERCA) {
      const encontrada = voces.find((voz) => normal(voz.lang) === buscado.toLowerCase());
      if (encontrada) {
        acento = encontrada;
        return acento;
      }
    }
    acento = voces.find((voz) => normal(voz.lang).startsWith("es-es")) ?? voces[0] ?? null;
    return acento;
  }

  function decir(texto: string, espera = 0) {
    const frase = texto.trim();
    if (!frase) return;
    const hablar = () => {
      if (ocupada) return;
      try {
        const dicho = new SpeechSynthesisUtterance(frase);
        const elegida = elegirAcento();
        if (elegida) {
          dicho.voice = elegida;
          dicho.lang = elegida.lang;
        } else {
          // Sin lista del aparato: se pide el acento criollo, que es lo unico que se puede pedir.
          dicho.lang = ACENTOS_CERCA[0] ?? "es-AR";
        }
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

  /**
   * Dice una frase y ESPERA a que termine, devolviendo cuanto tardo.
   *
   * Es lo que hace que el sorteo pueda ir al ritmo del relato: quien llama saca la bolilla siguiente
   * recien cuando esta frase se apago. El reloj de seguridad es por las dudas -en algunos telefonos el
   * aviso de fin no llega nunca-, y sin el el sorteo se quedaria esperando para siempre: mas vale un
   * relato cortado que un sorteo detenido.
   */
  function decirYEsperar(texto: string, espera = 0): Promise<number> {
    const frase = texto.trim();
    if (!frase) return Promise.resolve(0);
    return new Promise<number>((listo) => {
      const arrancar = () => {
        const inicio = Date.now();
        let terminado = false;
        let reloj: number | null = null;
        const cerrar = () => {
          if (terminado) return;
          terminado = true;
          ocupada = false;
          if (reloj !== null) window.clearTimeout(reloj);
          listo((Date.now() - inicio) / 1000);
        };
        reloj = window.setTimeout(cerrar, 20000);
        try {
          const dicho = new SpeechSynthesisUtterance(frase);
          const elegida = elegirAcento();
          if (elegida) {
            dicho.voice = elegida;
            dicho.lang = elegida.lang;
          } else {
            dicho.lang = ACENTOS_CERCA[0] ?? "es-AR";
          }
          dicho.rate = 1.06;
          dicho.pitch = 1.02;
          dicho.volume = 1;
          dicho.onend = cerrar;
          dicho.onerror = cerrar;
          ocupada = true;
          sintesis.speak(dicho);
        } catch {
          cerrar();
        }
      };
      if (espera > 0) window.setTimeout(arrancar, espera);
      else arrancar();
    });
  }

  const voz: VozDelSorteo = {
    comienza(torneo: string) {
      decir(`Sorteo de ${torneo}. Empieza el sorteo.`);
    },
    bolilla(equipo: string, destino: string, numero: number, total: number) {
      // El numero y el total, y despues el equipo: es el orden en que lo cuenta un relator.
      return decirYEsperar(`Bolilla ${numero} de ${total}: ${equipo}. ${paraLeer(destino)}.`);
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
