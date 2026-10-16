"use client";

/**
 * Recorta la persona de la foto y devuelve un PNG con fondo TRANSPARENTE.
 *
 * Por que este motor y no otro (investigado el 22/09/2026, porque los planes y las licencias
 * cambian):
 *
 * - `@imgly/background-removal` es **AGPL-3.0**. Cualquier producto cerrado que lo use queda
 *   alcanzado por la obligacion de publicar el codigo. Descartado.
 * - `briaai/RMBG-1.4` es **solo para uso no comercial**. Descartado.
 * - BiRefNet tiene buena licencia (MIT) pero se cae en el navegador: su codificador con atencion
 *   revienta la memoria de WebAssembly (`std::bad_alloc`) en maquinas normales.
 * - **MediaPipe SelfieSegmenter** (Google AI Edge) es **Apache-2.0**, el modelo pesa ~1 MB y
 *   segmenta en decenas de milisegundos. Es el unico que cumple las cuatro condiciones:
 *   gratis a escala, privado, licencia comercial y calidad suficiente.
 *
 * Todo corre en el telefono del usuario: la foto NUNCA sale del dispositivo y no hay costo por
 * imagen, que es lo que hace viable el uso masivo.
 */

/**
 * La version TIENE que coincidir con la que esta instalada en package.json
 * (`@mediapipe/tasks-vision`), porque los .wasm se piden por numero de version.
 */
export const MEDIAPIPE_VERSION = "1.0.1";

const IMAGEN_MAX = 768;
/** Debajo de esto se considera que no hay persona: se devuelve null y se usa la foto original. */
const COBERTURA_MINIMA = 0.04;
/** Curva de niveles para limpiar el matte (ver `limpiarAlfa`). */
const ALFA_BAJO = 0.06;
const ALFA_ALTO = 0.8;

type Segmentador = {
  segment: (imagen: HTMLCanvasElement) => { confidenceMasks: Array<{ getAsFloat32Array: () => Float32Array }> };
};

let segmentadorPromesa: Promise<Segmentador | null> | null = null;

/**
 * CUANTO SE ESPERA AL MOTOR, Y POR QUE AHORA ES MAS QUE ANTES (16/10/2026).
 *
 * El tope sigue existiendo por la razon de siempre: el motor baja ~11,4 MB de WebAssembly mas el modelo, y
 * NUNCA puede bloquear el guardado de la ficha. La primera version lo hacia dentro del guardado y sin tope,
 * y en un telefono con datos lentos el formulario se quedaba esperando. Ese fue un error de arquitectura.
 *
 * PERO 12 SEGUNDOS ERA POCO, Y ESO SE MIDIO. Con el tope viejo, si el motor todavia estaba bajando cuando la
 * persona guardaba, el recorte se rendia y la foto quedaba CON FONDO, con un aviso que invitaba a probar de
 * nuevo. Al segundo intento salia bien, porque el motor ya estaba cargado... y de ahi el sintoma que el dueno
 * reporto: "a veces no queda sin fondo". Es el peor sintoma posible, porque parece que la app ignora la foto
 * cuando en realidad le faltaba el archivo.
 *
 * El motor se PRECARGA al abrir el formulario (`precalentarCutout`), asi que en el caso normal -llenar el
 * nombre, el apodo y el dorsal lleva mucho mas que esto- este presupuesto ni se toca. Solo se usa cuando la
 * red es lenta y la persona guarda enseguida, y en ese caso esperar es lo correcto: la alternativa es una
 * foto con fondo que la persona no pidio.
 */
const TIEMPO_MAXIMO_DEL_MOTOR_MS = 25000;

function conTiempoLimite<T>(promesa: Promise<T>, milisegundos: number): Promise<T | null> {
  return Promise.race([
    promesa,
    new Promise<null>((listo) => {
      window.setTimeout(() => listo(null), milisegundos);
    })
  ]);
}

/**
 * Deja el motor cargando en segundo plano, para que cuando el usuario aprete guardar ya este listo.
 * Se llama cuando se abre el formulario de la ficha, no cuando guarda.
 */
export function precalentarCutout() {
  void cargarSegmentador();
}

/**
 * Carga el motor una sola vez por sesion y lo reutiliza.
 * Si falla (sin red, CDN caido, dispositivo viejo) devuelve null y el que llama sigue con la
 * foto original: la funcion de recorte nunca puede romper la subida de la foto.
 */
async function cargarSegmentador(): Promise<Segmentador | null> {
  if (!segmentadorPromesa) {
    segmentadorPromesa = (async () => {
      const vision = await import("@mediapipe/tasks-vision");
      /*
        El motor se sirve desde la propia app (/mediapipe/wasm), no desde un CDN de terceros.
        Razon de infraestructura: son 11,4 MB y en Argentina un CDN externo puede tardar o caerse, y
        si tarda, el recorte no llega. Autoalojado sale del mismo borde que sirve la app (rapido y
        cacheado). Los archivos se copian solos en la compilacion: ver scripts/copiar-mediapipe-wasm.mjs.
      */
      const fileset = await vision.FilesetResolver.forVisionTasks("/mediapipe/wasm");
      const creado = await vision.ImageSegmenter.createFromOptions(fileset, {
        baseOptions: {
          /*
            El MODELO tambien se autoaloja (244 KB), no solo el motor.

            Antes se bajaba de un CDN de Google y ESE era el punto flojo: si esa descarga tardaba o
            fallaba, el recorte devolvia null y la foto quedaba CON fondo. Al ser intermitente, el
            sintoma era "a veces no queda sin fondo", que es el peor sintoma posible: parece que la
            app ignora la foto cuando en realidad le faltaba el archivo.
          */
          modelAssetPath: "/mediapipe/models/selfie_segmenter.tflite",
          delegate: "CPU"
        },
        outputCategoryMask: false,
        outputConfidenceMasks: true,
        runningMode: "IMAGE"
      });
      return creado as unknown as Segmentador;
    })().catch(() => null);
  }
  return segmentadorPromesa;
}

