/**
 * Copia el MOTOR de la voz libre (ONNX Runtime) a `public/voz/wasm` para servirlo desde la propia app
 * en vez de un CDN de terceros.
 *
 * Por que: la libreria de la voz libre trae escrito a mano un CDN (`cdnjs`) con la version 1.18.0 del
 * motor, pero el motor que realmente usa es otro (el instalado, 1.30.0). Esa version vieja no tiene el
 * archivo que el motor le pide, asi que el motor no arrancaba NUNCA: la voz libre quedaba muerta y el
 * sorteo seguia con la voz del telefono, que en muchos aparatos es la de España. Autoalojado, el
 * archivo es el que corresponde al motor instalado y sale del mismo borde que sirve la app.
 *
 * Corre solo, antes de compilar (`prebuild`). Si el paquete no esta, avisa y sigue: la voz del telefono
 * sigue siendo la red de seguridad, asi que esto no puede romper la compilacion.
 *
 * Se copian UNICAMENTE los dos archivos que pide el motor.
 * (los `.jsep` y `.jspi` son para WebGPU y WebAssembly de otra clase: no se usan y pesan 27 y 16 MB.)
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ORIGEN = join("node_modules", "onnxruntime-web", "dist");
const DESTINO = join("public", "voz", "wasm");
const ARCHIVOS = ["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"];

if (!existsSync(ORIGEN)) {
  console.log("[voz] no se encontro onnxruntime-web; la voz libre quedara inactiva hasta instalarlo.");
  process.exit(0);
}

mkdirSync(DESTINO, { recursive: true });

let bytes = 0;
for (const archivo of ARCHIVOS) {
  const desde = join(ORIGEN, archivo);
  if (!existsSync(desde)) {
    console.warn(`[voz] FALTA ${desde}: el motor de la voz no va a arrancar (el sorteo usara la voz del telefono).`);
    continue;
  }
  const hasta = join(DESTINO, archivo);
  copyFileSync(desde, hasta);
  bytes += statSync(hasta).size;
}

console.log(`[voz] motor copiado a ${DESTINO}: ${ARCHIVOS.length} archivos, ${(bytes / 1024 / 1024).toFixed(1)} MB`);
