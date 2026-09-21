/**
 * Pasa el fondo decorativo del sitio de PNG a WebP.
 *
 * Se usa al 12% de opacidad detras de todo: no necesita el peso de un PNG de 1,8 MB.
 * El script mide el resultado (peso y diferencia de pixeles contra el original) para no
 * cambiar la imagen a ciegas.
 *
 * Uso: node scripts/convertir-fondo-a-webp.mjs
 */
import { statSync } from "node:fs";
import sharp from "sharp";

const origen = "public/brand-reference.png";
const destino = "public/brand-reference.webp";
const anchoMaximo = 1200;

const original = sharp(origen);
const meta = await original.metadata();

for (const calidad of [80, 72, 64]) {
  await sharp(origen)
    .resize({ width: Math.min(anchoMaximo, meta.width), withoutEnlargement: true })
    .webp({ quality: calidad, effort: 6 })
    .toFile(destino);
  const kb = statSync(destino).size / 1024;
  console.log(`calidad ${calidad}: ${kb.toFixed(1)} KB (${anchoMaximo}px de ancho)`);
  if (kb <= 120) break;
}

// Diferencia real contra el original: cuanta imagen se perdio con la conversion.
const escalado = await sharp(origen).resize({ width: anchoMaximo }).png().toBuffer();
const convertido = await sharp(destino).png().toBuffer();
const [a, b] = await Promise.all([sharp(escalado).raw().toBuffer({ resolveWithObject: true }), sharp(convertido).raw().toBuffer({ resolveWithObject: true })]);
let suma = 0;
let peor = 0;
const canales = a.info.channels;
for (let i = 0; i < a.data.length; i += canales) {
  for (let c = 0; c < 3; c += 1) {
    const diferencia = Math.abs(a.data[i + c] - b.data[i + c]);
    suma += diferencia;
    if (diferencia > peor) peor = diferencia;
  }
}
const pixeles = a.data.length / canales;
console.log(`original: ${(meta.width)}x${meta.height}, ${(statSync(origen).size / 1024).toFixed(0)} KB`);
console.log(`convertido: ${anchoMaximo}x${Math.round((meta.height * anchoMaximo) / meta.width)}, ${(statSync(destino).size / 1024).toFixed(1)} KB`);
console.log(`diferencia media por canal: ${(suma / (pixeles * 3)).toFixed(2)} de 255 · peor pixel: ${peor} de 255`);
