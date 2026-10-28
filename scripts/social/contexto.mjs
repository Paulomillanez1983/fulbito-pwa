/**
 * LEER EL DÍA ANTES DE PUBLICAR (22/10/2026 · ampliado 23/10/2026).
 *
 * La idea: si todo el mundo está hablando de la tormenta, una publicación que ignora la tormenta
 * se siente fuera de lugar. El motor mira el clima de Córdoba y, cuando hay un hecho concreto
 * (lluvia, calor, frío, viento), elige la pieza que tiene sentido en ese día.
 *
 * AHORA LEE CUATRO COSAS, NO UNA: lluvia, máxima, mínima y viento. El calor de enero no es el mismo
 * contexto que la lluvia de octubre, y el motor lo trataba igual (nada). Los cuatro hechos viajan al
 * prompt de la imagen vía `brief.mjs`.
 *
 * Lo que este módulo NO hace: escribir noticias ni inventar datos. Solo lee una fuente real (el
 * pronóstico) y devuelve una decisión. Si la fuente falla, vuelve al comportamiento normal: una
 * publicación sin contexto es mejor que una publicación con un dato inventado.
 *
 * El chiste es que sea subliminal: no se dice "hay tormenta", se muestra la cancha iluminada y la
 * pregunta de si se juega igual. El que organiza lo entiende solo.
 */

import { leerNoticias } from "./noticias.mjs";

const CORDOBA = { lat: -31.4201, lon: -64.1888 };

const FOTOS_DE_LLUVIA = [
  "cancha-noche-luces.jpg",
  "cancha-sintetica-aerea.jpg",
  "hombres-futsal-noche.jpg",
  "mujeres-futsal-vestuario.jpg",
  "vestuario-camisetas.jpg"
];

const FOTOS_DE_CALOR = [
  "cancha-barrial-atardecer.jpg",
  "mujeres-futsal-accion.jpg",
  "jugador-botines.jpg",
  "mujeres-sprint.jpg",
  "arco-atardecer.jpg"
];

const FOTOS_DE_FRIO = [
  "cancha-noche-luces.jpg",
  "vestuario-camisetas.jpg",
  "hombres-futsal-noche.jpg",
  "equipo-huddle.jpg"
];

const FOTOS_DE_VIENTO = [
  "cancha-sintetica-aerea.jpg",
  "partido-aereo.jpg",
  "tribuna-barrial.jpg",
  "cancha-barrial-atardecer.jpg"
];

/**
 * Decisión a partir de los números. Separada para poder probarla sin salir a internet.
 * Los umbrales son deliberadamente altos: un día de 29° no es "ola de calor".
 */
export function planificar(probabilidad, milimetros, maxima = null, viento = null) {
  const lluvia = Number(probabilidad) >= 50 || Number(milimetros) >= 2;
  const base = {
    probabilidad: Number(probabilidad) || 0,
    milimetros: Number(milimetros) || 0,
    maxima: Number.isFinite(Number(maxima)) ? Number(maxima) : null,
    viento: Number.isFinite(Number(viento)) ? Number(viento) : null,
    lluvia: false,
    pilar: null,
    fotos: [],
    sticker: null
  };

  if (lluvia) {
    return {
      ...base,
      tema: "lluvia",
      lluvia: true,
      pilar: "cancha",
      fotos: FOTOS_DE_LLUVIA,
      /* Una pregunta, no una afirmación: no prometemos nada sobre el estado de ninguna cancha. */
      sticker: "llueve · ¿se juega igual?",
      hecho: `probabilidad de lluvia ${base.probabilidad}% en Córdoba`
    };
  }

  if (base.maxima !== null && base.maxima >= 30) {
    return {
      ...base,
      tema: "calor",
      fotos: FOTOS_DE_CALOR,
      sticker: `${Math.round(base.maxima)}° · ¿a qué hora jugás?`,
      hecho: `${Math.round(base.maxima)}° de máxima en Córdoba`
    };
  }

  if (base.maxima !== null && base.maxima <= 10) {
    return {
      ...base,
      tema: "frio",
      fotos: FOTOS_DE_FRIO,
      sticker: `${Math.round(base.maxima)}° · se juega igual`,
      hecho: `${Math.round(base.maxima)}° de máxima en Córdoba`
    };
  }

  if (base.viento !== null && base.viento >= 35) {
    return {
      ...base,
      tema: "viento",
      fotos: FOTOS_DE_VIENTO,
      sticker: "viento · ¿se suspende?",
      hecho: `viento de ${Math.round(base.viento)} km/h en Córdoba`
    };
  }

  return { ...base, tema: "normal" };
}

export async function leerContexto() {
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${CORDOBA.lat}&longitude=${CORDOBA.lon}` +
      `&daily=precipitation_probability_max,precipitation_sum,temperature_2m_max,wind_speed_10m_max` +
      `&timezone=America%2FArgentina%2FCordoba&forecast_days=2`;
    const respuesta = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!respuesta.ok) throw new Error(`clima ${respuesta.status}`);
    const datos = await respuesta.json();
    const probabilidad = datos?.daily?.precipitation_probability_max?.[0] ?? 0;
    const milimetros = datos?.daily?.precipitation_sum?.[0] ?? 0;
    const maxima = datos?.daily?.temperature_2m_max?.[0] ?? null;
    const viento = datos?.daily?.wind_speed_10m_max?.[0] ?? null;
    const clima = planificar(probabilidad, milimetros, maxima, viento);
    console.log(`Clima Córdoba: ${clima.tema} (${clima.hecho ?? `${clima.probabilidad}% de lluvia`}).`);

    /* PRIMERO DE QUÉ SE HABLA, DESPUÉS EL CLIMA (27/10/2026).
       Estaba al revés: si llovía, el clima mandaba y no se leían las noticias. Resultado, cada día de
       lluvia la pieza hablaba de canchas y nada más —el dueño lo marcó: "no usar siempre la API del
       clima, porque si no te va a estar pasando siempre que llueve o que hay sol"—.
       Ahora la noticia manda. El clima queda como dato local: sesga las fotos hacia interiores cuando
       llueve, pero no decide el tema. Si las fuentes no responden, vuelve el clima, como siempre. */
    const noticia = await leerNoticias().catch(() => null);
    if (noticia) {
      return {
        ...noticia,
        lluvia: Boolean(clima.lluvia),
        probabilidad: clima.probabilidad,
        clima,
        fuente: "noticias"
      };
    }

    return clima;
  } catch (error) {
    /* Sin dato no se inventa nada: se publica como siempre. */
    console.log(`Contexto sin datos (${error.message}). Se sigue con el sorteo normal.`);
    return { tema: "sin-datos", lluvia: false, probabilidad: 0, pilar: null, fotos: [], sticker: null };
  }
}
