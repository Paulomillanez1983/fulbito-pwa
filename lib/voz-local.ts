"use client";

/**
 * LA VOZ DEL RELATOR, GRATIS Y SIN CUENTAS: EL MOTOR LIBRE CORRIENDO EN EL TELEFONO.
 *
 * La voz del telefono (`speechSynthesis`) suena humana pero **no se puede transmitir**: sale por el
 * parlante sin pasar por el motor de sonido de la pagina, y al canal solo llega lo que pasa por el
 * motor. Y las voces lindas por internet (las es-AR de Microsoft) son gratis dentro de una cuota, pero
 * piden crear una cuenta. Con la regla de "gratis o nada", ninguna de las dos sirve.
 *
 * La que sirve es esta: **Piper**, el motor libre de Rhasspy, corriendo en el propio telefono con
 * WebAssembly. Los modelos son **MIT** (se pueden usar comercialmente), se bajan UNA vez y quedan
 * guardados en el telefono, y no hay cuenta, ni clave, ni servidor, ni costo por caracter.
 *
 * COMO SE ARMA LA FRASE (esto es lo importante del diseño):
 * Antes de empezar el sorteo no se sabe que equipo sale en que bolilla, asi que NO se puede generar una
 * frase por bolilla. Se generan las PIEZAS y se encadenan en el aire:
 *     "Bolilla 9 de 16"  +  "Los Pibes del Barrio"  +  "Grupo B"
 * Son unas 35 piezas por torneo (los numeros, los equipos y los destinos), cada una corta, y se
 * reusan. Encadenadas suenan como una sola frase, porque se programan en el motor de audio una atras
 * de la otra, sin silencio en el medio.
 *
 * DOS REGLAS DE ORO:
 *  1. **Nada de esto puede romper el sorteo.** Todo va con try/catch y con limite de tiempo: si el
 *     motor no baja, si el telefono no lo soporta o si tarda demasiado, se devuelve "sin voz" y el
 *     sorteo sigue con la voz del telefono, como hasta ahora.
 *  2. **Se prepara ANTES, nunca al aire.** Generar voz con WebAssembly come micro, y ese micro hace
 *     falta para transmitir: el preparado arranca solo cuando NO se esta transmitiendo.
 */

type EstadoVoz = "sin-empezar" | "bajando" | "generando" | "lista" | "sin-voz";

export type VozLocal = {
  estado: () => EstadoVoz;
  progreso: () => number;
  /** Prepara las piezas: baja el modelo (si hace falta) y genera cada texto una vez. */
  preparar: (piezas: Array<{ clave: string; texto: string }>) => Promise<EstadoVoz>;
  /** La pieza ya generada, lista para sonar. */
  pieza: (clave: string) => Blob | null;
  /** Cuantas piezas tiene guardadas. */
  cuantas: () => number;
};

let instancia: VozLocal | null = null;

/** Limite de tiempo para que ningun paso se quede colgado y frene el sorteo. */
function conLimite<T>(promesa: Promise<T>, milisegundos: number): Promise<T | null> {
  return new Promise((listo) => {
    let resuelto = false;
    const reloj = window.setTimeout(() => {
      if (!resuelto) {
        resuelto = true;
        listo(null);
      }
    }, milisegundos);
    promesa
      .then((valor) => {
        if (!resuelto) {
          resuelto = true;
          window.clearTimeout(reloj);
          listo(valor);
        }
      })
      .catch(() => {
        if (!resuelto) {
          resuelto = true;
          window.clearTimeout(reloj);
          listo(null);
        }
      });
  });
}

/**
 * Elige la voz en español. Se le pregunta al motor cuales tiene (cambian entre versiones): primero la
 * mexicana -que es la que suena latinoamericana, sin el "z" castellano-, despues cualquier otra en
 * español, y si no hay ninguna se devuelve null y se usa la voz del telefono.
 */
function elegirVoz(disponibles: string[]) {
  const preferidas = ["es_MX-claude-high", "es_MX-ald-medium", "es_MX-ald-low"];
  const mexicana = disponibles.find((id) => preferidas.includes(id));
  if (mexicana) return mexicana;
  return disponibles.find((id) => id.startsWith("es_MX-")) ?? disponibles.find((id) => id.startsWith("es_")) ?? null;
}

export function vozLocal(): VozLocal | null {
  if (typeof window === "undefined") return null;
  if (instancia) return instancia;

  const guardadas = new Map<string, Blob>();
  let estado: EstadoVoz = "sin-empezar";
  let progreso = 0;
  let yaPidiendo = false;

  const voz: VozLocal = {
    estado: () => estado,
    progreso: () => progreso,
    cuantas: () => guardadas.size,
    pieza: (clave: string) => guardadas.get(clave) ?? null,
    async preparar(piezas) {
      if (yaPidiendo || estado === "lista" || estado === "sin-voz") return estado;
      yaPidiendo = true;
      try {
        // Carga diferida: el motor solo se baja si de verdad se va a usar. La app no engorda.
        const tts = await conLimite(import("@mintplex-labs/piper-tts-web"), 30000);
        if (!tts) {
          estado = "sin-voz";
          return estado;
        }
        estado = "bajando";
        const catalogo = await conLimite(tts.voices(), 20000);
        const ids = catalogo ? Object.keys(catalogo) : [];
        const vozElegida = elegirVoz(ids);
        if (!vozElegida) {
          estado = "sin-voz";
          return estado;
        }
        // El modelo queda guardado en el telefono: la proxima vez no se baja de nuevo.
        const yaEsta = await conLimite(tts.stored(), 15000);
        if (!Array.isArray(yaEsta) || !yaEsta.includes(vozElegida)) {
          await conLimite(tts.download(vozElegida), 300000);
        }
        estado = "generando";
        const pendientes = piezas.filter((pieza) => !guardadas.has(pieza.clave));
        for (let i = 0; i < pendientes.length; i += 1) {
          const { clave, texto } = pendientes[i];
          const wav = await conLimite(tts.predict({ text: texto, voiceId: vozElegida }), 25000);
          if (wav) guardadas.set(clave, wav);
          progreso = Math.round(((i + 1) / Math.max(1, pendientes.length)) * 100);
        }
        estado = guardadas.size > 0 ? "lista" : "sin-voz";
        return estado;
      } catch {
        estado = "sin-voz";
        return estado;
      } finally {
        yaPidiendo = false;
      }
    }
  };
  instancia = voz;
  return voz;
}
