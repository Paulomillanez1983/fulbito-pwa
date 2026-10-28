import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const raiz = process.cwd();
const leer = (ruta) => readFileSync(join(raiz, ruta), "utf8");

const PANTALLA = leer("components/arena-experience.tsx");
const AMISTOSO = leer("components/friendly-match-detail.tsx");
const PAGINA = leer("app/transmitir/[id]/page.tsx");
const PUENTE = leer("app/api/live/puente/whip/route.ts");
const MOTOR = leer("lib/live.ts");

/*
  UN SOLO CAMINO PARA SALIR EN VIVO (28/10/2026).

  ===========================================================================
  LA REGLA DEL DUEÑO
  ===========================================================================
  Textual, y ya escrita en `lib/live.ts:286-288`:

    "el funcionamiento que tiene en Amistoso tiene que funcionar para todo: torneo, liga, todo.
     Todos los partidos que se generen en la aplicacion tienen que funcionar de la misma forma que
     funciona en Amistoso"

  ===========================================================================
  LO QUE HABIA
  ===========================================================================
  El motor ya era uno solo: `auto-create` acepta torneo o amistoso, el puente WHIP resuelve las dos
  tablas y la pantalla `/transmitir/[id]` ya pide el permiso del torneo cuando el partido es de torneo.
  Lo unico distinto era la PUERTA: el amistoso tenia dos botones que llevaban a esa pantalla; el torneo
  tenia un formulario que creaba el vivo y mostraba dirección y clave, como si hubiera que transmitir
  desde una computadora con OBS.

  ===========================================================================
  LO QUE ESTE TEST FIJA
  ===========================================================================
  1. El torneo entra a la MISMA pantalla que el amistoso, con el id del partido.
  2. La pantalla resuelve las dos tablas (amistoso y partido de torneo).
  3. El puente acepta un partido de torneo.
  4. El permiso del torneo no puede quedar por debajo del de un amistoso (la fila es un piso).
  5. Nadie agrega un segundo camino: no hay otra pantalla de transmisión además de `/transmitir`.
 */

describe("el torneo entra por la misma puerta que el amistoso", () => {
  it("la pantalla del torneo ofrece ir a transmitir con el id del partido", () => {
    assert.match(PANTALLA, /className="live-match-direct" href=\{`\/transmitir\/\$\{match\.id\}`\}/);
  });

  it("el enlace solo aparece para quien puede crear y si el vivo no existe todavía", () => {
    assert.match(PANTALLA, /\{canCreate && !liveEvent \? \(/);
  });

  it("el amistoso va a la misma dirección", () => {
    assert.match(AMISTOSO, /window\.location\.assign\(`\/transmitir\/\$\{match\.id\}`\)/);
  });
});

describe("la pantalla y el puente son de los dos", () => {
  it("la pantalla busca primero el amistoso y después el partido de torneo", () => {
    assert.match(PAGINA, /\.from\("friendly_matches"\)/);
    assert.match(PAGINA, /\.from\("matches"\)/);
  });

  it("el puente acepta el partido de un torneo", () => {
    assert.match(PUENTE, /matchId/);
    assert.match(PUENTE, /tournamentId/);
  });

  it("el permiso del torneo es un piso, no un techo", () => {
    /* Si alguien vuelve a `permission ?? permisoDelOrganizador`, un torneo con fila vieja puede quedar
       PEOR que un amistoso: es exactamente lo que pasó el 14/10/2026 y lo que el dueño pidió evitar. */
    assert.match(MOTOR, /const permisoEfectivo: LiveStreamPermission = permission/);
    assert.match(MOTOR, /Math\.max\(permisoDelOrganizador\.max_streams_per_day/);
    assert.match(MOTOR, /Math\.max\(permisoDelOrganizador\.max_streams_per_week/);
    /* Se mira el CÓDIGO, no los comentarios: la nota de arriba nombra el patrón viejo para explicar por
       qué se cambió, y buscarlo en el archivo entero daría un falso positivo. */
    const codigo = MOTOR.split(/\r?\n/).filter((linea) => !/^\s*(\*|\/\*|\/\/)/.test(linea)).join("\n");
    assert.doesNotMatch(codigo, /permission \?\? permisoDelOrganizador/);
  });
});

describe("no hay una segunda pantalla de transmisión", () => {
  it("el único destino es /transmitir/", () => {
    const destinos = [...AMISTOSO.matchAll(/"\/transmitir\/" \+|`\/transmitir\/\$\{/g)];
    assert.ok(destinos.length >= 1, "el amistoso dejó de apuntar a /transmitir");
    assert.doesNotMatch(PANTALLA, /\/enviar\/|\/salir-en-vivo\//);
  });
});