function leerImagen(file: File): Promise<HTMLImageElement> {
  return new Promise((resolver, rechazar) => {
    const url = URL.createObjectURL(file);
    const imagen = new Image();
    imagen.onload = () => {
      URL.revokeObjectURL(url);
      resolver(imagen);
    };
    imagen.onerror = () => {
      URL.revokeObjectURL(url);
      rechazar(new Error("No pudimos leer esa foto."));
    };
    imagen.src = url;
  });
}

/**
 * El modelo devuelve un alfa suave. Sin tocarlo queda una neblina de color donde deberia haber
 * nada. Esta curva manda a transparente lo muy bajo, a opaco lo muy alto y suaviza solo el borde:
 * el fondo queda realmente limpio y la persona, solida.
 */
export function limpiarAlfa(valor: number): number {
  const x = Math.min(1, Math.max(0, valor));
  if (x <= ALFA_BAJO) return 0;
  if (x >= ALFA_ALTO) return 255;
  const t = (x - ALFA_BAJO) / (ALFA_ALTO - ALFA_BAJO);
  return Math.round(t * t * (3 - 2 * t) * 255);
}

/**
 * Devuelve un PNG con la persona recortada y el fondo transparente, o **null** si no se pudo
 * (no se detecto persona, no hay red, o el dispositivo no puede). Devolver null nunca es un
 * error para el usuario: significa "queda la foto original".
 */
export async function createPersonCutout(file: File): Promise<File | null> {
  try {
      const segmentador = await conTiempoLimite(cargarSegmentador(), TIEMPO_MAXIMO_DEL_MOTOR_MS);
      if (!segmentador) return null;

    const imagen = await leerImagen(file);
    if (!imagen.naturalWidth || !imagen.naturalHeight) return null;

    const escala = Math.min(1, IMAGEN_MAX / Math.max(imagen.naturalWidth, imagen.naturalHeight));
    const ancho = Math.max(1, Math.round(imagen.naturalWidth * escala));
    const alto = Math.max(1, Math.round(imagen.naturalHeight * escala));

    const lienzo = document.createElement("canvas");
    lienzo.width = ancho;
    lienzo.height = alto;
    const contexto = lienzo.getContext("2d", { willReadFrequently: true });
    if (!contexto) return null;
    contexto.drawImage(imagen, 0, 0, ancho, alto);

    const salida = segmentador.segment(lienzo);
    const mascara = salida.confidenceMasks?.[0];
    if (!mascara) return null;
    const confianza = mascara.getAsFloat32Array();
    if (!confianza?.length) return null;

    // La mascara viene chica: se arma en su tamano y despues se escala al dibujar.
    const lado = Math.round(Math.sqrt(confianza.length));
    const lienzoMascara = document.createElement("canvas");
    lienzoMascara.width = lado;
    lienzoMascara.height = lado;
    const contextoMascara = lienzoMascara.getContext("2d", { willReadFrequently: true });
    if (!contextoMascara) return null;

    const datos = contextoMascara.createImageData(lado, lado);
    let opacos = 0;
    for (let i = 0; i < confianza.length; i += 1) {
      const alfa = limpiarAlfa(confianza[i]);
      if (alfa === 255) opacos += 1;
      const posicion = i * 4;
      datos.data[posicion] = 255;
      datos.data[posicion + 1] = 255;
      datos.data[posicion + 2] = 255;
      datos.data[posicion + 3] = alfa;
    }

    // Sin persona reconocible (una foto de una cancha, una pelota, un paisaje) el recorte seria
    // una imagen vacia: mejor quedarse con la foto original.
    if (opacos / confianza.length < COBERTURA_MINIMA) return null;

    contextoMascara.putImageData(datos, 0, 0);

    contexto.clearRect(0, 0, ancho, alto);
    contexto.drawImage(imagen, 0, 0, ancho, alto);
    contexto.globalCompositeOperation = "destination-in";
    contexto.imageSmoothingEnabled = true;
    contexto.imageSmoothingQuality = "high";
    contexto.drawImage(lienzoMascara, 0, 0, ancho, alto);
    contexto.globalCompositeOperation = "source-over";

    const blob = await new Promise<Blob | null>((resolver) => lienzo.toBlob(resolver, "image/png"));
    if (!blob) return null;

    const nombre = (file.name.replace(/\.[^.]+$/, "") || "jugador").slice(0, 60);
    return new File([blob], `${nombre}-recorte.png`, { type: "image/png" });
  } catch {
    return null;
  }
}
