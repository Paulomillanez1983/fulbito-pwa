/**
 * Compara la vista previa (Open Graph) de dos enlaces distintos de Fulbito.
 *
 * Por que existe: el usuario conto un retroceso —"cuando comparte su perfil por redes aparece
 * solamente la imagen generica"— y eso se puede comprobar en vez de discutirlo. Un enlace mal
 * compartido no se ve en la app: solo se ve del otro lado, en el chat del que lo recibe.
 *
 * Uso: node scripts/comparar-vista-previa.mjs [slug]
 */
const SLUG = process.argv[2] ?? "paulo-millanez-muff0t4z";
const BASE = "https://fulbitoarena.com.ar";

const ENLACES = [
  ["FICHA publica  /p/{slug}", `${BASE}/p/${SLUG}`],
  ["LA APP         /app", `${BASE}/app`],
  ["PORTADA        /", `${BASE}/`]
];

const meta = (html, propiedad) => {
  const re = new RegExp(`<meta[^>]+property="${propiedad}"[^>]+content="([^"]*)"`, "i");
  const alt = new RegExp(`<meta[^>]+content="([^"]*)"[^>]+property="${propiedad}"`, "i");
  return html.match(re)?.[1] ?? html.match(alt)?.[1] ?? "(no declarada)";
};

for (const [titulo, url] of ENLACES) {
  try {
    const r = await fetch(`${url}?cb=${Date.now()}`, { signal: AbortSignal.timeout(40000) });
    const html = await r.text();
    console.log(`\n=== ${titulo} ===`);
    console.log(`  og:title       ${meta(html, "og:title")}`);
    console.log(`  og:image       ${meta(html, "og:image")}`);
    console.log(`  og:description ${meta(html, "og:description").slice(0, 100)}`);
  } catch (e) {
    console.log(`\n=== ${titulo} ===\n  ERROR ${e.message}`);
  }
}

console.log(
  "\nSi la ficha declara una imagen propia (/p/{slug}/opengraph-image) y /app declara la generica" +
    "\n(og-fulbito-arena-v2.jpg), entonces compartir desde adentro de la app manda la generica: exactamente" +
    "\nla vista previa sin cara que el profe describio."
);
