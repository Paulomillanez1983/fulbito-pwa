import { flushSync } from "react-dom";

/*
  Transicion de vista y tacto para los cambios de pantalla de adentro de la app.

  QUE ES ESTO

  La API de transiciones de vista le pide al navegador una foto de la pantalla antes y despues de
  un cambio, y anima el paso de una a la otra. El resultado se siente como una app nativa y no como
  una pagina que se reemplaza de golpe. Es la misma API que usan los navegadores para las
  transiciones entre documentos, pero aca se usa dentro de la misma pantalla, porque la app cambia
  de pestana sin cambiar de URL.

  POR QUE `flushSync`

  React agrupa los cambios de estado: si se llama a `setActive` y se devuelve, el navegador todavia
  no dibujo nada nuevo cuando saca la foto, y la transicion sale vacia. Hay que forzar el dibujo
  sincronico adentro del callback. Es el error clasico de esta API, y por eso `flushSync` esta aca
  y no en quien llama.

  POR QUE TODO ESTA ENVUELTO

  Donde la API no existe -un navegador viejo, un WebView- o donde el sistema pide menos movimiento,
  el cambio se hace igual, sin animacion. Nunca se pierde la funcionalidad por una animacion.
*/

type DocumentoConTransicion = Document & {
  startViewTransition?: (cambio: () => void) => unknown;
};

function pideMenosMovimiento() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

function puedeTransicionar() {
  if (typeof document === "undefined" || pideMenosMovimiento()) return false;
  return typeof (document as DocumentoConTransicion).startViewTransition === "function";
}

/**
 * Aplica un cambio de estado envuelto en una transicion de vista.
 *
 * `cambio` tiene que ser IDEMPOTENTE: si el navegador falla al arrancar la transicion se vuelve a
 * llamar afuera. Los cambios de pantalla de esta app fijan un valor -una pestana, una fecha, una
 * vista- asi que volver a aplicarlos no cambia nada.
 */
export function conTransicionDeVista(cambio: () => void) {
  if (!puedeTransicionar()) {
    cambio();
    return;
  }
  try {
    (document as DocumentoConTransicion).startViewTransition?.(() => {
      flushSync(cambio);
    });
  } catch {
    cambio();
  }
}

/**
 * Un latido corto al tocar algo que cambia de pantalla.
 *
 * Es lo que hace que un boton se sienta fisico en el telefono. En la computadora, o en un telefono
 * sin vibrador, `vibrate` no existe y no pasa nada.
 */
export function latidoAlTocar(patron: number | number[] = 7) {
  try {
    navigator.vibrate?.(patron);
  } catch {
    /* Que un telefono no vibre no es un error: es un telefono sin vibrador. */
  }
}
