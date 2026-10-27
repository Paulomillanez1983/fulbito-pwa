import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (p) => readFileSync(join(root, p), "utf8").replace(/\r\n/g, "\n");
const ORQUESTADOR = "scripts/social/publicar-si-corresponde.mjs";

/*
  NO SE REPUBLICA Y NO SE PIERDE UNA RED.

  El comportamiento está probado en `tests/logic/estado-publicacion.test.mjs`. Acá se fija la
  ESTRUCTURA del orquestador, porque el defecto original era de orden de las instrucciones, no de
  lógica:

    · el `catch` cortaba el proceso ANTES de escribir el estado  → duplicado al día siguiente
    · el estado se decidía con una sola red                     → Facebook no se reintentaba nunca
*/

describe("el orquestador de publicación no duplica ni esconde fallos", () => {
  it("el estado se escribe aunque el publicador reviente", () => {
    const codigo = read(ORQUESTADOR);
    /* Del `let revento` hasta la lectura del estado: el tramo donde vive el try/catch que importa.
       (El archivo tiene otro catch antes, el del PNG, que sí sale con `process.exit(0)` a propósito.) */
    const bloqueCatch = codigo.slice(
      codigo.indexOf("let revento = false"),
      codigo.indexOf("console.log(salida.trim())")
    );

    assert.match(bloqueCatch, /revento = true/, "el catch tiene que anotar el fallo, no salir");
    /* Se mira el código, no los comentarios: el comentario del catch NOMBRA el `process.exit` que se
       sacó, y una aserción ingenua se estaría peleando con su propia explicación. */
    assert.ok(
      !/^\s*process\.exit\(/m.test(bloqueCatch),
      "si el catch corta antes de escribir el estado, la próxima pasada vuelve a publicar: duplicado"
    );
    assert.match(
      bloqueCatch,
      /error\.stdout/,
      "tiene que recuperar la salida parcial: es lo único que dice qué red ya salió"
    );

    const escribe = codigo.indexOf("writeFileSync(estadoRuta");
    const cierra = codigo.indexOf("} catch (error) {");
    assert.ok(escribe > 0 && cierra > 0 && escribe > cierra, "el estado tiene que escribirse después del catch");
  });

  it("el estado es por red, no una sola línea", () => {
    const codigo = read(ORQUESTADOR);
    assert.match(codigo, /import \{[^}]*leerRedes[^}]*\} from "\.\/estado-publicacion\.mjs"/, "no usa el lector por red");

    for (const campo of ["publicado,", "completo,", "redes,", "faltan,"]) {
      assert.ok(codigo.includes(campo), `el estado guardado no incluye ${campo}`);
    }

    /* El defecto original, textual: decidir todo con Instagram. Se busca en código de primer nivel
       (columna 0), no en los comentarios que lo explican. */
    assert.ok(!/^const ok = \/Instagram publicado\//m.test(codigo), "volvió a decidir el estado con una sola red");
  });

  it("el día incompleto sale en rojo y se nombra lo que falta", () => {
    const codigo = read(ORQUESTADOR);
    assert.match(codigo, /::warning::La publicación quedó incompleta/, "falta el aviso de día incompleto");
    assert.match(codigo, /faltan\.join\(", "\)/, "el aviso tiene que nombrar las redes que faltan");
    assert.match(codigo, /process\.exit\(revento \|\| !completo \? 1 : 0\)/, "el código de salida tiene que reflejar el estado");
  });

  it("el estado se guarda igual en el workflow aunque el paso falle", () => {
    const workflow = read(".github/workflows/social.yml");
    assert.match(
      workflow,
      /name: Guardar estado de publicación\n\s+if: always\(\)/,
      "si el guardado no corre con always(), un fallo deja el estado sin commitear y se republica"
    );
  });
});
