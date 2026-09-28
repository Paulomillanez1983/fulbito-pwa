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
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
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
