/**
 * Revisa que TODAS las pruebas declaradas realmente corran, y que no quede ninguna prueba escrita que
 * nadie este ejecutando.
 *
 * POR QUE ESTO EXISTE, CON EL CASO REAL. El 2026-10-05, al agregar pruebas nuevas, `npm run test:security`
 * informo **verde: 1108 pruebas, 0 fallas**. Pero el archivo nuevo no se estaba ejecutando:
 *
 *     # tests 13
 *     # pass 13
 *     # fail 0
 *     error: 'it is not defined'
 *     name: 'ReferenceError'
 *
 * El bloque nuevo usaba `it(...)` en un archivo que solo importa `test`, asi que **explotó al cargarse**.
 * Y explotó DESPUES de registrar las 13 pruebas que ya existian, asi que **la cuenta no bajo** y
 * `node --test` informo verde con el error enterrado como detalle. Se detecto de casualidad, porque el
 * numero no SUBIA al agregar pruebas nuevas.
 *
 * En una app con mas de 1100 pruebas custodiando dinero y transmision en vivo, eso es un agujero: **una
 * prueba que deja de correr no grita, se ve verde**.
 *
 * QUE REVISA, EN LAS DOS DIRECCIONES:
 *   1. Que cada archivo declarado en `package.json` EXISTA (un archivo borrado y dejado en la lista es
 *      otra forma de perder pruebas sin que nada falle).
 *   2. Que cada archivo declarado CORRA y reporte al menos una prueba, sin senales de carga rota.
 *   3. Que no haya archivos de prueba EN EL DISCO que no esten declarados: una prueba que nadie ejecuta
 *      es una prueba que no existe (paso tambien ese dia, con un archivo nuevo que hubo que mover).
 *
 * Uso:
 *   node scripts/revisar-pruebas-que-cargan.mjs              -> revisa las listas de package.json
 *   node scripts/revisar-pruebas-que-cargan.mjs <archivo...> -> revisa archivos puntuales
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const RAIZ = process.cwd();
const CANDIDATOS = 4; // archivos en paralelo: bastante para no tardar, poco para no ahogar la maquina
const TOPE_MS = 120000;

/* Senales de que el archivo no termino de cargarse. Son justamente las que `node --test` entierra como
   detalle sin bajar la cuenta de pruebas. */
const SENALES_DE_CARGA_ROTA =
  /is not defined|Cannot find module|SyntaxError|ReferenceError|ERR_MODULE_NOT_FOUND/;

/*
  EXCEPCIONES EXPLICITAS: archivos que existen en el disco y NO estan declarados, con el motivo escrito.
  Una exclusion silenciosa es otra forma de perder pruebas sin que nada falle; esto la deja a la vista y
  con dueño. Cuando el motivo desaparece, se saca de aca y se declara en la lista.
*/
const EXCLUIDOS = {
  /* Vacio, y ese es el estado deseado: hoy TODOS los archivos de prueba estan declarados y corren.
     El mecanismo queda porque hace falta antes de arreglar algo: es mejor excluir un archivo con el
     motivo a la vista que sacarlo de la lista en silencio. */
};

const pkg = JSON.parse(readFileSync(join(RAIZ, "package.json"), "utf8"));

function listaDeLaClave(clave) {
  const comando = pkg.scripts?.[clave] ?? "";
  const conTipos = comando.includes("--experimental-strip-types");
  const archivos = [...comando.matchAll(/(tests\/[\w./-]+)/g)].map((m) => m[1]);
  return { clave, conTipos, archivos: [...new Set(archivos)] };
}

const argumentos = process.argv.slice(2).filter((a) => a.endsWith(".mjs") || a.endsWith(".ts"));
/* Con --solo-declaracion no se juzga si cada prueba pasa: eso ya lo hace `npm run test:rojos`, con la
   deuda conocida versionada. Acá solo se controla que la lista y el disco coincidan y que ninguna
   prueba haya dejado de registrarse. */
const soloDeclaracion = process.argv.includes("--solo-declaracion");
const listas = argumentos.length
  ? [{ clave: "manual", conTipos: argumentos.some((a) => a.endsWith(".ts")), archivos: argumentos }]
  : [listaDeLaClave("test:security"), listaDeLaClave("test:logic")];

