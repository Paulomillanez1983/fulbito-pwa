import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8");

/**
 * Se le pregunta al CODIGO, no a los comentarios.
 *
 * El comentario que explica el arreglo nombra la recarga vieja y el hook nuevo; mirar el texto crudo
 * daria un falso positivo. Se filtran los comentarios -igual que en `wizard-aceptacion.test.mjs` y
 * `source-invariants.test.mjs`- para que la prueba hable del comportamiento real.
 */
const sinComentarios = (texto) =>
  texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const acciones = leer("components/arena-actions.tsx");
const accionesSin = sinComentarios(acciones);

describe("guardar en Arena refresca los datos sin recargar la pantalla", () => {
  it("no queda ninguna recarga completa de la pantalla en el codigo", () => {
    assert.doesNotMatch(
      accionesSin,
      /location\s*\.\s*reload/,
      "volvio la recarga de pantalla: al guardar se borra el mensaje y la pantalla vuelve al inicio de la pestaña"
    );
  });

  it("el guardado refresca con router.refresh() en lugar de recargar", () => {
    assert.match(
      accionesSin,
      /from "next\/navigation"/,
      "falta el import de useRouter desde next/navigation"
    );
    assert.match(
      accionesSin,
      /const router = useRouter\(\)/,
      "falta el hook useRouter (no puede ir dentro de una async function)"
    );
    const refrescos = accionesSin.match(/setTimeout\(\(\) => router\.refresh\(\)/g) ?? [];
    assert.equal(
      refrescos.length,
      4,
      "los 4 guardados (crear equipo, escudo, inscribir equipo y agregar jugador) tienen que refrescar con router.refresh()"
    );
  });
});
