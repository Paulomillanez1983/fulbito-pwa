import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/*
  LOS ARREGLOS DEL GENERADOR DIARIO (21/12/2026). Custodian lo que la revisión encontró roto:

  1. El job `publicar` se moría por reloj a los 6 minutos (GitHub: "The job has exceeded the maximum
     execution time of 6m0s") y el 17/12 y el 20/12 la pieza salió sin Short ni 16:9.
  2. El cron de GitHub llegaba 6-7 h tarde, la fecha ya estaba resuelta y `generar.mjs` salía en 1:
     una notificación roja todos los días.
  3. `comentario_ig` quedaba null porque el regex no coincidía con lo que imprime el publicador.
  4. El bucket `social` de Supabase (plan gratuito, 1 GB) crecía ~12 MB por día sin que nadie podara.
*/

const raiz = process.cwd();
const leer = (ruta) => readFileSync(join(raiz, ruta), "utf8").replace(/\r\n/g, "\n");
const WORKFLOW = leer(".github/workflows/social.yml");
const GENERAR = leer("scripts/social/generar.mjs");
const ORQUESTADOR = leer("scripts/social/publicar-si-corresponde.mjs");

/** El bloque de un job del workflow (desde `  nombre:` hasta el próximo job de dos espacios). */
const bloqueDelJob = (nombre) => {
  const inicio = WORKFLOW.indexOf(`\n  ${nombre}:\n`);
  assert.ok(inicio > 0, `no encontré el job ${nombre}`);
  const resto = WORKFLOW.slice(inicio + 1);
  const siguiente = resto.slice(1).search(/\n  [a-z]+:\n/);
  return siguiente > 0 ? resto.slice(0, siguiente + 1) : resto;
};

describe("publicar ya no se muere por reloj a los 6 minutos", () => {
  it("el job publicar tiene 15 minutos o más", () => {
    const bloque = bloqueDelJob("publicar");
    const minutos = Number(/timeout-minutes:\s*(\d+)/.exec(bloque)?.[1] ?? 0);
    assert.ok(minutos >= 15, `el job publicar quedó con ${minutos} minutos`);
  });

  it("el preparar sigue con su margen de 40", () => {
    const minutos = Number(/timeout-minutes:\s*(\d+)/.exec(bloqueDelJob("preparar"))?.[1] ?? 0);
    assert.ok(minutos >= 40);
  });

  it("el motivo está escrito en el workflow (para que nadie lo baje de nuevo sin saber)", () => {
    assert.match(WORKFLOW, /The job has exceeded the maximum execution time of 6m0s/);
  });
});

describe("una fecha salteada ya no pinta el job de rojo", () => {
  it("el generador no sale en 1 cuando lo único que pasó fue saltear", () => {
    assert.doesNotMatch(GENERAR, /^if \(!piezas\.length\) process\.exit\(1\);\s*$/m);
    assert.match(
      GENERAR,
      /if \(!piezas\.length\) \{[\s\S]{0,400}?if \(!salteadas\.length\) process\.exit\(1\);/
    );
  });

  it("el cierre en verde (::notice::) sigue estando después", () => {
    const guarda = GENERAR.search(/if \(!piezas\.length\) \{/);
    const cierre = GENERAR.indexOf("No se generó nada nuevo: la pieza ya existe");
    assert.ok(guarda > 0 && cierre > guarda);
    assert.ok(GENERAR.indexOf("process.exit(0)", cierre) > cierre);
  });
});

describe("el id del comentario de Instagram se guarda", () => {
  it("el regex acepta lo que imprime el publicador", () => {
    assert.match(ORQUESTADOR, /Comentario de Instagram\):/);
    const imprime = leer("scripts/social/publicar-api.mjs");
    assert.match(imprime, /Comentario de Instagram: \$\{publicado\}/);
  });

  it("y sigue aceptando la forma vieja", () => {
    assert.match(ORQUESTADOR, /Primer comentario en Instagram/);
  });
});

describe("la poda del bucket social", () => {
  it("el script existe y sólo toca posts/", () => {
    assert.ok(existsSync(join(raiz, "scripts/social/podar-storage.mjs")));
    const poda = leer("scripts/social/podar-storage.mjs");
    assert.match(poda, /const CARPETA = "posts"/);
    assert.match(poda, /method: "DELETE"/);
    assert.match(poda, /Object\.values|prefixes/);
  });

  it("nunca tumba una publicación: sale en 0 y no tiene process.exit(1)", () => {
    const poda = leer("scripts/social/podar-storage.mjs");
    assert.doesNotMatch(poda, /process\.exit\(1\)/);
    assert.match(poda, /process\.exit\(0\)/);
    assert.match(poda, /::warning::/);
  });

  it("el workflow la corre con las claves de Supabase y sin bloquear", () => {
    const bloque = bloqueDelJob("publicar");
    assert.match(bloque, /node scripts\/social\/podar-storage\.mjs/);
    assert.match(bloque, /NEXT_PUBLIC_SUPABASE_URL: \$\{\{ secrets\.NEXT_PUBLIC_SUPABASE_URL \}\}/);
    assert.match(bloque, /SUPABASE_SERVICE_ROLE_KEY: \$\{\{ secrets\.SUPABASE_SERVICE_ROLE_KEY \}\}/);
    const paso = bloque.slice(bloque.indexOf("Podar el bucket social"));
    assert.match(paso.slice(0, 900), /continue-on-error: true/);
  });
});

describe("la portada propia de Facebook sobrevive a una segunda pasada", () => {
  it("si el -fb.svg ya se descartó pero el -fb.png de esa pieza está, se sigue usando", () => {
    const PUBLICAR = leer("scripts/social/publicar.mjs");
    assert.match(PUBLICAR, /const rutaFbPng = join\(salida, `\$\{nombreBase\}-fb\.png`\);/);
    assert.match(
      PUBLICAR,
      /else if \(existsSync\(rutaFbPng\)\) \{[\s\S]{0,600}?pngFacebook = `\$\{nombreBase\}-fb\.png`;/
    );
  });

  it("el workflow descarta el -fb.svg a propósito después de rasterizarlo (por eso hace falta)", () => {
    assert.match(WORKFLOW, /\*-fb\.svg/);
    assert.match(WORKFLOW, /Descartar las imágenes generadas/);
  });
});