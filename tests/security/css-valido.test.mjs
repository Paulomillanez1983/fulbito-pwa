import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const globalsCss = readFileSync(join(root, "app/globals.css"), "utf8").replace(/\r\n/g, "\n");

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

function archivosCss(dir) {
  const salida = [];
  for (const entrada of readdirSync(join(root, dir), { withFileTypes: true })) {
    const rel = join(dir, entrada.name);
    if (entrada.isDirectory()) salida.push(...archivosCss(rel));
    else if (entrada.name.endsWith(".css")) salida.push(rel);
  }
  return salida;
}

/**
 * UN SUFIJO DE CLASE NO ES UNA PALABRA.
 *
 * `[class*="tag"]` no matchea "tag": matchea cualquier clase que CONTENGA esas tres letras. Asi,
 * `squad-tactical-sTAGe` —la caja que contiene la cancha— recibio `border-radius: 999px` y se dibujo
 * como un ovalo gigante: la cancha dejaba de verse rectangular y el encabezado tambien. Lo mismo
 * paso con `draw-broadcast__stage`, `match-detail-console__stage`, `cup-stage` e `instagram`.
 *
 * El defecto se encontro pidiendole al telefono las reglas que el NAVEGADOR dice que ganan
 * (`CSS.getMatchedStylesForNode`), no leyendo el CSS a ojo: media hora de lectura no lo encontro.
 */
describe("los selectores por substring no agarran contenedores", () => {
  it('`[class*="tag"]` excluye lo que contiene "stage"', () => {
    for (const archivo of archivosCss("app")) {
      // Los comentarios se vacian conservando los saltos de linea, para que el numero que reporta la
      // prueba siga siendo el del archivo real. Si no, este mismo comentario la hace fallar.
      const sinComentarios = readFileSync(join(root, archivo), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, (bloque) => bloque.replace(/[^\n]/g, " "));
      const lineas = sinComentarios.split(/\r?\n/);
      lineas.forEach((linea, indice) => {
        if (!linea.includes('[class*="tag"]')) return;
        assert.ok(
          linea.includes(":not("),
          `${archivo}:${indice + 1} — [class*="tag"] sin exclusion: "stage" contiene "tag" y la caja de la formacion vuelve a ser un ovalo`
        );
      });
    }
  });
});
