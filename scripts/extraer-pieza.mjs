/*
 * EXTRAER UNA PIEZA DE UNA PANTALLA GRANDE, SIN ADIVINAR.
 *
 * POR QUE EXISTE
 *
 * `components/arena-experience.tsx` tiene un tope de 270.000 bytes que vigilan trece pruebas, y la unica
 * forma de agregar cosas -y de bajar el peso- es mudar bloques a archivos propios. El dueño lo pidio asi:
 * "tiene que ser muy quirurgico, porque si no es quirurgico vamos a cometer errores".
 *
 * EL ERROR QUE ESTA HERRAMIENTA EVITA
 *
 * Mover un bloque a mano falla por una razon sola y siempre la misma: sus DEPENDENCIAS. Un componente se
 * ve autocontenido, pero adentro usa cosas definidas mas arriba en el mismo archivo -un logo, un hook, un
 * ayudante- que al mudarlo dejan de existir. El bloque copiado compila hasta que alguien lo mira, o no
 * compila y hay que adivinar que falta.
 *
 * Entonces esta herramienta NO mueve nada: mide. Dada una pieza por su nombre, dice
 *
 *   1. donde empieza y donde termina (por estructura, no por numero de linea: los numeros se corren),
 *   2. cuantos bytes pesa,
 *   3. QUE SIMBOLOS DEL PROPIO ARCHIVO USA (las dependencias que tienen que viajar con ella),
 *   4. si esas dependencias son a su vez extraibles o si cuelgan de la pantalla grande.
 *
 * Con eso la mudanza deja de ser a ciegas: se elige primero la pieza con menos dependencias, y se sabe de
 * antemano si hay que mudar una pieza entera o si conviene partirla.
 *
 * USO
 *
 *   node scripts/extraer-pieza.mjs                        -> lista las piezas candidatas del archivo grande
 *   node scripts/extraer-pieza.mjs <nombre>               -> mide una pieza por su nombre
 *
 * Es de SOLO LECTURA. No escribe, no mueve y no cambia nada.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ARCHIVO = join(raiz, "components", "arena-experience.tsx");

/**
 * Las declaraciones de nivel superior del archivo.
 *
 * El ancla es la columna cero: adentro de una funcion o de un objeto todo va indentado, asi que una
 * declaracion que empieza en la columna cero es de nivel superior sin excepcion. Es la misma prueba que
 * usa el empalme de este proyecto para encontrar el cierre de un bloque.
 */
const DECLARACION = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function|const|let|var|type|interface|class|enum)\s+([A-Za-z_$][\w$]*)/;

function declaraciones(lineas) {
  const encontradas = [];
  lineas.forEach((linea, indice) => {
    const coincidencia = DECLARACION.exec(linea);
    if (coincidencia) encontradas.push({ nombre: coincidencia[1], linea: indice + 1, texto: linea.trim() });
  });
  return encontradas;
}

/**
 * Donde termina la pieza.
 *
 * Tres finales distintos, y hay que distinguirlos o el corte se lleva codigo de la pieza de al lado:
 *
 *  - una funcion o una constante con llaves termina en la primera `}` de la COLUMNA CERO;
 *  - un `type` o una `const` de una sola linea terminan con el punto y coma de su propia linea;
 *  - una declaracion partida en varias lineas sin llaves -una union de tipos, por ejemplo- termina donde
 *    aparece el primer punto y coma que cierra el nivel cero.
 */
function finDeLaPieza(lineas, inicio) {
  const primera = lineas[inicio - 1].trim();

  /*
    OJO CON EL INDICE. `inicio` es un numero de linea (base 1) y `lineas[i]` es base 0, asi que la primera
    linea DESPUES de la declaracion es `lineas[inicio]`. Devolver `indice` sin sumarle uno fue el error que
    dejo llaves huerfanas la primera vez que se uso esto: el corte terminaba una linea antes de tiempo, el
    cierre quedaba en el archivo viejo y el bloque mudado llegaba sin cerrar.
  */

  // Una sola linea: una constante corta, o un tipo de una linea, terminan en su propio punto y coma.
  if (primera.endsWith(";") && /^(?:export\s+)?(?:const|let|var|type|interface)\b/.test(primera)) {
    return inicio;
  }

  // Un bloque con llaves cierra en la primera `}` de la COLUMNA CERO: adentro de la pieza todo va indentado.
  for (let indice = inicio; indice < lineas.length; indice += 1) {
    if (lineas[indice] === "}") return indice + 1;
  }

  // Una flecha que devuelve JSX -un logo- cierra con `);` en la columna cero.
  for (let indice = inicio; indice < lineas.length; indice += 1) {
    if (lineas[indice] === ");") return indice + 1;
  }

  return inicio;
}

