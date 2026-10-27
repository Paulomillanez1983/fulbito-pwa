import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/** El codigo, sin comentarios: las aserciones miran lo que se EJECUTA, no lo que se explica. */
function codigo(fuente) {
  return fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/**
 * EL LINK DEL PLANTEL NO VENCE, Y SI SE PUEDE REVOCAR (15/10/2026).
 *
 * DECISION DEL DUENO, textual: "no vence, pero se revoca". El link con el que el DT invita jugadores se usa
 * toda la temporada; hacerlo vencer cada 14 dias obligaba a regenerarlo y a volver a repartirlo por el grupo,
 * y el que ya lo tenia guardado se encontraba con un link muerto.
 *
 * POR QUE NO SE PUEDE CORTAR NO ES LO MISMO QUE NO VENCER. La revocacion existe desde antes y NO depende del
 * vencimiento: `PATCH` escribe `revoked_at` y el filtro de reuso descarta los revocados. Lo que cambia es
 * CUAL es el mecanismo de control: antes eran los dos, ahora es uno solo y explicito -el boton-.
 *
 * EL LIMITE DE ESTA PRUEBA, dicho para que no se lea de mas: mira la FUENTE. Que el `expires_at` sea nulo
 * esta verificado aca; que el panel muestre "sin vencimiento", los usos y el boton de revocar necesita la
 * captura en el telefono.
 */
describe("el enlace del plantel no vence, pero se revoca", () => {
  const ruta = read("app/api/invite-links/route.ts");
  const codigoRuta = codigo(ruta);

  it("el enlace del plantel se crea SIN vencimiento", () => {
    assert.match(
      codigoRuta,
      /const expiresAt = kind === "tournament_team" \? activeExpiresAt\(30\) : null;/,
      "el enlace del plantel volvio a nacer con vencimiento: el DT se va a encontrar el link muerto a mitad de temporada"
    );
  });

  it("el enlace de equipos a un torneo SI sigue venciendo", () => {
    assert.match(
      codigoRuta,
      /activeExpiresAt\(30\)/,
      "el token del torneo dejo de vencer: es para una copa con fecha, y que caduque es lo correcto"
    );
  });

  it("un vencimiento nulo cuenta como vigente, asi que el enlace se reusa", () => {
    assert.match(
      codigoRuta,
      /function isActiveDate\(value\?: string \| null\) \{\s*return !value \|\|/,
      "un enlace sin vencimiento pasaria a descartarse por 'inactivo' y cada apertura del panel crearia una fila nueva"
    );
  });

  it("se puede revocar, y la revocacion no depende del vencimiento", () => {
    assert.match(
      codigoRuta,
      /\.update\(\{ revoked_at: new Date\(\)\.toISOString\(\) \}\)/,
      "desaparecio la revocacion: sin vencimiento y sin revocar, el enlace quedaria vivo para siempre y sin control"
    );
    assert.match(
      codigoRuta,
      /if \(row\.revoked_at\) return false;/,
      "el filtro de reuso no descarta los revocados: un enlace cortado se seguiria repartiendo"
    );
  });

  it("la excepcion queda escrita junto al principio que contradice", () => {
    assert.match(
      ruta,
      /lib\/notifications\/templates\.ts:280/,
      "el principio 'Nada queda vivo para siempre' esta en otro archivo y sin este puntero alguien lo va a 'arreglar' revirtiendo esto"
    );
    assert.match(
      read("lib/notifications/templates.ts"),
      /export const inviteExpiryDays = 14;/,
      "se borro el principio en vez de declarar la excepcion: sigue valiendo para los tokens de torneo"
    );
  });
});
