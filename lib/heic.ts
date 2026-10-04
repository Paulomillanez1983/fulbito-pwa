"use client";

/**
 * Puente para las fotos HEIC/HEIF.
 *
 * Chrome en Android NO sabe leer HEIC: ni con `<img>` ni con `createImageBitmap`. La camara del
 * S23 FE guarda en ese formato, asi que la foto del usuario rebotaba con "The source image could
 * not be decoded" y no habia ningun ajuste del lado de la app que lo evitara -- se midio en el
 * telefono: el JPG entra, el HEIC no.
 *
 * Se decodifica en el propio aparato con libheif (WASM autoalojado, sin mandar la foto a ningun
 * servicio) y se entrega un WebP. WebP y no JPG porque pesa menos: medido en el S23 FE, 105 KB
 * contra 122 KB a la medida de la carta y 798 KB contra 895 KB a 2048 px.
 *
 * El decodificador se carga SOLO si el archivo es HEIC (import dinamico), asi que quien sube un
 * JPG no paga ni un byte ni un milisegundo de mas.
 */

/**
 * Marcas de contenedor que corresponden a HEIC/HEIF (incluye los envoltorios genericos).
 *
 * Se agregaron las que faltaban: `heif` a secas y las variantes de secuencia `heics`/`heifs`. El sistema
 * puede entregar la foto con cualquiera de estas, y una marca que no figure aca hace que la foto se trate
 * como un formato que el navegador NO sabe leer: el resultado es el cartel "No pudimos leer esa foto".
 */
const MARCAS_HEIC = new Set([
  "heic",
  "heix",
  "hevc",
  "hevx",
  "heim",
  "heis",
  "hevm",
  "hevs",
  "mif1",
  "msf1",
  "heif",
  "heics",
  "heifs"
]);

/**
 * Tope de pixeles que se aceptan decodificar.
 *
 * El volcado de pixeles reserva 4 bytes por pixel: una foto de 50 MP pide 200 MB. Por encima de
 * este tope se prefiere avisar antes que arriesgar que el navegador se quede sin memoria.
 */
const MAX_PIXELES = 80_000_000;

/** Lado mayor al que se reduce el resultado. El preset mas grande de la app es 640x760. */
const LADO_MAXIMO_POR_DEFECTO = 2048;

type HeifImagen = {
  display(destino: { data: Uint8ClampedArray; height: number; width: number }, listo: (salida?: unknown) => void): void;
  get_height(): number;
  get_width(): number;
};

type ApiLibheif = {
  HeifDecoder: new () => { decode(datos: Uint8Array): HeifImagen[] };
};

/**
 * Mira los primeros bytes del archivo.
 *
 * Se decide por el CONTENIDO y no por el nombre ni por `file.type`: en Android el selector suele
 * entregar el HEIC con el tipo vacio, y ese dato vacio fue justamente la pista que costo encontrar.
 */
