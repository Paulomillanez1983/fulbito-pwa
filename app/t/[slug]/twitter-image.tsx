/**
 * La misma placa del torneo, para la vista previa de X/Twitter.
 *
 * POR QUE HAY UN ARCHIVO APARTE Y NO ALCANZA CON UNO. En Next son DOS convenciones distintas:
 * `opengraph-image` alimenta `og:image` (WhatsApp, Facebook, Telegram, LinkedIn) y `twitter-image`
 * alimenta `twitter:image`. Con un solo archivo, medido en produccion, X seguia mostrando la imagen
 * generica del sitio: `twitter:image` = `/og-fulbito-arena-v2.jpg`. La placa existia, pero en X no
 * aparecia.
 *
 * POR QUE RE-EXPORTA EN VEZ DE COPIAR. El dibujo vive en un solo lugar (`opengraph-image.tsx`). Copiar
 * el dibujo aca seria tener dos placas de la misma marca que se separan en cuanto alguien toque una:
 * el mismo motivo por el que esta carpeta usa los materiales de `lib/og-assets.tsx` en vez de tener
 * los suyos.
 */
export const runtime = "nodejs";
export const alt = "Torneo publicado en Fulbito Arena";
export const size = { width: 1200, height: 630 };
export const contentType = "image/webp";

export { default } from "./opengraph-image";
