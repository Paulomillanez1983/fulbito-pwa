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
 *     "Bolilla 9 de 16"  +  "Los Pibes del Barrio"  +  "Zona B"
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
 *
 * LOS DOS MOTIVOS POR LOS QUE ESTA VOZ NO SONABA (los dos arreglados aca):
 *  a) La lista de voces se leia mal: la libreria devuelve una LISTA, y se le pedian las "claves", que
 *     en una lista son los numeros de posicion ("0", "1", "2"...). Ninguno empieza con "es_", asi que
 *     la app concluia que no habia ninguna voz en español aunque las siete estuvieran ahi.
 *  b) El motor (ONNX Runtime) pedia sus archivos a un CDN con una version vieja que no los tiene, y
 *     no arrancaba nunca. Ahora el motor se sirve desde nuestra propia app (ver RUTA_DEL_MOTOR).
 */

type EstadoVoz = "sin-empezar" | "bajando" | "generando" | "lista" | "sin-voz";

/**
 * DONDE ESTA EL MOTOR DE LA VOZ.
 *
 * Los dos archivos se copian solos a `public/voz/wasm` antes de compilar (scripts/copiar-voz-wasm.mjs)
 * y se sirven desde nuestra propia app, igual que el motor del recorte de fondo. Se saca asi de encima
 * la dependencia del CDN que traia la libreria, que apuntaba a una version que no existe.
 */
const RUTA_DEL_MOTOR = "/voz/wasm/";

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
 * LOS NOMBRES DE LAS VOCES QUE TRAE EL MOTOR.
 *
 * OJO CON ESTO, QUE FUE EL ERROR QUE DEJO AL SORTEO CON LA VOZ VIEJA: `voices()` NO devuelve un objeto
 * con las voces por nombre, devuelve una LISTA. Si a una lista se le piden las "claves", lo que sale son
 * los numeros de posicion ("0", "1", "2"...), que no empiezan con "es_": por eso el motor contestaba
 * "no hay ninguna en español" aunque las tenga -y son siete-. Aca se lee el nombre de verdad, que esta
 * en el campo `key` de cada voz, y se deja tambien el camino viejo (si alguna version devolviera un
 * objeto) para que un cambio del motor no vuelva a dejar el sorteo sin relator.
 */
function idsDeCatalogo(catalogo: unknown): string[] {
  if (!catalogo || typeof catalogo !== "object") return [];
  const lista = Array.isArray(catalogo) ? catalogo : Object.values(catalogo as Record<string, unknown>);
  const ids: string[] = [];
  for (const entrada of lista) {
    if (typeof entrada === "string") {
      ids.push(entrada);
      continue;
    }
    const clave = (entrada as { key?: unknown } | null)?.key;
    if (typeof clave === "string" && clave) ids.push(clave);
  }
  return ids;
}

/**
 * Elige la voz en español. Se le pregunta al motor cuales tiene (cambian entre versiones): primero las
 * dos latinoamericanas -las es_MX, que suenan sin el "z" castellano y son las que se probaron y
 * anduvieron-, y despues cualquier otra en español. Si solo quedara una de España se usa igual, porque
 * el acento distinto es mejor que un sorteo mudo; el orden esta para no llegar nunca a ese caso.
 *
 * Entre las dos mexicanas va primero la "medium" y no la "high": pesan lo mismo (60 MB), pero la
 * "medium" se genera mas rapido en el telefono, y esa diferencia se paga justo cuando mas molesta.
 */
function elegirVoz(disponibles: string[]) {
  /* PRIMERO LA ARGENTINA. El dueño lo pidio con estas palabras: "la aplicacion nos da una voz mexicana...
     necesitamos una voz argentina o neutra". El modelo sigue siendo MIT, gratis y generado en el propio
     telefono: no depende de ninguna cuenta ni de ningun servicio, y si el aparato no puede, cae al
     respaldo de siempre.
     El orden importa y por eso la lista es larga: si la argentina no viniera en esta version de la
     libreria, se prueba el castellano neutro (es_ES) y recien despues las mexicanas, que eran lo unico
     que habia antes. */
  const preferidas = [
    "es_AR-daniela-medium",
    "es_ES-davefx-medium",
    "es_ES-sharvard-medium",
    "es_MX-claude-high",
    "es_MX-ald-medium"
  ];
  const elegida = preferidas.find((id) => disponibles.includes(id));
  if (elegida) return elegida;
  return disponibles.find((id) => id.startsWith("es_")) ?? null;
}

