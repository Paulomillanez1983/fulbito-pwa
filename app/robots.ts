import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

/**
 * QUE SE INDEXA Y QUE NO
 *
 * Hasta ahora el sitio no tenia `robots.txt` ni sitemap: respondian 404 los cinco. La portada ya
 * traia Open Graph completo, asi que estaba todo listo para compartirse, pero nada le decia a un
 * buscador que existia.
 *
 * Lo que SI se indexa: la portada, las fichas publicas (profe, cancha y torneo), las opiniones, el
 * contacto y los cuatro documentos legales. Las fichas publicas son, ademas, el motor de crecimiento
 * del producto: el profe pega su enlace en la bio de Instagram o en el grupo del club y esa visita
 * es la que llena el mapa. Sin sitemap, ese enlace solo funciona cuando alguien lo comparte.
 *
 * Lo que NO se indexa, y por que:
 *   - `/app` sin sesion REDIRIGE a la portada. Indexarlo seria indexar un redirect.
 *   - `/admin` y `/admin/*` estan detras de un rol.
 *   - `/api/` no es contenido.
 *   - `/mis-canchas`, `/obs/`, `/overlay/`, `/transmitir/`, `/open-external` son pantallas de trabajo.
 *   - `/i/`, `/f/`, `/consentimiento/` cuelgan de un token: son enlaces privados de invitacion y de
 *     autorizacion. Que un buscador los rastree no aporta nada y expone direcciones que no son
 *     publicas.
 */
/**
 * LOS RASTREADORES QUE SOLO MIRAN PARA ARMAR LA VISTA PREVIA.
 *
 * POR QUE ESTA LISTA, Y POR QUE ESTO NO ES LO MISMO QUE ABRIR EL SITIO A LOS BUSCADORES.
 *
 * Medido el 06/10/2026 con el Depurador de Meta, sobre los enlaces reales de produccion:
 *
 *   https://fulbitoarena.com.ar/f/bn15-muwt5snp-4i3g ....... 403, sin og:image, tarjeta EN BLANCO
 *   https://fulbitoarena.com.ar/i/64eca9f8...  ............. 403, sin og:image, tarjeta EN BLANCO
 *   https://fulbitoarena.com.ar/e/los-cracks-del-fuchibol .. 200, imagen visible
 *
 * Y el propio reporte de Meta decia el motivo: "This response code could be due to a robots.txt block.
 * Please allowlist facebookexternalhit on your sites robots.txt config".
 *
 * Es exactamente lo que pasaba: `Disallow: /i/` y `Disallow: /f/` en la regla de `*` -que se puso para
 * que un buscador no indexe enlaces con token- tambien dejaba afuera al rastreador que arma la vista
 * previa. WhatsApp, Instagram y Facebook usan el MISMO (`facebookexternalhit`). Resultado: el enlace se
 * compartia y no mostraba nada, sin ningun error visible en la app.
 *
 * LO QUE SI SIGUE CERRADO: los buscadores. En `robots.txt`, cuando un rastreador coincide con un grupo
 * mas especifico, usa ESE grupo y ninguno mas. `Googlebot` y compania no estan en esta lista, asi que
 * siguen con la regla de `*`: `/i/` y `/f/` continuan sin indexarse. No se abre nada para ellos.
 */
const RASTREADORES_DE_VISTA_PREVIA = [
  "facebookexternalhit", // WhatsApp, Instagram y Facebook: mismo rastreador
  "WhatsApp",
  "Twitterbot",
  "LinkedInBot",
  "TelegramBot",
  "Discordbot",
  "Slackbot"
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: RASTREADORES_DE_VISTA_PREVIA,
        allow: ["/i/", "/f/"],
        // Ni siquiera estos tienen por que entrar a lo que no se comparte.
        disallow: ["/admin", "/admin/", "/api/"]
      },
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/app",
          "/admin",
          "/admin/",
          "/api/",
          "/mis-canchas",
          "/open-external",
          "/obs/",
          "/overlay/",
          "/transmitir/",
          "/consentimiento/",
          "/i/",
          "/f/"
        ]
      }
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl
  };
}
