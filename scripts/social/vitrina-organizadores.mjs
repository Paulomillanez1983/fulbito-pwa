import sharp from "sharp";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Genera una pieza por cada tipo de organizador y las convierte a PNG, sin publicar nada.
 * Sirve para revisar el motor a ojo: titular, sticker y composición de cada tipo.
 */

const tipos = ["club", "escuela", "profe", "federacion", "cancha"];
const salida = join(process.cwd(), "contenido", "vitrina-tipos");
mkdirSync(salida, { recursive: true });

for (const [i, tipo] of tipos.entries()) {
  const fecha = `2027-05-0${i + 1}`;
  try {
    execFileSync(
      process.execPath,
      ["scripts/social/generar.mjs", "--cantidad", "1", "--desde", fecha, "--pilar", tipo, "--semilla", String(9100 + i)],
      { cwd: process.cwd(), stdio: "pipe" }
    );

    const cal = JSON.parse(readFileSync("contenido/calendario.json", "utf8").replace(/^\uFEFF/, ""));
    const pieza = cal.dias[fecha][0];
    const svg = pieza.archivo.startsWith("contenido")
      ? join(process.cwd(), pieza.archivo)
      : join(process.cwd(), "contenido", fecha, pieza.archivo);

    const destino = join(salida, `${String(i + 1).padStart(2, "0")}-${tipo}.png`);
    await sharp(svg, { density: 144 }).resize(1080, 1350, { fit: "cover" }).png({ compressionLevel: 9 }).toFile(destino);

    console.log(`${tipo.padEnd(11)} | ${String(pieza.sticker || "—").padEnd(7)} | ${pieza.titular.replace(/\n/g, " ")}`);
  } catch (error) {
    console.log(`${tipo.padEnd(11)} | ERROR: ${String(error.message).slice(0, 90)}`);
  }
}
