/**
 * La misma placa del equipo, para la vista previa de X/Twitter.
 *
 * POR QUE HACE FALTA UN ARCHIVO APARTE. En Next son DOS convenciones distintas: `opengraph-image`
 * alimenta `og:image` (WhatsApp, Facebook, Telegram) y `twitter-image` alimenta `twitter:image`. Ya paso
 * medido con el torneo: con un solo archivo, X seguia mostrando la imagen generica del sitio. La placa
 * existia, pero en X no aparecia.
 *
 * POR QUE RE-EXPORTA EN VEZ DE COPIAR. El dibujo vive en un solo lugar (`opengraph-image.tsx`). Copiarlo
 * seria tener dos placas de la misma marca que se separan en cuanto alguien toque una.
 */
export const runtime = "nodejs";
export const alt = "Equipo de Fulbito Arena";
export const size = { width: 1200, height: 630 };
export const contentType = "image/webp";

export { default } from "./opengraph-image";