let problemas = 0;

// ── 1 y 3) La lista contra el disco, en las dos direcciones ─────────────────────────────────────────
for (const lista of listas) {
  for (const archivo of lista.archivos) {
    if (!existsSync(join(RAIZ, archivo))) {
      problemas++;
      console.log(`FALTA EN EL DISCO   ${archivo}  (esta en la lista de ${lista.clave} y no existe)`);
    }
  }
  if (lista.clave === "manual") continue;
  const carpeta = lista.archivos[0].split("/").slice(0, 2).join("/");
  const declarados = new Set(lista.archivos.map((a) => a.split("/").pop()));
  for (const nombre of readdirSync(join(RAIZ, carpeta)).sort()) {
    if (!/\.test\.(mjs|ts)$/.test(nombre)) continue;
    if (declarados.has(nombre)) continue;
    const ruta = `${carpeta}/${nombre}`;
    if (EXCLUIDOS[ruta]) {
      console.log(`EXCLUIDO            ${ruta}\n                    motivo: ${EXCLUIDOS[ruta]}`);
      continue;
    }
    problemas++;
    console.log(`SIN DECLARAR        ${ruta}  (esta en el disco y NO en ${lista.clave}: nadie lo ejecuta)`);
  }
}

// ── 2) Que cada archivo declarado corra de verdad ───────────────────────────────────────────────────
const pendientes = listas.flatMap((lista) =>
  lista.archivos.map((archivo) => ({ archivo, conTipos: lista.conTipos, clave: lista.clave }))
);
const resultados = [];

async function correr({ archivo, conTipos }) {
  const args = ["--test"];
  if (conTipos) args.push("--experimental-strip-types");
  args.push(archivo);
  let salida = "";
  let codigo = 0;
  try {
    salida = execFileSync(process.execPath, args, { cwd: RAIZ, encoding: "utf8", timeout: TOPE_MS, stdio: "pipe" });
  } catch (error) {
    salida = `${error.stdout ?? ""}${error.stderr ?? ""}`;
    codigo = typeof error.status === "number" ? error.status : 1;
  }
  const pruebas = Number(/# tests (\d+)/.exec(salida)?.[1] ?? NaN);
  const fallas = Number(/# fail (\d+)/.exec(salida)?.[1] ?? NaN);
  const cargaRota = SENALES_DE_CARGA_ROTA.test(salida);

  const motivos = [];
  if (codigo !== 0 && !soloDeclaracion) motivos.push(`salio con codigo ${codigo}`);
  if (cargaRota) motivos.push("hay una senal de carga rota en la salida (pruebas que no se registraron)");
  if (!Number.isFinite(pruebas)) motivos.push("no reporto cuantas pruebas corrio");
  else if (pruebas === 0) motivos.push("corrio 0 pruebas");
  if (Number.isFinite(fallas) && fallas > 0 && !soloDeclaracion) motivos.push(`${fallas} prueba(s) en rojo`);

  return { archivo, pruebas, motivos };
}

/* Pool simple: sin esto, 60+ archivos en serie tardan mas de un minuto y medio. */
let siguiente = 0;
async function trabajador() {
  while (siguiente < pendientes.length) {
    const item = pendientes[siguiente++];
    resultados.push(await correr(item));
  }
}
await Promise.all(Array.from({ length: Math.min(CANDIDATOS, pendientes.length) }, trabajador));

for (const r of resultados.sort((a, b) => a.archivo.localeCompare(b.archivo))) {
  if (r.motivos.length) {
    problemas++;
    console.log(`FALLA               ${r.archivo}  :: ${r.motivos.join(" / ")}`);
  } else {
    console.log(`OK                  ${r.archivo}  (${r.pruebas} pruebas)`);
  }
}

console.log(
  problemas
    ? `\n${problemas} problema(s). Las pruebas no estan todas corriendo: arreglar antes de publicar.`
    : `\n${resultados.length} archivos revisados: todas las pruebas declaradas corren, y no hay ninguna sin declarar.`
);

process.exit(problemas ? 1 : 0);
