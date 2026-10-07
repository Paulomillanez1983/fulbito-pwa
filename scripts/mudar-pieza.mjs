/*
 * MUDAR UNA PIEZA DE `arena-experience.tsx` A SU PROPIO ARCHIVO.
 *
 * POR QUE EXISTE
 *
 * El tope de 270.000 bytes del archivo grande obliga a mudar bloques. Copiarlos a mano es donde se cometen
 * los errores: un bloque de 500 lineas no se copia solo, y lo que se olvida siempre es lo mismo, los
 * imports. Copiar y pegar a mano 26 KB es pedirle al azar que salga bien.
 *
 * QUE HACE
 *
 *  1. Saca las lineas exactas del bloque (los limites se los pasa quien midio con `extraer-pieza.mjs`,
 *     que es el unico que sabe encontrar el cierre de un bloque).
 *  2. Se fija QUE IMPORTS DEL ARCHIVO USA EL BLOQUE, y los repite en el archivo nuevo. Esto es lo que
 *     evita el error clasico: el bloque se mueve entero y compila igual.
 *  3. Escribe el archivo nuevo con la cabecera y el bloque VERBATIM -sin retocar una linea-, agregando
 *     `export` si la pieza no lo tenia.
 *  4. Reemplaza el bloque en el archivo grande por un import. Los usos no se tocan: la pieza se llama
 *     igual, asi que cada `<Pieza ... />` sigue apuntando a lo mismo.
 *  5. SE NIEGA A ESCRIBIR si el bloque usa simbolos propios del archivo que no sean imports. Esos
 *     -un logo, un ayudante- tienen que mudarse PRIMERO, o el archivo nuevo quedaria dependiendo del
 *     grande y se forma un circulo que no compila.
 *
 * No corre pruebas ni commitea: solo mueve. La verificacion va despues, a mano.
 *
 * USO
 *
 *   node scripts/mudar-pieza.mjs <nombre> <desde> <hasta> <archivo destino> <ruta del import>
 *
 * Ejemplo:
 *   node scripts/mudar-pieza.mjs DrawLiveTeaser 1054 1559 components/torneo/sorteo-en-inicio.tsx @/components/torneo/sorteo-en-inicio
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ORIGEN = join(raiz, "components", "arena-experience.tsx");

const [nombre, desdeTexto, hastaTexto, destino, rutaImport] = process.argv.slice(2);
if (!nombre || !desdeTexto || !hastaTexto || !destino || !rutaImport) {
  console.log("uso: node scripts/mudar-pieza.mjs <nombre> <desde> <hasta> <destino> <ruta del import>");
  process.exit(1);
}

const desde = Number(desdeTexto);
const hasta = Number(hastaTexto);
const texto = readFileSync(ORIGEN, "utf8");
const lineas = texto.split(/\r?\n/);
const antes = Buffer.byteLength(texto, "utf8");

/*
  El fin de linea se detecta y se respeta. `split(/\r?\n/)` se come el `\r`, y un `join("\n")` devuelve el
  archivo entero pasado a LF: en un archivo de 5.700 lineas eso son 5.700 bytes de diferencia que no
  tienen nada que ver con la mudanza, y ensucia el diff de todo el archivo. Se conserva el que ya tenia.
*/
const finDeLinea = texto.includes("\r\n") ? "\r\n" : "\n";

if (lineas[desde - 1].indexOf(nombre) === -1) {
  console.log(`ABORTO: la linea ${desde} no menciona "${nombre}". Los limites estan corridos.`);
  console.log(`  linea ${desde}: ${lineas[desde - 1].trim().slice(0, 90)}`);
  process.exit(1);
}
/*
  El ultimo aliento del bloque tiene tres formas, y las tres cuentan: una funcion cierra con `}` en la
  columna cero, una flecha que devuelve JSX cierra con `);`, y una constante corta es una sola linea que
  termina en `;`. Exigir solo la primera abortaba siete mudanzas sobre piezas perfectamente cerradas.
*/
const cierre = lineas[hasta - 1].trim();
if (cierre !== "}" && cierre !== ");" && cierre !== "};" && !cierre.endsWith(";")) {
  console.log(`ABORTO: la linea ${hasta} deberia cerrar el bloque y dice:`);
  console.log(`  ${lineas[hasta - 1]}`);
  process.exit(1);
}

const bloque = lineas.slice(desde - 1, hasta);