/** Los nombres que el archivo declara en su propio nivel superior. */
function nombresDelArchivo(lineas) {
  return new Set(declaraciones(lineas).map((declaracion) => declaracion.nombre));
}

/**
 * Que simbolos del archivo usa la pieza.
 *
 * Se buscan los nombres declarados en el archivo entero dentro del texto de la pieza. Alcanza para el
 * proposito de esta herramienta -saber que hay que mudar junto con ella, o que cuelga de otro lado-,
 * porque un nombre declarado arriba y usado adentro solo puede venir de ahi: no hay imports que lo tapen,
 * ya que los imports del archivo se leen igual desde cualquier pieza que se mude.
 */
function dependencias(texto, nombres, propio) {
  const usadas = new Set();
  for (const nombre of nombres) {
    if (nombre === propio) continue;
    // Limite de palabra: sin esto, `Tile` daria positivo adentro de `MatchTile`.
    if (new RegExp(`(^|[^\\w$.])${nombre.replace(/\$/g, "\\$")}([^\\w$]|$)`).test(texto)) usadas.add(nombre);
  }
  return [...usadas].sort();
}

function medir(nombre) {
  const texto = readFileSync(ARCHIVO, "utf8");
  const lineas = texto.split(/\r?\n/);
  const todas = declaraciones(lineas);
  const pieza = todas.find((declaracion) => declaracion.nombre === nombre);
  if (!pieza) return null;

  const fin = finDeLaPieza(lineas, pieza.linea);
  const cuerpo = lineas.slice(pieza.linea - 1, fin).join("\n");
  const nombres = nombresDelArchivo(lineas);

  return {
    nombre,
    bytes: Buffer.byteLength(cuerpo, "utf8") + 1,
    cuerpo,
    declaracion: pieza.texto,
    deps: dependencias(cuerpo, nombres, nombre),
    desde: pieza.linea,
    hasta: fin,
    lineas: fin - pieza.linea + 1
  };
}

const pedido = process.argv[2];
const texto = readFileSync(ARCHIVO, "utf8");
const lineas = texto.split(/\r?\n/);
const todas = declaraciones(lineas);
const total = Buffer.byteLength(texto, "utf8");
const tope = 270000;

console.log(`archivo: components/arena-experience.tsx`);
console.log(`peso: ${total} bytes | tope: ${tope} | margen: ${tope - total}`);
console.log("");

if (!pedido) {
  /*
    Sin nombre, lista las piezas grandes ordenadas por peso. Es el orden en el que conviene mirarlas: la
    primera de la lista es la que mas aliviana el archivo de una sola vez.
  */
  const medidas = todas
    .map((declaracion) => medir(declaracion.nombre))
    .filter((medida) => medida && medida.bytes > 900)
    .sort((a, b) => b.bytes - a.bytes);

  console.log("piezas de mas de 900 bytes, de la mas pesada a la mas liviana:");
  for (const medida of medidas) {
    const deps = medida.deps.length ? medida.deps.join(", ") : "ninguna";
    console.log(
      `  ${String(medida.bytes).padStart(6)} b  ${String(medida.lineas).padStart(4)} lin  ${medida.nombre.padEnd(26)} deps: ${deps}`
    );
  }
  process.exit(0);
}

const medida = medir(pedido);
if (!medida) {
  console.log(`no encontre la pieza "${pedido}" en el nivel superior del archivo`);
  process.exit(1);
}

console.log(`pieza: ${medida.nombre}`);
console.log(`declaracion: ${medida.declaracion}`);
console.log(`lineas: ${medida.desde} a ${medida.hasta}  (${medida.lineas} lineas)`);
console.log(`peso: ${medida.bytes} bytes`);
console.log(`al mudarla, el archivo quedaria en ${total - medida.bytes} bytes (margen ${tope - (total - medida.bytes)})`);
console.log("");
if (!medida.deps.length) {
  console.log("dependencias del propio archivo: NINGUNA. Se muda sola: es la candidata mas segura.");
} else {
  console.log("dependencias del propio archivo (tienen que viajar con ella, o estar ya mudadas):");
  for (const dependencia of medida.deps) {
    const otra = medir(dependencia);
    const detalle = otra ? `${otra.bytes} b, ${otra.lineas} lineas, ${otra.deps.length} deps propias` : "no es una pieza de nivel superior";
    console.log(`  - ${dependencia}  (${detalle})`);
  }
}
