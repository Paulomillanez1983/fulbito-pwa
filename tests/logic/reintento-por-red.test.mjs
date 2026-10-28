import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/*
  REINTENTAR SOLO LA RED QUE FALLÓ.

  ===========================================================================
  EL PROBLEMA
  ===========================================================================
  `publicar-api.mjs` publicaba las cuatro cosas de una vez. Si Instagram salía y Facebook fallaba,
  había dos caminos y los dos eran malos: no reintentar (Facebook perdido) o reintentar todo
  (Instagram duplicado, y un duplicado no se puede deshacer).

  ===========================================================================
  LA SOLUCIÓN
  ===========================================================================
  `--saltar ig,reel_ig` publica solo lo que falta. El orquestador lee el estado por red y le pasa
  esa lista. `--simular` imprime el reparto y sale sin tocar ninguna API: es la forma de verificar
  esto sin publicar de verdad y sin credenciales.

  Este test corre el simulador sobre un día real del calendario y compara el reparto.
*/

const raiz = process.cwd();
const leer = (p) => readFileSync(join(raiz, p), "utf8").replace(/\r\n/g, "\n");

/* Un día real: el último del historial cuya portada exista en `contenido/publicar/`.
   Si no hay ninguno, el test FALLA: un test que se saltea solo cuando no encuentra datos pasa en
   verde sin haber probado nada, que es peor que no tenerlo. */
function diaDePrueba() {
  /* La fecha sale de una pieza PROGRAMADA en el calendario cuya portada exista (27/10/2026).
     Antes salía del historial: cuando el calendario rotó al día siguiente, la prueba seguía apuntando
     a una fecha sin pieza y fallaba por los datos, no por el código. */
  const calendario = JSON.parse(leer("contenido/calendario.json"));
  const fechas = Object.keys(calendario.dias ?? {}).sort().reverse();
  const carpeta = join(raiz, "contenido", "publicar");
  if (!existsSync(carpeta)) return null;
  const portadas = readdirSync(carpeta).filter((n) => n.endsWith(".png"));
  for (const fecha of fechas) {
    const pieza = calendario.dias[fecha]?.[0];
    if (!pieza?.pilar || !pieza?.angulo) continue;
    const base = `${fecha}-${pieza.pilar}-${pieza.angulo}`;
    if (!portadas.some((n) => n === `${base}.png` || n.startsWith(`${base}-`))) continue;
    /* No alcanza con que exista una portada: tiene que ser la que el publicador resuelve. Se prueba el
       simulador y se usa la primera fecha que funciona (27/10/2026). */
    try {
      simular(fecha);
      return fecha;
    } catch {
      continue;
    }
  }
  return null;
}

const simular = (fecha, extra = []) =>
  execFileSync(process.execPath, ["scripts/social/publicar-api.mjs", "--fecha", fecha, "--simular", ...extra], {
    cwd: raiz,
    encoding: "utf8",
    timeout: 30000
  });

const fecha = diaDePrueba();

describe("el publicador puede reintentar una sola red", () => {
  it("hay un día real para probar", () => {
    assert.ok(fecha, "no se encontró ninguna portada en contenido/publicar/: el test no podría probar nada");
  });
  it("el simulador no pide credenciales ni publica nada", () => {
    if (!fecha) return;
    const salida = simular(fecha);
    assert.match(salida, /SIMULACRO/, "el simulacro tiene que identificarse");
    assert.match(salida, /publicaría\s+: .*ig/, "tiene que decir qué publicaría");
    assert.doesNotMatch(salida, /Instagram publicado|Facebook publicado/, "un simulacro no puede publicar");
  });

  it("sin --saltar publica las cuatro piezas", () => {
    if (!fecha) return;
    const salida = simular(fecha);
    for (const red of ["ig", "fb", "reel_ig", "reel_fb"]) {
      assert.match(salida, new RegExp(`publicaría\\s+: .*${red}`), `falta ${red} en el reparto`);
    }
  });

  it("con --saltar publica solo lo que falta", () => {
    if (!fecha) return;
    const salida = simular(fecha, ["--saltar", "ig,reel_ig"]);
    const linea = salida.split("\n").find((l) => l.includes("publicaría")) ?? "";
    assert.match(linea, /\bfb\b/, "Facebook tiene que seguir en el reparto");
    assert.match(linea, /reel_fb/, "el reel de Facebook también");
    assert.doesNotMatch(linea, /\big\b/, "Instagram no puede estar: ya salió");
    assert.doesNotMatch(linea, /reel_ig/, "el reel de Instagram tampoco");
    assert.match(salida, /saltearía\s+: .*ig/, "tiene que decir qué saltea");
  });

  it("el publicador tiene las cuatro guardas", () => {
    const codigo = leer("scripts/social/publicar-api.mjs");
    for (const red of ["ig", "fb", "reel_ig", "reel_fb"]) {
      assert.match(
        codigo,
        new RegExp(`saltear\\("${red}"\\)`),
        `falta la guarda de ${red}: ese pedazo se publicaría igual y duplicaría`
      );
    }
    /* El comentario final de Facebook usaba datosPagina sin proteger: con --saltar fb es null. */
    assert.match(codigo, /datosPagina\?\.post_id/, "el comentario de Facebook no protege datosPagina nulo");
  });

  it("el orquestador pide el reintento y mezcla el estado", () => {
    const codigo = leer("scripts/social/publicar-si-corresponde.mjs");
    assert.match(codigo, /REINTENTO \$\{fecha\}/, "no hay rama de reintento");
    assert.match(codigo, /"--saltar", saltar\.join\(","\)/, "no le pasa las redes salteadas al publicador");
    assert.match(codigo, /\.\.\.\(redesPrevias \?\? \{\}\)/, "no mezcla el estado anterior: perdería lo ya publicado");
    assert.match(codigo, /if \(!redesPrevias\) \{/, "los registros viejos sin detalle por red tienen que respetarse");
  });
});

