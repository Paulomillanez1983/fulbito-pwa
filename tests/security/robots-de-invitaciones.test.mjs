import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  LOS RASTREADORES DE VISTA PREVIA PUEDEN LEER LOS ENLACES DE INVITACION.

  LO QUE SE MIDIO EL 06/10/2026, con el Depurador de Meta sobre los enlaces reales de produccion:

      /f/bn15-muwt5snp-4i3g ....... 403 · sin og:image · tarjeta EN BLANCO
      /i/64eca9f8...  ............. 403 · sin og:image · tarjeta EN BLANCO
      /e/los-cracks-del-fuchibol .. 200 · imagen visible

  Y el reporte de Meta decia el motivo: "This response code could be due to a robots.txt block.
  Please allowlist facebookexternalhit on your sites robots.txt config".

  La causa era nuestra: `Disallow: /i/` y `Disallow: /f/` en la regla de `*`. Esa regla se escribio
  para que un buscador no indexe enlaces con token, y de paso dejaba afuera al rastreador que arma la
  vista previa -WhatsApp, Instagram y Facebook usan el mismo, `facebookexternalhit`-. El enlace se
  compartia y no mostraba nada, sin ningun error visible en la aplicacion.

  QUE PROTEGE ESTA PRUEBA
    1. Que los rastreadores de vista previa sigan teniendo permiso en `/i/` y `/f/`.
    2. Que los BUSCADORES sigan sin poder indexar esos enlaces, que es para lo que estaba la regla.
    3. Que no se sume una segunda forma de cerrar la puerta: hoy esas paginas no declaran `robots` en
       sus metadatos, y agregarlo hay que decidirlo con esta prueba delante, porque son justo los
       enlaces que se comparten a mano.
*/
describe("los rastreadores de vista previa pueden leer los enlaces de invitacion", () => {
  const robots = read("app/robots.ts");

  it("WhatsApp, Instagram y Facebook estan permitidos en /i/ y /f/", () => {
    assert.match(robots, /userAgent: RASTREADORES_DE_VISTA_PREVIA/);
    assert.match(robots, /allow: \["\/i\/", "\/f\/"\]/);
    for (const agente of ["facebookexternalhit", "WhatsApp", "Twitterbot", "LinkedInBot", "TelegramBot", "Discordbot", "Slackbot"]) {
      assert.match(robots, new RegExp(`"${agente}"`), `${agente} tiene que estar en la lista`);
    }
  });

  it("los buscadores siguen sin poder indexar los enlaces con token", () => {
    // La regla de `*` conserva las dos prohibiciones, y son las ULTIMAS de su lista.
    assert.match(robots, /userAgent: "\*"/);
    assert.match(
      robots,
      /"\/consentimiento\/",\s*"\/i\/",\s*"\/f\/"\s*\]/,
      "los enlaces con token no se indexan: para eso estaba la regla que bloqueaba la vista previa"
    );
  });

  it("los buscadores siguen sin indexar las paginas: `index: false, follow: false`", () => {
    /*
      Son DOS puertas distintas y conviene no confundirlas:
        - `robots.txt` es la que mira el rastreador ANTES de pedir la pagina. Es la que estaba cerrada
          para WhatsApp/Instagram/Facebook, y la que se abre arriba solo para ellos.
        - El `robots` de los metadatos es la que mira un BUSCADOR para decidir si indexa. Esa sigue
          cerrada, y tiene que seguir: son enlaces con token.
      Que el rastreador de la vista previa lea estas paginas o no -teniendo permiso en robots.txt- se
      mide aparte, con el Depurador de Meta. Lo que fija esta prueba es que el indice de los buscadores
      no se abre por haber arreglado lo otro.
    */
    for (const pagina of ["app/f/[code]/page.tsx", "app/i/[code]/page.tsx"]) {
      assert.match(read(pagina), /robots:\s*\{\s*index: false,\s*follow: false/, `${pagina} tiene que seguir sin indexarse`);
    }
  });
});
