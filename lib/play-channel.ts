/**
 * EL CANAL DE PLAY, Y DONDE TERMINA LO QUE SE PUEDE HACER
 *
 * POR QUE EXISTE ESTE MODULO
 *
 * La app de Play es la misma web envuelta en un TWA: el mismo codigo, el mismo servidor. Pero las
 * reglas de Google Play NO son las mismas para las dos, y la diferencia es justamente la que decide
 * si la app se puede publicar o la retiran:
 *
 *   - En la web y en la PWA, Fulbito cobra como quiere: Mercado Pago, transferencia, cripto.
 *   - **Dentro de la app distribuida por Play, no.** La politica de pagos exige Google Play Billing
 *     para el contenido digital que se compra adentro, y prohibe -textual- *"directly linking to a
 *     webpage that could lead to an alternate payment method or using language that encourages a
 *     user to purchase the digital item outside of the app"*.
 *
 * La figura que si permite es *consumption-only*: la app deja entrar y usar lo que ya se pago en
 * otro lado, **sin ofrecer la compra**. Y permite nombrarlo, pero **sin enlace**: Google da incluso
 * el ejemplo de redaccion ("Go to our website to upgrade your subscription to Premium").
 *
 * Entonces la regla de este modulo es una sola, y va en una direccion: **si hay una duda, se
 * esconde la compra**. Esconder de mas cuesta una venta; mostrar de mas cuesta la cuenta.
 *
 * COMO SE DETECTA
 *
 * Dos señales, y cualquiera alcanza:
 *
 *   1. **El parametro de arranque.** El AAB arranca la app en `/app?source=play` (asi esta en su
 *      manifiesto, igual que el de Presupuesto Ya). Es la señal mas confiable: la pone el propio
 *      paquete, no depende de nada del navegador.
 *   2. **El referrer del TWA.** Chrome pone `android-app://<paquete>` cuando la navegacion la inicio
 *      la app instalada. Sirve para los cargues posteriores, cuando el parametro ya se perdio.
 *
 * POR QUE NO SE GUARDA EN `localStorage`
 *
 * Porque el TWA comparte el almacenamiento con el Chrome del mismo telefono: una marca guardada ahi
 * haria que la persona, despues de abrir la app de Play, **tambien dejara de ver la compra en su
 * navegador**, que es donde tiene que verla. Se recuerda por pestaña (`sessionStorage`) y, si se
 * pierde, se pierde para el lado seguro: la proxima carga se decide de nuevo.
 */

export const parametroDeCanal = "source";
export const canalDePlay = "play";

/** El paquete del AAB que va a Play. Es lo que Chrome pone como referrer cuando arranca la app. */
export const paqueteDePlay = "com.fulbitoarena.app";

/**
 * Lo que la politica SI deja decir adentro de la app.
 *
 * Informacion, no camino: dice donde se contrata y no lleva. Ni texto que empuje ("suscribite
 * ahora"), ni un boton, ni un enlace. La redaccion sigue la forma que Google da como ejemplo.
 */
export const mensajeDelCanalDePlay =
  "Tu plan se contrata desde la web de Fulbito. Aca vas a ver todo lo que ya tenes activo.";

export type SenalesDeCanal = {
  /** La direccion completa, tal como esta en el navegador. */
  url: string;
  /** `document.referrer`, o null. */
  referrer?: string | null;
};

/** El valor del parametro de canal, o null si no vino. */
export function leerParametroDeCanal(url: string): string | null {
  try {
    return new URL(url, "https://fulbitoarena.com.ar").searchParams.get(parametroDeCanal);
  } catch {
    return null;
  }
}

/** La navegacion la inicio una app instalada de Android: es la firma del TWA. */
export function vieneDeAppInstalada(referrer?: string | null): boolean {
  return typeof referrer === "string" && referrer.startsWith("android-app://");
}

/**
 * Corre la app adentro de Play.
 *
 * Alcanza con una de las dos señales. Si el referrer es de nuestra app instalada, no importa el
 * parametro; y si el parametro esta, no importa el referrer.
 */
export function esCanalDePlay(senales: SenalesDeCanal): boolean {
  if (vieneDeAppInstalada(senales.referrer)) return true;
  return leerParametroDeCanal(senales.url) === canalDePlay;
}

/**
 * La unica pregunta que tiene que hacer la pantalla antes de ofrecer comprar.
 *
 * Se escribe al reves -"se puede comprar"- y no "es de Play", para que el dia que aparezca un tercer
 * canal la respuesta siga siendo la conservadora: comprar solo en el canal de siempre, que es la web.
 */
export function sePuedeComprarAcá(senales: SenalesDeCanal): boolean {
  return !esCanalDePlay(senales);
}
