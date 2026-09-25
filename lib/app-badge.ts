"use client";

/**
 * EL GLOBO EN EL ICONO DE LA APP
 *
 * `setAppBadge` es la API del navegador que pone el numero EN EL ICONO de la app instalada (en
 * Android, en el icono del lanzador; en la computadora, en el del dock). Es distinto del
 * numerito de la campanita: ese vive adentro de la app y solo se ve con la app abierta; este
 * se ve desde afuera, en el telefono, sin abrir nada.
 *
 * Es la herramienta que corresponde para "un numero, un significado": el globo del icono dice
 * cuantas cosas te esperan, y nada mas.
 *
 * VA TODO ENVUELTO A PROPOSITO
 * La API no esta en todos lados (en el iPhone el globo del icono lo maneja el sistema y no se
 * puede pedir) y, donde esta, puede fallar sin decir nada. Un globo que no se puede actualizar
 * no puede romper ni frenar nada de la app.
 */

type NavigatorConGlobo = Navigator & {
  setAppBadge?: (contenido?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

function conGlobo(): NavigatorConGlobo | null {
  if (typeof navigator === "undefined") return null;
  const posible = navigator as NavigatorConGlobo;
  return typeof posible.setAppBadge === "function" ? posible : null;
}

/** Si el dispositivo puede mostrar el globo. Sirve para no prometer lo que no se puede. */
export function globoDisponible() {
  return conGlobo() !== null;
}

/**
 * Deja el globo del icono con la cantidad de cosas sin leer.
 *
 * Con 0 se BORRA el globo, no se muestra un 0: un cero en el icono se lee como una falla.
 */
export async function actualizarGloboDeLaApp(cantidad: number) {
  const api = conGlobo();
  if (!api) return false;

  try {
    if (cantidad > 0) {
      await api.setAppBadge?.(cantidad);
    } else {
      await api.clearAppBadge?.();
    }
    return true;
  } catch {
    return false;
  }
}

/** Un punto sin numero: "hay algo nuevo", cuando no sabemos (o no importa) cuantas son. */
export async function marcarGloboConPunto() {
  const api = conGlobo();
  if (!api) return false;
  try {
    await api.setAppBadge?.();
    return true;
  } catch {
    return false;
  }
}