/*
  Los imports del archivo, tal cual: el nombre que traen y la linea completa. De aca sale todo lo que el
  bloque nuevo necesita pedir para poder vivir solo.
*/
const lineasDeImport = (texto.match(/^import\s+(?:type\s+)?[\s\S]*?from\s+"[^"]+";/gm) ?? [])
  .map((sentencia) => sentencia.split(/\r?\n/).join(finDeLinea))
  /*
    Un import que apunta al archivo DESTINO no viaja. Si viajara, el archivo nuevo se importaria a si mismo
    el nombre que acaba de recibir -`youtubeFollowStorageKey`, por ejemplo-, y TypeScript lo rechaza con
    "import declaration conflicts with local declaration".
  */
  .filter((sentencia) => !sentencia.includes(`"${rutaImport}"`) && !sentencia.includes(`"${destino}"`));
const traidos = [];
for (const linea of lineasDeImport) {
  /*
    `import type { X }` cuenta igual que `import { X }`. Sin el `(?:type\s+)?` de por medio, los tipos se
    quedaban afuera y el archivo nuevo no compilaba: el bloque mudado pedia `CSSProperties` o `ArenaTeam`
    y nadie se los habia traido.
  */
  const llaves = /import\s+(?:type\s+)?\{([^}]*)\}/.exec(linea);
  if (llaves) {
    for (const parte of llaves[1].split(",")) {
      const limpio = parte.trim();
      if (!limpio) continue;
      const alias = /\s+as\s+/.test(limpio) ? limpio.split(/\s+as\s+/)[1].trim() : limpio;
      traidos.push({ nombre: alias, linea });
    }
    continue;
  }
  const porDefecto = /^import\s+([A-Za-z_$][\w$]*)\s+from/.exec(linea);
  if (porDefecto) traidos.push({ nombre: porDefecto[1], linea });
}

const textoBloque = bloque.join(finDeLinea);
const necesarios = [];
for (const traido of traidos) {
  if (new RegExp(`(^|[^\\w$.])${traido.nombre}([^\\w$]|$)`).test(textoBloque)) necesarios.push(traido.linea);
}
const importsDelBloque = [...new Set(necesarios)];

/*
  La comprobacion que evita el circulo. Si el bloque usa algo que el archivo grande declara arriba y que NO
  es un import, mudarlo solo dejaria el archivo nuevo pidiendoselo al grande, y el grande al nuevo.
*/
const declarados = new Set();
for (const linea of lineas) {
  const coincidencia = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function|const|let|var|type|interface|class|enum)\s+([A-Za-z_$][\w$]*)/.exec(linea);
  if (coincidencia) declarados.add(coincidencia[1]);
}
const propios = [];
for (const declarado of declarados) {
  if (declarado === nombre) continue;
  if (new RegExp(`(^|[^\\w$.])${declarado}([^\\w$]|$)`).test(textoBloque)) propios.push(declarado);
}
if (propios.length) {
  console.log(`ABORTO: "${nombre}" usa simbolos propios del archivo grande. Hay que mudarlos ANTES:`);
  for (const propio of propios.sort()) console.log(`  - ${propio}`);
  process.exit(1);
}

// El bloque se muda verbatim: con export si la pieza no lo tenia, para que el archivo grande la pueda pedir.
const conExport = /^export\s/.test(bloque[0]) ? bloque.slice() : [`export ${bloque[0]}`, ...bloque.slice(1)];
const cabecera = [
  '"use client";',
  "",
  "/*",
  ` * ${nombre}, mudada de components/arena-experience.tsx para bajar el peso de esa pantalla`,
  " * (tope de 270.000 bytes). Se movio VERBATIM, sin retocar una linea: los imports de abajo son los que",
  " * el bloque ya usaba adentro del archivo grande, repetidos para que compile solo.",
  " */",
  ""
];
/*
  Varias piezas suelen ir al mismo archivo -los dos logos y el hook que los acompaÃ±a, por ejemplo-. Si el
  destino ya existe, la pieza se agrega al final y solo se suman los imports que todavia no estaban: sin
  esto, la segunda pieza borraria a la primera.
*/
let archivoNuevo;
if (existsSync(join(raiz, destino))) {
  const previo = readFileSync(join(raiz, destino), "utf8").split(/\r?\n/);
  const faltantes = importsDelBloque.filter((linea) => !previo.includes(linea));
  const ancla = previo.reduce((ultimo, linea, indice) => (linea.startsWith("import ") ? indice : ultimo), 0);
  for (const faltante of faltantes) previo.splice(ancla + 1, 0, faltante);
  archivoNuevo = [...previo, "", ...conExport, ""].join(finDeLinea);
} else {
  archivoNuevo = [...cabecera, ...importsDelBloque, "", ...conExport, ""].join(finDeLinea);
}
writeFileSync(join(raiz, destino), archivoNuevo, "utf8");

// El archivo grande: se va el bloque y entra el import. Los usos no se tocan, la pieza se llama igual.
const sinBloque = [...lineas.slice(0, desde - 1), ...lineas.slice(hasta)];
const ultimoImport = sinBloque.reduce((ultimo, linea, indice) => (linea.startsWith("import ") ? indice : ultimo), 0);
sinBloque.splice(ultimoImport + 1, 0, `import { ${nombre} } from "${rutaImport}";`);
const textoFinal = sinBloque.join(finDeLinea);
writeFileSync(ORIGEN, textoFinal, "utf8");

const despues = Buffer.byteLength(textoFinal, "utf8");
console.log(`mudada: ${nombre}`);
console.log(`  archivo nuevo: ${destino} (${Buffer.byteLength(archivoNuevo, "utf8")} bytes, ${conExport.length} lineas)`);
console.log(`  imports que viajaron: ${importsDelBloque.length}`);
console.log(`  arena-experience.tsx: ${antes} -> ${despues} bytes (margen ${270000 - despues}, antes ${270000 - antes})`);
