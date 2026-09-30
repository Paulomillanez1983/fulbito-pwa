"use client";

/**
 * EL SONIDO DEL SORTEO. SINTETIZADO, NO GRABADO.
 *
 * Se pidio "sonido al evento": ruido de bolillero y un ruido realista en cada momento en que la
 * maquina funciona, como una produccion de television.
 *
 * Por que sintetizado y no archivos de audio:
 *  1. No hay que bajar nada: en el momento del sorteo no dependemos de que un archivo llegue por la
 *     red del venue. Si el archivo no llega, el vivo queda mudo.
 *  2. No hay derechos de terceros: lo que suena es una senal que construimos nosotros.
 *  3. El sonido puede SEGUIR a la escena: el bolillero suena mientras gira y calla cuando para, el
 *     golpe cae exactamente cuando la bolilla pega en el lente.
 *
 * Todo pasa por un compresor antes de salir: es lo que evita que un golpe fuerte sature el audio del
 * canal, que es lo primero que se escucha mal en una transmision de barrio.
 *
 * La pista se usa en dos lugares: se manda con la transmision (una pista de audio del mismo WebRTC) y
 * suena en el telefono, que es el monitor de quien organiza.
 */

export type SonidoDelSorteo = {
  /** El retumbe del bolillero girando. */
  bolillero: (activo: boolean) => void;
  /** Un beep de la cuenta regresiva. Los ultimos tres suenan distinto. */
  cuenta: (numero: number) => void;
  /** La bolilla sale de la boca. */
  salida: () => void;
  /** Pega en el lente. */
  golpe: () => void;
  /** La bolilla se abre. */
  abrir: () => void;
  /** Aparece el equipo. */
  revelar: () => void;
  /** El escudo aterriza en su lugar. */
  aterrizar: () => void;
  /** Aparece la marca del canal. */
  sello: () => void;
  /**
   * Canta la frase encadenando las piezas ya generadas, una atras de la otra y sin silencio en el
   * medio. Es asi como la voz del motor libre (gratis, corriendo en el telefono) llega al canal: la
   * frase se arma con las piezas que se prepararon antes.
   *
   * NO resuelve al programar la frase: resuelve cuando la frase TERMINO de sonar. Devuelve ademas
   * cuantos segundos duro.
   *
   * Las dos cosas son el contrato que hace que el sorteo vaya al ritmo del relato: quien llama -el
   * show- saca la bolilla siguiente recien cuando esta promesa se resuelve, o sea cuando el relator se
   * callo. Si resolviera al programar, el show se le adelantaria y el relato quedaria atras.
   */
  decirPiezas: (piezas: Blob[]) => Promise<number>;
  /** La pista de audio para mandar con la transmision. */
  pistaDeAudio: () => MediaStreamTrack | null;
  /** Apaga todo (al cortar la transmision). */
  callar: () => void;
};

let instancia: SonidoDelSorteo | null = null;

