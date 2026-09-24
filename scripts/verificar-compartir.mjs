/**
 * Verifica que el arreglo de "compartir" este DE VERDAD publicado, y no solo en el repositorio.
 *
 * TRES INTENTOS PARA LLEGAR A ESTE METODO, y cada uno explico por que fallo, porque el camino es
 * facil de volver a recorrer:
 *
 *  1. Mirar el HTML de /app buscando la marca. FALLA: la pantalla de Profes se carga con un import
 *     dinamico, asi que su codigo no esta en el HTML inicial. Ocho minutos diciendo "no aparece"
 *     con el arreglo ya publicado.
 *
 *  2. Ir a buscar el chunk por el nombre que dejo el build local. FALLA TAMBIEN: el hash del nombre
 *     depende del contenido final del bundle, y el contenido cambia segun las variables
 *     `NEXT_PUBLIC_*` con las que se construyo. El build de la maquina y el de Vercel no tienen por
 *     que dar el mismo nombre de archivo.
 *
 *  3. ESTE: se recorren los chunks QUE SIRVE PRODUCCION, arrancando por los del HTML y siguiendo las
 *     referencias de unos a otros (los chunks se nombran entre si, porque el runtime del navegador
 *     necesita saber como se llama cada uno para pedirlo). No se adivina ningun nombre: se leen los
 *     que el propio sitio declara, y se busca la marca ahi adentro.
 *
 * Uso: node scripts/verificar-compartir.mjs
 */
const BASE = "https://fulbitoarena.com.ar";
const MARCA = "fulbitoarena.com.ar/p/";
const ARRANQUE = "/app";
const MAX_CHUNKS = 80;

const pendientes = new Set();
const vistos = new Set();

const rc = await fetch(`${BASE}${ARRANQUE}?cb=${Date.now()}`, {
  headers: { "cache-control": "no-cache" },
  signal: AbortSignal.timeout(40000)
});
const html = await rc.text();
console.log(`${ARRANQUE} respondio HTTP ${rc.status}`);

const anotar = (texto, base) => {
  for (const m of texto.match(/\/?_next\/static\/chunks\/[A-Za-z0-9_/[\]().-]+\.js/g) ?? []) {
    const ruta = m.startsWith("/") ? m.slice(1) : m;
    if (!vistos.has(ruta)) pendientes.add(ruta);
  }
  void base;
};

anotar(html);
console.log(`chunks declarados en el HTML: ${pendientes.size}`);

const encontrados = [];
const pila = [...pendientes];

while (pila.length && vistos.size < MAX_CHUNKS) {
  const ruta = pila.pop();
  if (vistos.has(ruta)) continue;
  vistos.add(ruta);

  let cuerpo = "";
  for (const url of [`${BASE}/_${ruta}`, `${BASE}/_next/static/chunks/${ruta.split("chunks/").pop()}`]) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) continue;
      cuerpo = await r.text();
      break;
    } catch {
      // Se prueba la otra forma; si ninguna responde, el chunk queda sin revisar y se informa.
    }
  }
  if (!cuerpo) continue;

  if (cuerpo.includes(MARCA)) {
    encontrados.push(ruta);
    console.log(`  CON LA MARCA: ${ruta}`);
  }

  for (const m of cuerpo.match(/static\/chunks\/[A-Za-z0-9_/[\]().-]+\.js/g) ?? []) {
    if (!vistos.has(m)) pila.push(m);
  }
}

console.log(`\nchunks revisados: ${vistos.size}`);
console.log(
  encontrados.length
    ? `LISTO: la direccion absoluta de la ficha viaja en ${encontrados.length} chunk(s) que sirve produccion.`
    : "NO APARECE: la marca no esta en el codigo que sirve produccion."
);
process.exit(encontrados.length ? 0 : 1);
