/**
 * LEER EL DÍA ANTES DE PUBLICAR (22/10/2026).
 *
 * La idea: si todo el mundo está hablando de la tormenta, una publicación que ignora la tormenta
 * se siente fuera de lugar. El motor mira el clima de Córdoba y, cuando hay lluvia fuerte, elige la
 * pieza que tiene sentido en ese día —canchas, turnos, "¿se juega igual?"— y prefiere las fotos de
 * cancha nocturna o de interiores.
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

/** Decisión a partir de los números. Separada para poder probarla sin salir a internet. */
export function planificar(probabilidad, milimetros) {
  const lluvia = Number(probabilidad) >= 50 || Number(milimetros) >= 2;
  if (!lluvia) {
    return { tema: "normal", lluvia: false, probabilidad: Number(probabilidad) || 0, pilar: null, fotos: [], sticker: null };
  }
  return {
    tema: "lluvia",
    lluvia: true,
    probabilidad: Number(probabilidad) || 0,
    pilar: "cancha",
    fotos: FOTOS_DE_LLUVIA,
    /* Una pregunta, no una afirmación: no prometemos nada sobre el estado de ninguna cancha. */
    sticker: "¿se juega igual?"
  };
}

export async function leerContexto() {
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${CORDOBA.lat}&longitude=${CORDOBA.lon}` +
      `&daily=precipitation_probability_max,precipitation_sum&timezone=America%2FArgentina%2FCordoba&forecast_days=2`;
    const respuesta = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!respuesta.ok) throw new Error(`clima ${respuesta.status}`);
    const datos = await respuesta.json();
    const probabilidad = datos?.daily?.precipitation_probability_max?.[0] ?? 0;
    const milimetros = datos?.daily?.precipitation_sum?.[0] ?? 0;
    const clima = planificar(probabilidad, milimetros);

    /* La lluvia manda porque es local y concreta. Si no llueve, se mira de qué se habla. */
    if (clima.lluvia) return clima;

    const noticia = await leerNoticias();
    if (noticia) return { ...noticia, lluvia: false, probabilidad: clima.probabilidad, fuente: "noticias" };

    return clima;
  } catch (error) {
    /* Sin dato no se inventa nada: se publica como siempre. */
    console.log(`Contexto sin datos (${error.message}). Se sigue con el sorteo normal.`);
    return { tema: "sin-datos", lluvia: false, probabilidad: 0, pilar: null, fotos: [], sticker: null };
  }
}
