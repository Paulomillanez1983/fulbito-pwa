/**
 * Convierte las dos pelotas de SVG a PNG con transparencia.
 *
 * Por que se generan por codigo y no a mano: el aviso se arma con el mismo dibujo que usa la
 * app, asi que si alguien toca el SVG, se vuelve a correr esto y los PNG quedan iguales.
 * Los tamanos son los que pide el sistema: 192 para el icono (lo que se ve grande en la
 * notificacion) y 96 para el globito de la barra de estado.
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import sharp from "sharp";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assets = path.join(raiz, "public", "assets");

const trabajos = [
  { svg: "notification-ball.svg", png: "notification-ball.png", lado: 192 },
  { svg: "notification-badge.svg", png: "notification-badge.png", lado: 96 }
];

for (const trabajo of trabajos) {
  const origen = path.join(assets, trabajo.svg);
  const destino = path.join(assets, trabajo.png);
  const dibujo = await readFile(origen);
  const png = await sharp(dibujo, { density: 384 })
    .resize(trabajo.lado, trabajo.lado, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toBuffer();
  await writeFile(destino, png);
  const meta = await sharp(png).metadata();
  console.log(`${trabajo.png}: ${meta.width}x${meta.height} con transparencia=${meta.hasAlpha} (${png.length} bytes)`);
}
