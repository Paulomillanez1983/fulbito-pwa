import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  EL RASTREADOR QUE ARMA LA VISTA PREVIA TIENE QUE PODER ENTRAR A LAS INVITACIONES.

  MEDIDO EL 06/10/2026 CON EL DEPURADOR DE META, sobre las direcciones reales de produccion y con la
  misma sesion, en la misma corrida:

    https://fulbitoarena.com.ar/f/bn15-muwt5snp-4i3g ....... 403, SIN og:image, tarjeta EN BLANCO
    https://fulbitoarena.com.ar/i/64eca9f8...  ............. 403, SIN og:image, tarjeta EN BLANCO
    https://fulbitoarena.com.ar/e/los-cracks-del-fuchibol .. 200, imagen VISIBLE

  Y el propio reporte de Meta nombro la causa, sin que hubiera que adivinarla: "This response code could
  be due to a robots.txt block. Please allowlist facebookexternalhit on your sites robots.txt config".

  Era exactamente eso. El `Disallow: /i/` y `Disallow: /f/` que se puso para que un buscador no indexe
  los enlaces con token tambien dejaba afuera al rastreador que arma la vista previa —y WhatsApp,
  Instagram y Facebook usan el MISMO—. El enlace se compartia y no mostraba nada, sin ningun error
  visible en la aplicacion.

  LO QUE PROTEGE ESTA PRUEBA
    1. Que la lista de rastreadores de vista previa exista y permita `/i/` y `/f/`.
    2. Que los BUSCADORES sigan afuera: la regla de `*` no se puede aflojar. Eso no es un detalle de
       estilo: un enlace con token indexado es un enlace privado publicado.
    3. Que el permiso nuevo no se convierta en un permiso general: ni estos rastreadores entran a
       `/admin` ni a `/api/`.
*/

const RASTREADORES = [
  "facebookexternalhit", // WhatsApp, Instagram y Facebook
  "WhatsApp",
  "Twitterbot",
  "LinkedInBot",
  "TelegramBot",
  "Discordbot",
  "Slackbot"
];

describe("robots: el rastreador de la vista previa entra a las invitaciones", () => {
  const robots = read("app/robots.ts");

  it("hay un grupo de rastreadores de vista previa, y puede entrar a /i/ y /f/", () => {
    assert.match(robots, /const RASTREADORES_DE_VISTA_PREVIA = \[/);
    for (const agente of RASTREADORES) {
      assert.match(robots, new RegExp(`"${agente}"`), `${agente} tiene que estar en la lista`);
    }
    assert.match(robots, /userAgent: RASTREADORES_DE_VISTA_PREVIA,\s*allow: \["\/i\/", "\/f\/"\]/);
  });

  it("los BUSCADORES siguen sin poder indexar los enlaces con token", () => {
    /* La regla de `*` se deja como estaba: es la que mantiene a Google fuera de `/i/` y `/f/`.
       En robots.txt, un rastreador usa el grupo MAS ESPECIFICO que coincide y ninguno mas, asi que
       Googlebot -que no esta en la lista de arriba- sigue cayendo en esta regla. */
    const desdeGenerica = robots.slice(robots.indexOf('userAgent: "*"'));
    assert.match(desdeGenerica, /"\/i\/"/);
    assert.match(desdeGenerica, /"\/f\/"/);
    assert.match(desdeGenerica, /disallow: \[/);
  });

  it("el permiso nuevo no se convierte en permiso general", () => {
    const grupoSocial = robots.slice(
      robots.indexOf("userAgent: RASTREADORES_DE_VISTA_PREVIA"),
      robots.indexOf('userAgent: "*"')
    );
    assert.match(grupoSocial, /disallow: \["\/admin", "\/admin\/", "\/api\/"\]/);
  });
});
