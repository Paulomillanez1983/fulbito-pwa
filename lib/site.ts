export const siteUrl = "https://fulbitoarena.com.ar";

/**
 * Vista previa de un enlace de Fulbito cuando no hay una imagen propia del partido o la
 * invitacion (por ejemplo, el enlace pelado de la app).
 *
 * POR QUE EL NOMBRE LLEVA VERSION, y no es un capricho de nombres: las redes guardan la vista
 * previa POR DIRECCION. Cambiar el contenido del archivo no cambia nada para el que ya compartio
 * ese enlace —WhatsApp, Facebook e Instagram siguen mostrando la imagen que guardaron—. La unica
 * forma de que el arreglo se vea es cambiar la direccion.
 *
 * Ya paso dos veces:
 *   - el primer archivo era una maqueta con otro logo y pantallas que no existen en la app;
 *   - este segundo tenia el logo bien pero imprimia `fulbito-pwa.vercel.app`, la direccion vieja,
 *     y siguio diciendolo despues de que el dominio propio empezo a funcionar.
 *
 * Si hay que rehacer la tarjeta otra vez, se sube a `-v3` y se actualizan TODAS las referencias
 * (`app/layout.tsx`, `app/manifest.ts`, `public/sw.js`): el test de vista previa las recorre.
 */
export const defaultSocialImageUrl = `${siteUrl}/og-fulbito-arena-v2.jpg`;
