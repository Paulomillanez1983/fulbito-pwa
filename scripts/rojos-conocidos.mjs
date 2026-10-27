#!/usr/bin/env node
/**
 * rojos-conocidos.mjs — el candado que se puede encender hoy.
 *
 *   node scripts/rojos-conocidos.mjs               falla solo si aparece una falla NUEVA
 *   node scripts/rojos-conocidos.mjs --actualizar  reescribe la lista de fallas conocidas
 *
 * POR QUÉ EXISTE. El repo tiene 17 pruebas en rojo de antes (diez son el tope de peso de
 * `arena-experience.tsx`). Si el candado exigiera "todo verde", estaría rojo desde el primer día y en
 * dos semanas nadie lo miraría. Esto convierte la deuda conocida en una lista explícita y versionada:
 * el CI pasa con las de siempre y **corta** con cualquiera nueva.
 *
 * La lista vive en `tests/rojos-conocidos.json`. Cuando se arregla una, el script lo avisa para que se
 * saque de la lista: la deuda baja a la vista, no se olvida.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const RAIZ = process.cwd();
const LISTA = join(RAIZ, "tests", "rojos-conocidos.json");
/* Las dos suites: sin esto, un rojo en la lógica quedaba fuera del candado y el CI igual se ponía
   rojo por `npm run test:logic`, mientras `test:rojos` decía que todo estaba bien. */
const CORRIDAS = [
  ["--test", "tests/security/*.test.mjs"],
  ["--test", "--experimental-strip-types", "tests/logic/*.test.ts", "tests/logic/*.test.mjs"]
];
const actualizar = process.argv.includes("--actualizar");

function correr() {
  /* `node --test` sale con código 1 cuando hay fallas: la salida viene igual en stdout. */
  const una = (args) => {
    try {
      return execFileSync(process.execPath, args, { cwd: RAIZ, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    } catch (error) {
      return `${error.stdout ?? ""}${error.stderr ?? ""}`;
    }
  };
  return CORRIDAS.map(una).join("\n");
}

/** Las fallas, por nombre, con repeticiones: dos archivos pueden tener un test con el mismo nombre. */
function fallas(salida) {
  return salida
    .split("\n")
    .map((linea) => linea.match(/^\s*not ok \d+ - (.+?)\s*$/)?.[1])
    .filter(Boolean)
    .filter((nombre) => !/^tests\//.test(nombre)) // las fallas de archivo entero ya se ven en sus tests
    .sort();
}

const salida = correr();
const actuales = fallas(salida);
const conocidas = existsSync(LISTA) ? JSON.parse(readFileSync(LISTA, "utf8")) : [];

if (actualizar) {
  writeFileSync(LISTA, `${JSON.stringify(actuales, null, 2)}\n`, "utf8");
  console.log(`Lista actualizada: ${actuales.length} fallas conocidas en tests/rojos-conocidos.json`);
  process.exit(0);
}

const contar = (lista) => lista.reduce((acc, n) => acc.set(n, (acc.get(n) ?? 0) + 1), new Map());
const antes = contar(conocidas);
const ahora = contar(actuales);

const nuevas = [];
for (const [nombre, veces] of ahora) {
  const permitidas = antes.get(nombre) ?? 0;
  for (let i = permitidas; i < veces; i += 1) nuevas.push(nombre);
}
const arregladas = [];
for (const [nombre, veces] of antes) {
  const siguen = ahora.get(nombre) ?? 0;
  for (let i = siguen; i < veces; i += 1) arregladas.push(nombre);
}

console.log(`Fallas actuales: ${actuales.length} · conocidas: ${conocidas.length}`);

if (arregladas.length) {
  console.log(`\nSe arreglaron ${arregladas.length} (sacalas de tests/rojos-conocidos.json):`);
  for (const n of arregladas) console.log(`  ✓ ${n}`);
}

if (nuevas.length) {
  console.error(`\nFALLAS NUEVAS (${nuevas.length}): esto es lo que el candado ataja.`);
  for (const n of nuevas) console.error(`  ✗ ${n}`);
  process.exit(1);
}

console.log("\nSin fallas nuevas: las de siempre, y ninguna más.");