/** Ruido marron: el sonido de fondo de un bolillero lleno de bolillas de papel. */
function ruidoMarron(contexto: AudioContext, segundos: number) {
  const largo = Math.max(1, Math.floor(contexto.sampleRate * segundos));
  const bufer = contexto.createBuffer(1, largo, contexto.sampleRate);
  const datos = bufer.getChannelData(0);
  let ultimo = 0;
  for (let i = 0; i < largo; i += 1) {
    ultimo = (ultimo + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    datos[i] = ultimo * 3.4;
  }
  return bufer;
}

/** Una nota con envolvente: ataque instantaneo y caida suave. Es el 90% de los avisos de television. */
function nota(
  contexto: AudioContext,
  salida: AudioNode,
  frecuencia: number,
  cuando: number,
  duracion: number,
  volumen: number,
  tipo: OscillatorType = "sine"
) {
  const oscilador = contexto.createOscillator();
  const ganancia = contexto.createGain();
  oscilador.type = tipo;
  oscilador.frequency.setValueAtTime(frecuencia, cuando);
  ganancia.gain.setValueAtTime(0, cuando);
  ganancia.gain.linearRampToValueAtTime(volumen, cuando + 0.012);
  ganancia.gain.exponentialRampToValueAtTime(0.0001, cuando + duracion);
  oscilador.connect(ganancia).connect(salida);
  oscilador.start(cuando);
  oscilador.stop(cuando + duracion + 0.05);
}

/** Un golpe de ruido: sirve para el clac de las bolillas, el whoosh y el impacto. */
function golpeDeRuido(
  contexto: AudioContext,
  salida: AudioNode,
  bufer: AudioBuffer,
  cuando: number,
  duracion: number,
  frecuencia: number,
  volumen: number,
  tipo: BiquadFilterType = "bandpass"
) {
  const fuente = contexto.createBufferSource();
  const filtro = contexto.createBiquadFilter();
  const ganancia = contexto.createGain();
  fuente.buffer = bufer;
  filtro.type = tipo;
  filtro.frequency.setValueAtTime(frecuencia, cuando);
  ganancia.gain.setValueAtTime(0, cuando);
  ganancia.gain.linearRampToValueAtTime(volumen, cuando + 0.008);
  ganancia.gain.exponentialRampToValueAtTime(0.0001, cuando + duracion);
  fuente.connect(filtro).connect(ganancia).connect(salida);
  fuente.start(cuando);
  fuente.stop(cuando + duracion + 0.05);
}

/**
 * Crea (una sola vez) el motor de sonido y lo deja listo.
 *
 * Devuelve null si el navegador no puede: sin Web Audio no hay sonido, pero el sorteo sigue andando.
 * El sonido nunca puede ser la razon por la que un sorteo no sale.
 */
export function sonidoDelSorteo(): SonidoDelSorteo | null {
  if (typeof window === "undefined") return null;
  if (instancia) {
    return instancia;
  }
  const Ventana = window as Window & { webkitAudioContext?: typeof AudioContext };
  const Fabrica = window.AudioContext ?? Ventana.webkitAudioContext;
  if (!Fabrica) return null;
  try {
    const contexto = new Fabrica();
    const maestro = contexto.createGain();
    maestro.gain.value = 0.9;
    const compresor = contexto.createDynamicsCompressor();
    compresor.threshold.value = -12;
    compresor.ratio.value = 12;
    maestro.connect(compresor);
    // Al canal (pista de la transmision) y tambien al parlante: el que organiza escucha lo que manda.
    const destino = contexto.createMediaStreamDestination();
    compresor.connect(destino);
    compresor.connect(contexto.destination);

    const ruido = ruidoMarron(contexto, 2);

    // El bolillero: un retumbe que sube cuando gira.
    const fuenteBolillero = contexto.createBufferSource();
    fuenteBolillero.buffer = ruido;
    fuenteBolillero.loop = true;
    const filtroBolillero = contexto.createBiquadFilter();
    filtroBolillero.type = "bandpass";
    filtroBolillero.frequency.value = 520;
    filtroBolillero.Q.value = 0.7;
    const gananciaBolillero = contexto.createGain();
    gananciaBolillero.gain.value = 0;
    fuenteBolillero.connect(filtroBolillero).connect(gananciaBolillero).connect(maestro);
    fuenteBolillero.start();

    let latidoBolillero: number | null = null;

    const sonido: SonidoDelSorteo = {
      bolillero(activo: boolean) {
        const ahora = contexto.currentTime;
        gananciaBolillero.gain.cancelScheduledValues(ahora);
        gananciaBolillero.gain.linearRampToValueAtTime(activo ? 0.2 : 0, ahora + 0.35);
        filtroBolillero.frequency.linearRampToValueAtTime(activo ? 900 : 420, ahora + 0.4);
        if (latidoBolillero !== null) {
          window.clearInterval(latidoBolillero);
          latidoBolillero = null;
        }
        if (!activo) return;
        // Las bolillas golpeando entre si: un clac cada tanto, con el ritmo del giro.
        latidoBolillero = window.setInterval(() => {
          if (!gananciaBolillero) return;
          golpeDeRuido(contexto, maestro, ruido, contexto.currentTime, 0.055, 2400 + Math.random() * 900, 0.11);
        }, 118);
      },
      cuenta(numero: number) {
        const ahora = contexto.currentTime;
        const ultimos = numero <= 3;
        nota(contexto, maestro, ultimos ? 1320 : 880, ahora, ultimos ? 0.22 : 0.14, ultimos ? 0.2 : 0.14, "triangle");
        golpeDeRuido(contexto, maestro, ruido, ahora, 0.05, 3200, 0.08, "highpass");
      },
      salida() {
        const ahora = contexto.currentTime;
        const oscilador = contexto.createOscillator();
        const ganancia = contexto.createGain();
        oscilador.type = "sine";
        oscilador.frequency.setValueAtTime(900, ahora);
        oscilador.frequency.exponentialRampToValueAtTime(160, ahora + 0.34);
        ganancia.gain.setValueAtTime(0.16, ahora);
        ganancia.gain.exponentialRampToValueAtTime(0.0001, ahora + 0.36);
        oscilador.connect(ganancia).connect(maestro);
        oscilador.start(ahora);
        oscilador.stop(ahora + 0.4);
        golpeDeRuido(contexto, maestro, ruido, ahora, 0.18, 1500, 0.14);
      },
      golpe() {
        const ahora = contexto.currentTime;
        nota(contexto, maestro, 68, ahora, 0.5, 0.5);
        nota(contexto, maestro, 42, ahora + 0.01, 0.42, 0.34);
        golpeDeRuido(contexto, maestro, ruido, ahora, 0.16, 420, 0.24, "lowpass");
      },
      abrir() {
        const ahora = contexto.currentTime;
        const oscilador = contexto.createOscillator();
        const ganancia = contexto.createGain();
        oscilador.type = "triangle";
        oscilador.frequency.setValueAtTime(280, ahora);
        oscilador.frequency.exponentialRampToValueAtTime(1250, ahora + 0.42);
        ganancia.gain.setValueAtTime(0.0001, ahora);
        ganancia.gain.linearRampToValueAtTime(0.12, ahora + 0.2);
        ganancia.gain.exponentialRampToValueAtTime(0.0001, ahora + 0.5);
        oscilador.connect(ganancia).connect(maestro);
        oscilador.start(ahora);
        oscilador.stop(ahora + 0.55);
        nota(contexto, maestro, 2100, ahora + 0.12, 0.3, 0.05);
      },
      revelar() {
        const ahora = contexto.currentTime;
        // Un acorde mayor: es lo que se usa para "aca esta la respuesta".
        [523.25, 659.25, 783.99].forEach((frecuencia, indice) => {
          nota(contexto, maestro, frecuencia, ahora + indice * 0.05, 1.1, 0.13, "sine");
          nota(contexto, maestro, frecuencia * 2, ahora + indice * 0.05, 0.6, 0.04, "triangle");
        });
      },
      aterrizar() {
        const ahora = contexto.currentTime;
        nota(contexto, maestro, 196, ahora, 0.28, 0.2, "sine");
        nota(contexto, maestro, 784, ahora + 0.02, 0.16, 0.09, "triangle");
        golpeDeRuido(contexto, maestro, ruido, ahora, 0.06, 2800, 0.09, "highpass");
      },
      sello() {
        const ahora = contexto.currentTime;
        nota(contexto, maestro, 659.25, ahora, 0.34, 0.06, "sine");
        nota(contexto, maestro, 987.77, ahora + 0.09, 0.4, 0.05, "sine");
      },
      async decirPiezas(piezas: Blob[]) {
        // Se programan todas con el reloj del motor de audio: cada una arranca donde termina la
        // anterior, asi que suenan como una sola frase y no como piezas sueltas.
        let cursor = contexto.currentTime + 0.06;
        const arranque = cursor;
        for (const pieza of piezas) {
          try {
            const bufer = await contexto.decodeAudioData(await pieza.arrayBuffer());
            const fuente = contexto.createBufferSource();
            fuente.buffer = bufer;
            fuente.connect(maestro);
            fuente.start(cursor);
            cursor += bufer.duration + 0.05;
          } catch {
            // Una pieza que no se puede leer no corta la frase: se sigue con la que viene.
          }
        }
        const duracion = Math.max(0, cursor - arranque);

        /*
         * NO ALCANZA CON PROGRAMAR LA FRASE: HAY QUE ESPERAR A QUE SUENE.
         *
         * Esto es un error que ya se cometio, y se pago caro. Antes esta funcion devolvia la duracion y
         * resolvia la promesa EN EL ACTO: programaba los audios en el reloj del motor y seguia. Quien
         * llamaba se quedaba con un numero en la mano y creia que la frase ya estaba dicha, cuando en
         * realidad recien empezaba.
         *
         * Consecuencia al aire, en el telefono: el show sacaba la bolilla siguiente a los dos segundos
         * mientras el relator todavia hablaba, y el retraso se sumaba bolilla tras bolilla -dieciseis
         * bolillas, dieciseis frases encimadas-, hasta que el relato no tenia nada que ver con lo que se
         * veia. En la computadora no se notaba porque ahi cantaba la voz del aparato, y esa SI avisa
         * cuando termina; aca no hay aviso, asi que la unica forma de saberlo es esperar lo que dura.
         */
        await new Promise<void>((listo) => window.setTimeout(listo, duracion * 1000));
        return duracion;
      },
      pistaDeAudio() {
        return destino.stream.getAudioTracks()[0] ?? null;
      },
      callar() {
        if (latidoBolillero !== null) {
          window.clearInterval(latidoBolillero);
          latidoBolillero = null;
        }
        gananciaBolillero.gain.cancelScheduledValues(contexto.currentTime);
        gananciaBolillero.gain.value = 0;
      }
    };
    instancia = sonido;
    return sonido;
  } catch {
    return null;
  }
}
