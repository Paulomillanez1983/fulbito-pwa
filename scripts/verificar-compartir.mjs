/**
 * Verifica que el arreglo de "compartir" este publicado, mirando el codigo que sirve produccion.
 *
 * TRES INTENTOS PARA LLEGAR A ESTE METODO. Cada uno dejo anotado por que fallo, porque el camino es
 * facil de volver a recorrer:
 *
 *  1. Buscar la marca en el HTML de /app. FALLA: la pantalla de Profes entra por import dinamico, asi
 *     que su codigo no esta en el HTML inicial. Daba "no aparece" con el arreglo ya publicado.
 *
 *  2. Ir a buscar el chunk por el nombre que dejo el build local. FALLA TAMBIEN: el hash del nombre
 *     depende del contenido final del bundle, y el contenido cambia con las variables `NEXT_PUBLIC_*`
 *     con las que se construyo. El build de la maquina y el de Vercel no dan el mismo nombre.
 *
 *  3. ESTE: se le pide al chunk que PRODUCCION declara en la ficha publica. Ese chunk no es dinamico
 *     —viaja en el HTML de la pagina— y adentro esta el boton de compartir, que es lo que se quiere
 *     comprobar. No se adivina ningun nombre: se lee el que el propio sitio declara.
 *
 * La marca buscada es la que SOLO puede existir con el arreglo: el dominio publico pegado a `/p/`.
 * Antes la ficha se enlazaba de forma relativa y la unica direccion absoluta del sitio vivia en
 * metadatos del servidor.
 *
 * Uso: node scripts/verificar-compartir.mjs
 */
const BASE = "https://fulbitoarena.com.ar";
const MARCA = "fulbitoarena.com.ar/p/";
const SLUG = process.argv[2] ?? "paulo-millanez-muff0t4z";

const r = await fetch(`${BASE}/p/${SLUG}?cb=${Date.now()}`, {
  headers: { "cache-control": "no-cache" },
  signal: AbortSignal.timeout(40000)
});
const html = await r.text();
console.log(`/p/${SLUG} respondio HTTP ${r.status}`);

const chunks = [...new Set(html.match(/\/_next\/static\/[A-Za-z0-9_/[\]%().-]+\.js/g) ?? [])];
console.log(`chunks declarados en el HTML: ${chunks.length}`);

let encontrados = 0;
for (const chunk of chunks) {
  for (const url of [`${BASE}${chunk}`, `${BASE}${encodeURI(chunk)}`]) {
    try {
      const rc = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!rc.ok) continue;
      if ((await rc.text()).includes(MARCA)) {
        encontrados++;
        console.log(`  CON LA MARCA: ${chunk}`);
      }
      break;
    } catch {
      // Se prueba la otra forma de la URL; si ninguna responde, se sigue con el resto.
    }
  }
}

console.log(
  encontrados
    ? `\nLISTO: la direccion absoluta de la ficha viaja en ${encontrados} chunk(s) que sirve produccion.`
    : "\nNO APARECE: la marca no esta en el codigo que sirve produccion."
);
process.exit(encontrados ? 0 : 1);
