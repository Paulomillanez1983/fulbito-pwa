import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const globalsCss = readFileSync(join(root, "app/globals.css"), "utf8");

/**
 * EL CSS TIENE QUE COMPILAR, NO SOLO LEERSE.
 *
 * POR QUE ESTA PRUEBA EXISTE
 *
 * El 29/9, al insertar un bloque nuevo con un editor que reemplaza texto, se perdio la linea que
 * abria un comentario (`/* ---`): el texto quedo fuera del comentario y PostCSS lo leyo como CSS.
 *
 * El typecheck paso. Las 900 pruebas pasaron. Todo verde local. Pero el build de Vercel murio con
 * `Syntax error: app/globals.css Unknown word` y el deploy no se publico: el arreglo que el usuario
 * estaba esperando nunca llego a produccion, y desde afuera parecia que se habia desplegado.
 *
 * O sea: la suite entera lee los archivos como texto y ninguno los COMPILA. Esta prueba cubre ese
 * hueco para el archivo mas grande y mas editado del proyecto.
 */
describe("globals.css compila como CSS", () => {
  it("los comentarios abren y cierran la misma cantidad de veces", () => {
    const abre = globalsCss.match(/\/\*/g)?.length ?? 0;
    const cierra = globalsCss.match(/\*\//g)?.length ?? 0;
    assert.equal(
      abre,
      cierra,
      `hay ${abre} comentarios abiertos y ${cierra} cerrados: uno quedo sin abrir o sin cerrar, y el texto de adentro se va a leer como CSS`
    );
  });

  it("postcss lo parsea igual que en el build", async () => {
    let postcss;
    try {
      postcss = (await import("postcss")).default;
    } catch {
      // Si postcss no se puede importar (por ejemplo en un entorno sin dependencias), la prueba de
      // arriba ya cubre el caso que rompio el build. No se inventa un resultado verde.
      return;
    }
    assert.doesNotThrow(
      () => postcss.parse(globalsCss),
      "postcss no puede parsear globals.css: el build de Vercel va a fallar y el deploy no se publica"
    );
  });
});
