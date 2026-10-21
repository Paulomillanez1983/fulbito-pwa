import sharp from "sharp";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const cal = JSON.parse(readFileSync("contenido/calendario.json", "utf8").replace(/^\uFEFF/, ""));
const salida = join(process.cwd(), "contenido", "vitrina-tipos");
mkdirSync(salida, { recursive: true });

const vistos = new Map();

for (const [fecha, dia] of Object.entries(cal.dias)) {
  for (const pieza of dia) {
    if (vistos.has(pieza.pilar)) continue;
    const svg = pieza.archivo.startsWith("contenido")
      ? join(process.cwd(), pieza.archivo)
      : join(process.cwd(), "contenido", fecha, pieza.archivo);
    const destino = join(salida, `${String(vistos.size + 1).padStart(2, "0")}-${pieza.pilar}.png`);
    try {
      const info = await sharp(svg, { density: 144 })
        .resize(1080, 1350, { fit: "cover" })
        .png({ compressionLevel: 9 })
        .toFile(destino);
      vistos.set(pieza.pilar, destino);
      console.log(`${pieza.pilar.padEnd(11)} ${pieza.titular.replace(/\n/g, " ").slice(0, 44)} · ${Math.round(info.size / 1024)} KB`);
    } catch (error) {
      console.log(`ERROR ${pieza.pilar}: ${error.message}`);
    }
    if (vistos.size >= 5) break;
  }
  if (vistos.size >= 5) break;
}
