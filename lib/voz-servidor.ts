"use client";

/**
 * LA VOZ DEL RELATOR, GENERADA EN EL SERVIDOR.
 *
 * POR QUE CAMBIO
 *
 * Antes la voz se generaba en el propio aparato (ver `lib/voz-local.ts`) y eso tenia dos problemas que
 * se veian justo al aire:
 *
 *  1. Habia que bajar el modelo (~114 MB) a cada telefono, y hasta que terminaba no habia relato.
 *  2. **Lo que importa**: si la voz no estaba lista al salir al aire, el relato caia al respaldo del
 *     aparato (`speechSynthesis`), y esa voz sale por el parlante SIN pasar por el motor de sonido. Al
 *     canal solo llega lo que pasa por el motor. Resultado: el sorteo transmitia con el video bien y el
 *     canal mudo -lo que el dueño reporto como "no tiene sonido el sorteo"-.
 *
 * Ahora el texto se convierte UNA vez en el servidor, con voz argentina elegida por nosotros, y queda
 * guardado. Aca solo se baja el audio ya hecho. Entonces:
 *  - La voz SIEMPRE entra al video, porque es un audio que pasa por el motor de sonido.
 *  - No hay espera al salir al aire ni modelo que bajar en el telefono.
 *  - El tono es nuestro y no el que ofrezca el aparato.
 *
 * POR QUE LA VOZ SIGUE SIENDO DINAMICA
 *
 * Lo que se pide al servidor son los TEXTOS que la app ya calculo con `piezasDelRelato`, que es la misma
 * funcion que arma la frase para cualquier formato de torneo -zonas, llaves, copa, liga, mundiales-.
 * El servidor no sabe nada de torneos: convierte lo que le mandan. Asi no hay dos listas de frases que
 * se puedan desincronizar, y si mañana se agrega un formato nuevo, la voz lo sigue sola.
 *
 * POR QUE PASA POR LA APP Y NO VA DERECHO AL MOTOR DE VOZ
 *
 * Dos motivos. Uno tecnico: una pagina `https` no puede pedir audio por `http` (el navegador lo bloquea
 * por contenido mixto). Y uno de seguridad: la clave del motor de voz no tiene por que viajar al
 * telefono; vive en el servidor de la app.
 *
 * REGLA QUE NO CAMBIA: nada de esto puede romper el sorteo. Todo va con limite de tiempo y, si el motor
 * de voz no responde, se devuelve "sin-voz" y el relato sigue con el respaldo del aparato, como antes.
 * El sorteo nunca se queda sin relator; lo peor que puede pasar es que el canal no escuche la voz.
 */

type EstadoVoz = "sin-empezar" | "bajando" | "generando" | "lista" | "sin-voz";

export type VozDelServidor = {
  estado: () => EstadoVoz;
  progreso: () => number;
  /** Prepara las piezas: pide al servidor las que falten y las guarda por clave. */
  preparar: (piezas: Array<{ clave: string; texto: string }>) => Promise<EstadoVoz>;
  /** La pieza ya descargada, lista para sonar. */
  pieza: (clave: string) => Blob | null;
  /** Cuantas piezas tiene guardadas. */
  cuantas: () => number;
};

/** Cada cuanto se vuelve a preguntar. El servidor genera en segundo plano y avisa cuantas faltan. */
const ESPERA_ENTRE_PEDIDOS = 3500;

/** Tope de espera: pasado esto se sigue con lo que haya. Generar 20 frases tarda ~1,5 minutos. */
const TOPE_DE_ESPERA = 5 * 60 * 1000;

/** El servidor no puede tardar mas que esto en contestar un pedido: contesta con lo que tiene. */
const TOPE_DEL_PEDIDO = 30000;

let instancia: VozDelServidor | null = null;

/** De base64 a Blob, que es lo que come el motor de sonido. */
function aBlob(base64: string): Blob {
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
  return new Blob([bytes], { type: "audio/wav" });
}

