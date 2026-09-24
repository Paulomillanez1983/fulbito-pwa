/**
 * Espera a que produccion publique la tarjeta nueva y la comprueba de punta a punta.
 *
 * LA MARCA ES LA METADATA, y por eso es confiable: no hay que adivinar nombres de archivo ni
 * comparar hashes (que cambian entre el build de la maquina y el de Vercel porque las variables
 * `NEXT_PUBLIC_*` se incrustan en el bundle). Lo que se mira es lo que ve WhatsApp cuando alguien
 * pega el enlace: la etiqueta `og:image` del HTML.
 *
 * Uso: node scripts/verificar-tarjeta.mjs [intentos]
 */
const BASE = "https://fulbitoarena.com.ar";
const ESPERADA = "/og-fulbito-arena-v2.jpg";
const VIEJA = "/og-fulbito-arena.jpg";
const INTENTOS = Number(process.argv[2] ?? 14);
const ESPERA_MS = 25000;

function leerMeta(html) {
  const patrones = [
    /<meta[^>]+property="og:image"[^>]+content="([^"]*)"/i,
    /<meta[^>]+content="([^"]*)"[^>]+property="og:image"/i
  ];
  for (const p of patrones) {
    const m = html.match(p);
    if (m) return m[1];
  }
  return null;
}

async function revisar(ruta) {
  const r = await fetch(`${BASE}${ruta}?cb=${Date.now()}`, {
    headers: { "cache-control": "no-cache" },
    signal: AbortSignal.timeout(30000)
  });
  if (!r.ok) return { ruta, http: r.status, imagen: null };
  return { ruta, http: r.status, imagen: leerMeta(await r.text()) };
}

for (let i = 1; i <= INTENTOS; i++) {
  const resultados = [];
  for (const ruta of ["/", "/app"]) {
    try {
      resultados.push(await revisar(ruta));
    } catch (e) {
      resultados.push({ ruta, http: `ERROR ${e.message}`, imagen: null });
    }
  }

  console.log(`[${i}/${INTENTOS}]`);
  for (const r of resultados) {
    const estado = r.imagen?.includes("v2") ? "NUEVA" : r.imagen?.includes(VIEJA) ? "VIEJA" : "?";
    console.log(`   ${r.ruta.padEnd(6)} HTTP ${String(r.http).padEnd(12)} ${estado}  ${r.imagen ?? ""}`);
  }

  const listo = resultados.every((r) => r.imagen?.includes("v2"));
  if (listo) {
    // Ultima comprobacion: que la imagen exista de verdad y cumpla la medida que piden las redes.
    const img = await fetch(`${BASE}${ESPERADA}`, { signal: AbortSignal.timeout(30000) });
    const bytes = Buffer.from(await img.arrayBuffer());
    console.log(`\n${ESPERADA}`);
    console.log(`   HTTP ${img.status}  ${img.headers.get("content-type")}  ${Math.round(bytes.length / 1024)} KB`);
    const ok = img.ok && bytes.length > 20000 && bytes.length < 300 * 1024;
    console.log(ok ? "LISTO: la tarjeta nueva esta publicada y con el peso correcto." : "ATENCION: la imagen no cumple peso o no responde.");
    process.exit(ok ? 0 : 1);
  }

  if (i < INTENTOS) await new Promise((r) => setTimeout(r, ESPERA_MS));
}

console.log("\nNO CAMBIO TODAVIA: puede seguir construyendo, o fallo el deploy en Vercel.");
process.exit(1);
