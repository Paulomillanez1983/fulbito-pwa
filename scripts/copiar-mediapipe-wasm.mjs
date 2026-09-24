/**
 * Copia el motor del recorte de fondo (MediaPipe) a `public/mediapipe/wasm` para servirlo desde la
 * propia app en vez de un CDN de terceros.
 *
 * Por que: son ~11,4 MB de WebAssembly. Si el CDN externo tarda o se cae, el recorte no llega y el
 * usuario se queda sin el fondo transparente. Autoalojado sale del mismo borde que sirve la app.
 *
 * Corre solo, antes de compilar (`prebuild`). Si el paquete no esta, avisa y sigue: el recorte es
 * una mejora, nunca puede romper la compilacion.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ORIGEN = join("node_modules", "@mediapipe", "tasks-vision", "wasm");
const DESTINO = join("public", "mediapipe", "wasm");

if (!existsSync(ORIGEN)) {
  console.log("[mediapipe] no se encontro el paquete; el recorte quedara inactivo hasta instalarlo.");
  process.exit(0);
}

mkdirSync(DESTINO, { recursive: true });
cpSync(ORIGEN, DESTINO, { recursive: true });

const archivos = readdirSync(DESTINO);
const bytes = archivos.reduce((total, nombre) => {
  try {
    return total + statSync(join(DESTINO, nombre)).size;
  } catch {
    return total;
  }
}, 0);

console.log(
  `[mediapipe] motor copiado a ${DESTINO}: ${archivos.length} archivos, ` +
  `${(bytes / 1024 / 1024).toFixed(1)} MB`
);

/*
  El MODELO de segmentacion se versiona en `vendor/mediapipe` y se copia desde aca.

  Por que no se baja de internet en la compilacion: una compilacion sin red dejaria la app sin
  recorte de fondo y nadie se enteraria hasta ver una foto con fondo. Y por que no vive directo en
  `public/mediapipe/`: esa carpeta esta ignorada por git y se regenera en cada compilacion.
*/
const MODELO_ORIGEN = join("vendor", "mediapipe", "selfie_segmenter.tflite");
const MODELO_DESTINO = join("public", "mediapipe", "models", "selfie_segmenter.tflite");
if (existsSync(MODELO_ORIGEN)) {
  mkdirSync(join("public", "mediapipe", "models"), { recursive: true });
  cpSync(MODELO_ORIGEN, MODELO_DESTINO);
  console.log(`[mediapipe] modelo copiado: ${(statSync(MODELO_DESTINO).size / 1024).toFixed(0)} KB`);
} else {
  console.warn(
    "[mediapipe] FALTA vendor/mediapipe/selfie_segmenter.tflite: el recorte de fondo va a quedar " +
    "inactivo y las fotos subiran CON fondo."
  );
}