export async function esHeic(file: File): Promise<boolean> {
  try {
    /*
     * Se leen los primeros 64 bytes y NO alcanza con la marca principal.
     *
     * Un mismo archivo HEIF puede venir con una marca principal generica (`mif1`, `msf1`, o incluso una
     * envoltura de video) y la marca que de verdad lo delata -`heic`- entre las marcas COMPATIBLES, que van
     * mas adelante en la misma cabecera. Mirando solo las 4 letras que siguen a `ftyp`, esos archivos
     * pasaban como "no es HEIC", se mandaban al decodificador comun y el navegador los rechazaba.
     */
    const cabecera = new Uint8Array(await file.slice(0, 64).arrayBuffer());
    if (cabecera.length < 12) return false;
    if (String.fromCharCode(...cabecera.subarray(4, 8)) !== "ftyp") return false;
    // Primero la marca principal...
    if (MARCAS_HEIC.has(String.fromCharCode(...cabecera.subarray(8, 12)))) return true;
    // ...y despues todas las compatibles, que van de a 4 bytes a partir del byte 16.
    for (let i = 16; i + 4 <= cabecera.length; i += 4) {
      if (MARCAS_HEIC.has(String.fromCharCode(...cabecera.subarray(i, i + 4)))) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Consigue la API de libheif sin importar como la haya envuelto el bundler.
 *
 * El paquete entrega un CommonJS cuya exportacion puede llegar como el modulo ya listo, como la
 * fabrica de emscripten (que hay que invocar) o como promesa. Se cubren las tres.
 */
async function cargarLibheif(): Promise<ApiLibheif> {
  const bruto = (await import("libheif-js/wasm-bundle")) as { default?: unknown } | unknown;
  let api: unknown = (bruto as { default?: unknown })?.default ?? bruto;
  if (typeof api === "function") api = await (api as () => Promise<unknown>)();
  const anidado = (api as { default?: unknown })?.default;
  if (anidado && typeof anidado === "object") api = anidado;
  return api as ApiLibheif;
}

/**
 * Convierte un HEIC a WebP. Devuelve null si no se pudo, para que quien llama decida que decir.
 *
 * El nombre del archivo conserva el original y solo cambia la extension: asi el usuario reconoce
 * su foto en cualquier mensaje de error posterior.
 */
export async function convertirHeic(file: File, ladoMaximo = LADO_MAXIMO_POR_DEFECTO): Promise<File | null> {
  try {
    const libheif = await cargarLibheif();
    const imagenes = new libheif.HeifDecoder().decode(new Uint8Array(await file.arrayBuffer()));
    const imagen = imagenes?.[0];
    if (!imagen) return null;

    const ancho = imagen.get_width();
    const alto = imagen.get_height();
    if (!ancho || !alto || ancho * alto > MAX_PIXELES) return null;

    // Volcado de pixeles: es el paso caro (medido: 3,6 s para 50 MP en el S23 FE).
    const destino = { data: new Uint8ClampedArray(ancho * alto * 4), height: alto, width: ancho };
    await new Promise<void>((resolver, rechazar) =>
      imagen.display(destino, (salida) => (salida ? resolver() : rechazar(new Error("libheif no devolvio la imagen"))))
    );

    /*
      Se reduce ANTES de armar el lienzo grande: una foto de 50 MP no se dibuja a tamano completo.
      El lienzo final solo necesita cubrir con holgura el preset mas grande de la app.
    */
    const escala = Math.min(1, ladoMaximo / Math.max(ancho, alto));
    const reducido = await createImageBitmap(new ImageData(destino.data, ancho, alto), {
      resizeHeight: Math.max(1, Math.round(alto * escala)),
      resizeQuality: "high",
      resizeWidth: Math.max(1, Math.round(ancho * escala))
    });

    const lienzo = document.createElement("canvas");
    lienzo.width = reducido.width;
    lienzo.height = reducido.height;
    const contexto = lienzo.getContext("2d");
    if (!contexto) return null;
    contexto.drawImage(reducido, 0, 0);
    reducido.close();

    const blob = await new Promise<Blob | null>((resolver) => lienzo.toBlob(resolver, "image/webp", 0.92));
    if (!blob) return null;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "foto"}.webp`, { type: "image/webp" });
  } catch {
    return null;
  }
}

/**
 * Deja el archivo listo para subir: si es HEIC lo convierte, si no lo devuelve intacto.
 *
 * Es idempotente a proposito. La subida del jugador pasa por dos capas (el conjunto de fotos y la
 * subida generica), asi que se llama en las dos sin riesgo: un WebP ya convertido no vuelve a
 * pasar por el decodificador.
 */
export async function prepararFotoParaSubir(file: File, ladoMaximo = LADO_MAXIMO_POR_DEFECTO): Promise<File> {
  /*
   * PRIMERO SE LEE EL ARCHIVO, UNA SOLA VEZ. DESPUES DE ESTO, TODO PASA EN MEMORIA.
   *
   * LA CAUSA DE TODO EL PROBLEMA, MEDIDA EN EL TELEFONO DEL CANAL.
   *
   * La foto que elige la persona no vive adentro de la app: en Android es un archivo del telefono, detras de
   * una direccion `content://` que el sistema le presta al navegador mientras dura la pantalla del selector.
   * Despues, CUALQUIER lectura de ese archivo por direccion `blob:` -que es como el navegador dibuja una
   * foto en un canvas- queda rechazada:
   *
   *   net::ERR_ACCESS_DENIED  |  blob:https://fulbitoarena.com.ar/f6387d1f-...
   *
   * Y esa lectura pasa TRES veces: al recortar el fondo, al optimizar y al subir. Por eso el cartel decia
   * "No pudimos leer esa foto" con CUALQUIER foto -otra, o la misma reenviada por WhatsApp-, y por eso la
   * prueba automatica si funcionaba: le entrega a la app una foto que ya esta en memoria.
   *
   * Leyendo los bytes UNA vez, al entrar por aca, lo que sigue -reconocer el HEIC, recortar, optimizar y
   * subir- trabaja sobre una copia nuestra y no depende mas del permiso del sistema.
   *
   * Va ACA y no en la subida porque este es el punto por el que pasan TODAS las fotos: las dos pantallas lo
   * llaman antes de recortar. Ponerlo mas adelante dejaba el recorte del fondo con el archivo del telefono.
   *
   * Si el sistema no deja leer el archivo ni una vez, se dice con precision: es un permiso del telefono, no
   * el formato del archivo, y no se le puede pedir a la persona que lo adivine.
   */
  let enMemoria = file;
  try {
    const bytes = await file.arrayBuffer();
    enMemoria = new File([bytes], file.name || "foto.jpg", { type: file.type || "image/jpeg" });
  } catch {
    throw new Error(
      `El teléfono no nos dejó abrir ese archivo (${file.name || "sin nombre"}, ${Math.round(file.size / 1024)} KB). ` +
        "Probá eligiendo la foto de nuevo; si sigue igual, mandala por WhatsApp y subí la copia que llega."
    );
  }

  if (!(await esHeic(enMemoria))) return enMemoria;
  return (await convertirHeic(enMemoria, ladoMaximo)) ?? enMemoria;
}