export function vozLocal(): VozLocal | null {
  if (typeof window === "undefined") return null;
  if (instancia) return instancia;

  const guardadas = new Map<string, Blob>();
  /*
   * LO QUE SE PIDIO Y TODAVIA NO SE GENERO.
   *
   * La generacion tarda y corre de a una: mientras una vuelta esta andando, cualquier otro pedido caia
   * en el `yaPidiendo` y se TIRABA. Y pasaba siempre, porque piden dos: el cuadro (las piezas sueltas) y
   * el panel del aire (las piezas MAS las oraciones enteras de cada bolilla). El que llegaba segundo no
   * aportaba nada, la cola quedaba sin las oraciones y el relato volvia al encadenado de piezas: sonaba
   * mal otra vez, sin ningun error a la vista y con el panel diciendo "Relato listo".
   *
   * Ahora los pedidos de todos van a la misma cola y el que esta generando la vacia entera. Un pedido
   * nunca se pierde: se suma.
   */
  const encoladas = new Map<string, string>();
  let estado: EstadoVoz = "sin-empezar";
  let progreso = 0;
  let yaPidiendo = false;

  const voz: VozLocal = {
    estado: () => estado,
    progreso: () => progreso,
    cuantas: () => guardadas.size,
    pieza: (clave: string) => guardadas.get(clave) ?? null,
    async preparar(piezas) {
      /*
       * Se puede volver a entrar aunque ya este "lista", y es a proposito: si el torneo cambia de
       * forma (se anota un equipo nuevo, se pasa de 8 a 16 equipos), las piezas que faltan se generan
       * y las que ya estaban se conservan. Antes, con el corte en "lista", la primera preparacion
       * mandaba para siempre y los equipos que llegaban despues se quedaban sin voz propia.
       */
      // El pedido se suma a la cola ANTES de mirar si hay algo generando: si se mira primero, lo que trae
      // este llamado se pierde cuando ya hay una vuelta en curso.
      for (const pieza of piezas) if (!guardadas.has(pieza.clave)) encoladas.set(pieza.clave, pieza.texto);
      if (yaPidiendo || estado === "sin-voz") return estado;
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
        const ids = idsDeCatalogo(catalogo);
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
        /*
         * EL MOTOR SE ARRANCA A MANO, Y ESTO ES LO QUE HACIA FALTA PARA QUE HABLE.
         *
         * La funcion corta de la libreria (`predict`) trae de fabrica un CDN con la version 1.18.0 del
         * motor, pero el motor que la app usa de verdad es otro. En esa version vieja no existe uno de
         * los archivos que el motor pide, asi que el motor no arrancaba NUNCA: la voz libre quedaba
         * muerta en cualquier telefono y el sorteo seguia con la voz del aparato (la de España).
         *
         * Ahora se arma la sesion con las rutas puestas a mano: el motor sale de nuestra propia app
         * (`/voz/wasm`, lo copia la compilacion: ver scripts/copiar-voz-wasm.mjs) y los sonidos de las
         * silabas siguen viniendo de donde la libreria sabe que estan.
         */
        const sesion = await conLimite(
          tts.TtsSession.create({
            voiceId: vozElegida,
            wasmPaths: {
              onnxWasm: RUTA_DEL_MOTOR,
              piperData: `${tts.WASM_BASE}.data`,
              piperWasm: `${tts.WASM_BASE}.wasm`
            }
          }),
          60000
        );
        if (!sesion) {
          estado = "sin-voz";
          return estado;
        }

        estado = "generando";
        /* LA COLA SE VACIA POR RONDAS. Alguien puede pedir MAS piezas mientras esta vuelta genera -y de
           hecho pasa: el panel del aire suma las oraciones enteras despues de que el cuadro pidio las
           suyas-, asi que se vuelve a mirar la cola en vez de dar por hecho que ya no quedo nada. */
        let vueltas = 0;
        while (encoladas.size > 0 && vueltas < 8) {
          vueltas += 1;
          const vuelta = [...encoladas];
          for (let i = 0; i < vuelta.length; i += 1) {
            const [clave, texto] = vuelta[i];
            if (guardadas.has(clave)) {
              encoladas.delete(clave);
              continue;
            }
            const wav = await conLimite(sesion.predict(texto), 25000);
            if (wav) guardadas.set(clave, wav);
            encoladas.delete(clave);
            progreso = Math.round(((i + 1) / Math.max(1, vuelta.length)) * 100);
          }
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
