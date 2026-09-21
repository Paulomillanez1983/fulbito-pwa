/*
 * Genera el logo de Fulbito con fondo TRANSPARENTE.
 *
 * Para que sirve: es la marca del canal. Se usa como marca de agua en la grafica de transmision
 * (la que se pega en OBS) y en el bumper de marca. El icono original (`icon-512.png`) es un cuadrado
 * con fondo oscuro propio: pegado sobre el video se veria la caja negra cuadrada. Este script recorta
 * el escudo circular y deja el resto transparente de verdad (canal alfa), asi sobre el video solo se
 * ve el escudo.
 *
 * Entrada:  public/assets/icon-512.png   (512x512, cuadrado, sin alfa)
 * Salida:   public/assets/logo-fulbito-transparente.png  (256x256, RGBA, menos de 1 MB)
 *
 * Como se recorta, sin adivinar colores:
 * el icono trae su propio fondo con un degradado suave, asi que "borrar por color" romperia tambien
 * el interior oscuro del escudo (quedaria con agujeros). En vez de eso se aplica una mascara circular
 * centrada: el escudo entra completo hasta `radioOpaco` y de ahi hasta `radioTransparente` el alfa baja
 * en forma suave (antialias). Fuera de ese circulo todo queda en alfa 0, que es lo que saca las
 * esquinas cuadradas y el fondo oscuro.
 *
 * Uso:  node scripts/generate-watermark-logo.mjs
 */

import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const entrada = join(raiz, "public/assets/icon-512.png");
const salida = join(raiz, "public/assets/logo-fulbito-transparente.png");

/** Lado del archivo final. 256 alcanza para la marca de agua y pesa poco. */
const ladoFinal = 256;

/*
 * Radios del recorte, medidos sobre el icono de 512 (centro en 256,256):
 * la ultima parte con contenido del escudo esta en 218 px y de 220 a 232 queda el resplandor que se
 * apaga; por eso el circulo opaco llega a 218 y la transicion termina en 230.
 */
const radioOpaco = 218;
const radioTransparente = 230;

const { data, info } = await sharp(entrada).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height, channels } = info;
const centroX = width / 2;
const centroY = height / 2;
const margen = radioTransparente - radioOpaco;

// La mascara se aplica pixel por pixel sobre el original: el alfa queda con el borde suave del circulo.
for (let y = 0; y < height; y += 1) {
  for (let x = 0; x < width; x += 1) {
    const distancia = Math.hypot(x + 0.5 - centroX, y + 0.5 - centroY);
    const cobertura = Math.min(1, Math.max(0, (radioTransparente - distancia) / margen));
    const indice = (y * width + x) * channels;
    data[indice + 3] = Math.round(data[indice + 3] * cobertura);
  }
}

await mkdir(dirname(salida), { recursive: true });

const informacion = await sharp(data, { raw: { width, height, channels } })
  .resize(ladoFinal, ladoFinal, { fit: "cover", kernel: "lanczos3" })
  .png({ compressionLevel: 9, adaptiveFiltering: true })
  .toFile(salida);

console.log(`Logo transparente generado: ${salida}`);
console.log(`  ${informacion.width}x${informacion.height}, ${informacion.channels} canales, ${informacion.size} bytes`);
