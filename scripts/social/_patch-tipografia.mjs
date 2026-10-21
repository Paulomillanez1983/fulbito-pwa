import { readFileSync, writeFileSync } from "node:fs";

const ruta = "scripts/social/foto.mjs";
let t = readFileSync(ruta, "utf8").replace(/\r\n/g, "\n");
let fallos = 0;

function cambio(viejo, nuevo, etiqueta) {
  if (!t.includes(viejo)) {
    console.error(`NO MATCH: ${etiqueta}`);
    fallos += 1;
    return;
  }
  t = t.replace(viejo, nuevo);
}

/* 1. Tres familias tipográficas y cuatro botones. */
cambio(
  'const FUENTE = "\'Arial Black\',\'Segoe UI\',system-ui,sans-serif";',
  `const FUENTE = "'Arial Black','Segoe UI',system-ui,sans-serif";

/* TRES MODELOS DE ESCRITURA Y CUATRO BOTONES (21/10/2026).
   Cambiar solo la disposición dejaba la misma voz: misma letra, mismo botón, misma sensación. Estos
   tres estilos cambian el tono de la pieza, y rotan para que el feed no se lea igual todos los días. */
const ESTILOS = {
  impacto: { familia: FUENTE, mayusculas: true, tracking: -1.6, peso: 900 },
  editorial: { familia: "Georgia,'Times New Roman',serif", mayusculas: false, tracking: -0.4, peso: 700 },
  tecnica: { familia: "'Courier New',monospace", mayusculas: true, tracking: 1.2, peso: 700 }
};
const ESTILO = ESTILOS[datos.estilo ?? "impacto"] ?? ESTILOS.impacto;
const BOTON = datos.boton ?? "pill";`,
  "estilos"
);

/* 2. Titular con la familia y el tono del estilo elegido. */
cambio(
  '`<text x="${margen}" y="${primeraLinea + i * interlineado}" fill="#ffffff" font-family="${FUENTE}" font-size="${titularTamano}" font-weight="900" letter-spacing="-1.6">${escapar(linea)}</text>`',
  '`<text x="${margen}" y="${primeraLinea + i * interlineado}" fill="#ffffff" font-family="${ESTILO.familia}" font-size="${titularTamano}" font-weight="${ESTILO.peso}" letter-spacing="${ESTILO.tracking}">${escapar(ESTILO.mayusculas ? linea.toUpperCase() : linea)}</text>`',
  "titular"
);

/* 3. Botones: píldora, bloque, borde y línea. */
cambio(
  '`<rect x="${margen}" y="${baseCta}" width="${ancho - margen * 2}" height="88" rx="44" fill="#ffd23f"/>\n    <text x="${ancho / 2}" y="${baseCta + 57}" fill="#101010" font-family="${FUENTE}" font-size="30" font-weight="900" text-anchor="middle">${escapar(datos.cta)}</text>`',
  `(() => {
      const texto = escapar(datos.cta);
      if (BOTON === "bloque") {
        return \`<rect x="${margen}" y="${baseCta}" width="${ancho - margen * 2}" height="96" rx="6" fill="#ffd23f"/><text x="${ancho / 2}" y="${baseCta + 61}" fill="#101010" font-family="${FUENTE}" font-size="31" font-weight="900" text-anchor="middle" letter-spacing="0.5">${texto}</text>\`;
      }
      if (BOTON === "borde") {
        return \`<rect x="${margen}" y="${baseCta}" width="${ancho - margen * 2}" height="92" rx="10" fill="none" stroke="#ffd23f" stroke-width="3"/><text x="${ancho / 2}" y="${baseCta + 59}" fill="#ffd23f" font-family="${FUENTE}" font-size="29" font-weight="900" text-anchor="middle" letter-spacing="1">${texto}</text>\`;
      }
      if (BOTON === "linea") {
        return \`<text x="${margen}" y="${baseCta + 58}" fill="#ffd23f" font-family="${FUENTE}" font-size="34" font-weight="900" letter-spacing="0.4">${texto} →</text><rect x="${margen}" y="${baseCta + 74}" width="${Math.min(520, texto.length * 22)}" height="4" fill="#ffd23f"/>\`;
      }
      return \`<rect x="${margen}" y="${baseCta}" width="${ancho - margen * 2}" height="88" rx="44" fill="#ffd23f"/><text x="${ancho / 2}" y="${baseCta + 57}" fill="#101010" font-family="${FUENTE}" font-size="30" font-weight="900" text-anchor="middle">${texto}</text>\`;
    })()`,
  "botón"
);

writeFileSync(ruta, t, "utf8");
console.log(fallos === 0 ? "tipografía y botones aplicados" : `quedaron ${fallos} sin aplicar`);
