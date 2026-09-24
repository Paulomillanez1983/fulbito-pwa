/**
 * Baja las dos placas que se comparten y las guarda una al lado de la otra para compararlas.
 *
 * POR QUE: el usuario mando dos fichas y dijo "me gusta mas la de Paulo que la de Maximo". Eso se
 * comprueba mirando las dos imagenes reales y comparando los datos que las alimentan, en vez de
 * suponer cual es la diferencia por el nombre.
 *
 * Uso: node scripts/comparar-tarjetas.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = "https://fulbitoarena.com.ar";
const FICHAS = [
  ["paulo", "paulo-millanez-muff0t4z"],
  ["maximo", "maximo-millanez-mufo7qqb"]
];

mkdirSync("../capturas", { recursive: true });

for (const [etiqueta, slug] of FICHAS) {
  console.log(`\n=== ${etiqueta}  /p/${slug} ===`);

  const pagina = await fetch(`${BASE}/p/${slug}?cb=${Date.now()}`, { signal: AbortSignal.timeout(40000) });
  console.log(`  pagina: HTTP ${pagina.status}`);

  const html = await pagina.text();
  const meta = (p) => html.match(new RegExp(`property="${p}"[^>]+content="([^"]*)"`, "i"))?.[1] ?? "(no declarada)";
  console.log(`  og:title       ${meta("og:title")}`);
  console.log(`  og:description ${meta("og:description").slice(0, 110)}`);
  console.log(`  og:image       ${meta("og:image")}`);

  const imagen = await fetch(`${BASE}/p/${slug}/opengraph-image?cb=${Date.now()}`, {
    signal: AbortSignal.timeout(60000)
  });
  const bytes = Buffer.from(await imagen.arrayBuffer());
  const tipo = imagen.headers.get("content-type") ?? "";
  const extension = tipo.includes("webp") ? "webp" : "jpg";
  console.log(`  placa:  HTTP ${imagen.status}  ${tipo}  ${bytes.length} bytes`);
  writeFileSync(`../capturas/tarjeta-${etiqueta}.${extension}`, bytes);
}

/* Los datos que alimentan cada placa: si la diferencia esta en la placa, aca se ve de donde sale. */
const crudo = (await import("node:fs")).readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const env = Object.fromEntries(
  crudo
    .split(/\r?\n/)
    .filter((l) => l && !l.trim().startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    })
);

console.log("\n=== datos que alimentan las placas ===");
const slugs = FICHAS.map(([, s]) => s).join(",");
const r = await fetch(
  `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/professors?slug=in.(${slugs})&select=slug,name,kind,disciplines,neighborhood,bio,photo_url,instagram_url,latitude,longitude,status`,
  {
    headers: {
      apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}`
    }
  }
);
const filas = await r.json();
for (const f of filas) {
  console.log(`\n  ${f.slug}`);
  console.log(`    tipo         ${f.kind}`);
  console.log(`    disciplinas  ${JSON.stringify(f.disciplines)}`);
  console.log(`    barrio       ${f.neighborhood}`);
  console.log(`    bio          ${f.bio ? `${f.bio.length} caracteres` : "vacia"}`);
  console.log(`    foto         ${f.photo_url ? "si" : "NO TIENE"}`);
  console.log(`    instagram    ${f.instagram_url ?? "no tiene"}`);
  console.log(`    ubicacion    ${f.latitude !== null && f.longitude !== null ? "si" : "NO TIENE"}`);
  console.log(`    estado       ${f.status}`);
}