export function vozDelServidor(): VozDelServidor {
  if (instancia) return instancia;

  let estado: EstadoVoz = "sin-empezar";
  /** clave -> audio listo. */
  const audios = new Map<string, Blob>();
  /** clave -> texto, y al reves: el servidor contesta por texto, no por clave. */
  const textos = new Map<string, string>();
  const clavesPorTexto = new Map<string, string[]>();
  let enCurso: Promise<EstadoVoz> | null = null;
  /** Si el servidor no contesta, se usa el motor del aparato. Tambien llega al canal. */
  let respaldo: { pieza: (clave: string) => Blob | null } | null = null;

  /**
   * EL RESPALDO DEL APARATO, PARA CUANDO EL SERVIDOR NO ESTA.
   *
   * El motor del aparato (`lib/voz-local.ts`) sigue existiendo y sigue sirviendo: tambien genera un
   * audio que pasa por el motor de sonido, o sea que tambien llega al canal. Es mas lento y hay que
   * bajarle el modelo, pero es mejor que quedarse sin relato. Se carga con `import(...)` para que la
   * app no engorde por quien nunca transmite un sorteo.
   */
  async function probarElRespaldo(piezas: Array<{ clave: string; texto: string }>): Promise<EstadoVoz> {
    try {
      const modulo = await import("@/lib/voz-local");
      const aparato = modulo.vozLocal();
      if (aparato) {
        const resultado = await aparato.preparar(piezas);
        if (resultado === "lista") {
          respaldo = aparato;
          estado = "lista";
          return estado;
        }
      }
    } catch {
      // Sin respaldo: se sigue con la voz del aparato, que se escucha donde estas.
    }
    estado = "sin-voz";
    return estado;
  }

  function guardar(piezas: Array<{ clave: string; texto: string }>) {
    textos.clear();
    clavesPorTexto.clear();
    for (const pieza of piezas) {
      textos.set(pieza.clave, pieza.texto);
      const previas = clavesPorTexto.get(pieza.texto) ?? [];
      previas.push(pieza.clave);
      clavesPorTexto.set(pieza.texto, previas);
    }
  }

  async function unPedido(): Promise<{ listas: Record<string, string>; faltan: number } | null> {
    const reloj = new AbortController();
    const alarma = window.setTimeout(() => reloj.abort(), TOPE_DEL_PEDIDO);
    try {
      const respuesta = await fetch("/api/live/voz", {
        body: JSON.stringify({ textos: [...textos.values()] }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
        signal: reloj.signal
      });
      if (!respuesta.ok) return null;
      const datos = (await respuesta.json()) as { listas?: Record<string, string>; faltan?: number };
      return { faltan: datos.faltan ?? 0, listas: datos.listas ?? {} };
    } catch {
      return null;
    } finally {
      window.clearTimeout(alarma);
    }
  }

  async function preparar(piezas: Array<{ clave: string; texto: string }>): Promise<EstadoVoz> {
    guardar(piezas);
    if (!piezas.length) return estado;

    // Si ya estan todas -lo normal a partir del segundo pedido-, no se pide nada.
    if (piezas.every((pieza) => audios.has(pieza.clave))) {
      estado = "lista";
      return estado;
    }

    if (enCurso) return enCurso;

    estado = "bajando";
    enCurso = (async () => {
      const limite = Date.now() + TOPE_DE_ESPERA;
      let fallos = 0;
      while (Date.now() < limite) {
        const respuesta = await unPedido();
        if (!respuesta) {
          fallos += 1;
          // Dos pedidos seguidos sin respuesta: el motor de voz no esta. Se sigue con el respaldo.
          if (fallos >= 2) {
            enCurso = null;
            return await probarElRespaldo(piezas);
          }
          await new Promise((seguir) => window.setTimeout(seguir, ESPERA_ENTRE_PEDIDOS));
          continue;
        }
        fallos = 0;
        for (const [texto, base64] of Object.entries(respuesta.listas)) {
          for (const clave of clavesPorTexto.get(texto) ?? []) audios.set(clave, aBlob(base64));
        }
        if (respuesta.faltan <= 0) {
          estado = "lista";
          enCurso = null;
          return estado;
        }
        // Mientras el servidor genera, que la pantalla lo diga.
        estado = "generando";
        await new Promise((seguir) => window.setTimeout(seguir, ESPERA_ENTRE_PEDIDOS));
      }
      enCurso = null;
      // Se acabo el tiempo: con lo que haya se sigue, y si no hay nada, el respaldo del aparato.
      if (audios.size) {
        estado = "lista";
        return estado;
      }
      return await probarElRespaldo(piezas);
    })();

    return enCurso;
  }

  instancia = {
    cuantas: () => audios.size,
    estado: () => estado,
    pieza: (clave: string) => audios.get(clave) ?? respaldo?.pieza(clave) ?? null,
    preparar,
    progreso: () => (textos.size ? audios.size / textos.size : 0)
  };
  return instancia;
}
