"use client";

import { prepararFotoParaSubir } from "@/lib/heic";
import { optimizeImageForUpload } from "@/lib/image-optimizer";
import type { ImageFrameOptions, UploadImagePreset } from "@/lib/image-optimizer";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

/**
 * Subida de fotos a Storage, escrita una sola vez para toda la app.
 *
 * Estaba adentro de las acciones de la tienda y ahora tambien la usa el perfil del profesor. Lo
 * que no se puede duplicar es lo de abajo: el plan B del canvas y la traduccion de los errores
 * de Storage. Con dos copias, un arreglo en una dejaba a la otra con el problema viejo — y ese
 * problema (la foto que no sube y la publicacion que se pierde) ya nos costo una tarde.
 */

type PhotoSize = { height: number; width: number };

/**
 * LO QUE UN CAMPO DE FOTO LE TIENE QUE PEDIR AL SELECTOR DEL TELEFONO.
 *
 * La regla del proyecto es no filtrar por lista de formatos: quien decide que sabe leer la app es la app
 * -que convierte a WebP antes de subir- y el selector del sistema, cuando adivina, esconde justo la foto
 * del telefono. Se centraliza aca para que el valor viva en un solo lugar, y porque un `image` seguido de
 * barra y asterisco escrito a mano en un componente rompe el limpiador de comentarios de las pruebas de
 * texto (esa secuencia parece el inicio de un comentario). Se consume como `accept={ACEPTA_IMAGENES}`.
 */
export const ACEPTA_IMAGENES = "image/*";

/**
 * Plan B cuando el optimizador no puede con la imagen.
 *
 * Dibuja la foto en un canvas del tamano del recuadro y la exporta en WebP. Rescata los casos
 * que antes se caian enteros: fotos enormes (las de 48 MP dejan sin memoria a
 * `createImageBitmap`) y archivos con metadatos raros.
 *
 * El canvas trabaja con cualquier imagen que el navegador pueda MOSTRAR, asi que si esto
 * devuelve null es porque el formato es ilegible de verdad (HEIC en Android) y ahi no hay nada
 * que se pueda hacer desde el telefono.
 */
/**
 * DE CUALQUIER FOTO, UN ARCHIVO QUE EL OPTIMIZADOR PUEDA LEER.
 *
 * POR QUE EXISTE ESTA FUNCION, Y POR QUE ES LA TERCERA VEZ QUE SE ESCRIBE ESTA IDEA.
 *
 * El S23 FE del dueño guarda las fotos en HEIC, y Chrome no decodifica ese formato -ni con `<img>` ni con
 * `createImageBitmap`-. Eso se descubrio con la foto de los jugadores y se arreglo, y el mismo arreglo se
 * volvio a escribir para la tienda. Pero la PORTADA DE UN TORNEO quedo sin el: su subida iba directo al
 * optimizador, asi que una foto del telefono lo hacia fallar y el usuario leia el error crudo del
 * navegador, en ingles, adentro del formulario de creacion:
 *
 *     "The source image cannot be decoded."
 *
 * Y como ese error salia del envio, NO SE CREABA EL TORNEO. El 08/10/2026 el dueño lo reporto con la
 * captura exacta: "Quiero crear un torneo y no me deja crearlo". Con la portada marcada como opcional en
 * el propio paso 2 -"Si no tenes una ahora, segui"-.
 *
 * Son tres pasos, y el orden importa:
 *
 *   1. HEIC a WebP, porque nada mas lo puede leer. Para cualquier otro formato el archivo vuelve intacto.
 *   2. El optimizador de siempre.
 *   3. Plan B: dibujar en un canvas y exportar a mano. Rescata fotos enormes, que dejan sin memoria a
 *      `createImageBitmap`, y archivos con metadatos raros.
 *
 * DEVUELVE `null` EN VEZ DE ROMPER, Y ESA ES LA DECISION IMPORTANTE.
 *
 * Quien decide si un archivo ilegible es un problema es quien llama, no esta funcion: la foto de un
 * jugador es obligatoria -sin foto no hay carta, asi que ahi corresponde avisar y frenar-, y la portada de
 * un torneo es opcional -"pedila si se puede, segui si no"-. Una funcion que lanza obliga a los dos a
 * frenar, y de ahi salio el defecto. Devolviendo `null`, cada llamador dice que hacer.
 */
export async function prepararImagenParaSubir({
  fallbackName,
  file,
  frameOptions,
  preset,
  size
}: {
  fallbackName: string;
  file: File;
  frameOptions?: ImageFrameOptions | null;
  preset: UploadImagePreset;
  /** El tamano del canvas del plan B, en pixeles. */
  size: PhotoSize;
}): Promise<File | null> {
  /*
   * LA LECTURA DEL ARCHIVO DEL TELEFONO TAMBIEN VA PROTEGIDA, Y ESA ERA LA FISURA.
   *
   * Esta funcion promete `null` en vez de romper -es la puerta de los datos OPCIONALES-, pero la lectura de
   * los bytes estaba ANTES del `try`, asi que era el unico paso que podia tirar la excepcion hacia afuera.
   * Y la tira de verdad: en Android el archivo vive detras de una direccion `content://` que el sistema le
   * presta al navegador mientras dura el selector. Si ese permiso se vence, `arrayBuffer()` falla y sale el
   * cartel que reporto el dueño el 08/10/2026 con la captura del formulario:
   *
   *     "El telefono no nos dejo abrir ese archivo (275565.webp, 219 KB)"
   *
   * La promesa estaba escrita, el `catch` que la cumplia no. Y como la portada del torneo entra por aca, un
   * dato OPCIONAL volvia a cortar un alta OBLIGATORIA -el mismo defecto del 08/10/2026, por la otra puerta-.
   */
  let origen: File;
  try {
    origen = await prepararFotoParaSubir(file);
  } catch {
    return null;
  }
  try {
    return await optimizeImageForUpload(origen, preset, frameOptions);
  } catch {
    return convertPhotoWithCanvas({ background: "#0b1019", fallbackName, file: origen, size });
  }
}

/** Nombre, peso y tipo de un archivo: lo que hace falta para diagnosticar una foto ilegible sin adivinar. */
export function describirArchivo(file: File): string {
  return `${file.name || "sin nombre"}, ${Math.round(file.size / 1024)} KB${file.type ? `, ${file.type}` : ""}`;
}

export async function convertPhotoWithCanvas({
  background,
  fallbackName,
  file,
  size
}: {
  background: string;
  fallbackName: string;
  file: File;
  size: PhotoSize;
}) {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement | null>((resolve) => {
      const probe = new Image();
      probe.onload = () => resolve(probe);
      probe.onerror = () => resolve(null);
      probe.src = url;
    });
    if (!image || !image.naturalWidth) return null;

    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) return null;

    /**
     * Mismo criterio que el preset: la imagen ENTERA, centrada y sin recortar (`contain`).
     *
     * Con `Math.max` (recorte centrado) se veia solo una parte del producto y ese fue el
     * reclamo. El fondo rellena lo que sobra para que el recuadro quede parejo.
     */
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const scale = Math.min(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
    const drawWidth = image.naturalWidth * scale;
    const drawHeight = image.naturalHeight * scale;
    context.drawImage(
      image,
      (canvas.width - drawWidth) / 2,
      (canvas.height - drawHeight) / 2,
      drawWidth,
      drawHeight
    );

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.74));
    if (!blob) return null;
    // Safari viejo devuelve PNG cuando le piden WebP: el nombre tiene que decir la verdad,
    // porque de ahi sale la extension del archivo guardado.
    const webp = blob.type === "image/webp";
    return new File([blob], webp ? `${fallbackName}.webp` : `${fallbackName}.png`, { type: blob.type || "image/png" });
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Optimiza y sube. Devuelve la direccion publica.
 *
 * `folder` es la primera parte de la ruta y tiene que ser el id del usuario: es la condicion
 * que piden las politicas de Storage (cada uno escribe en su carpeta, salvo en los buckets que
 * se conforman con ser el dueno del archivo).
 */
export async function uploadPhoto({
  background,
  bucket,
  fallbackName,
  file,
  folder,
  preset,
  size
}: {
  background: string;
  bucket: string;
  fallbackName: string;
  file: File;
  folder: string;
  preset: UploadImagePreset;
  size: PhotoSize;
}) {
  const supabase = createSupabaseBrowserClient();

  /*
   * LA FOTO SE LEE UNA VEZ, Y TODO LO DEMAS PASA EN MEMORIA.
   *
   * POR QUE ESTO VA PRIMERO, ANTES QUE NADA.
   *
   * La foto que elige la persona no vive adentro de la app: en Android es un archivo del telefono, detras de
   * una direccion `content://` que el sistema le presta al navegador mientras dura la pantalla del selector.
   * Despues el permiso se puede vencer, y entonces aparece en la consola el error que costo encontrar:
   *
   *   net::ERR_UPLOAD_FILE_CHANGED
   *
   * Desde ahi, CUALQUIER lectura del archivo puede fallar: la que lo decodifica para recortarlo y la que lo
   * sube. Y el cartel que ve la persona dice "No pudimos leer esa foto", que manda a buscar el problema en
   * el formato del archivo cuando el archivo estaba perfecto. Por eso se probaba con otra foto, y con la
   * misma foto reenviada por WhatsApp, y fallaban todas: el problema nunca fue la foto.
   *
   * Leyendolo UNA sola vez, al entrar, los bytes ya son nuestros. Todo lo que sigue -reconocer si es HEIC,
   * recortar, convertir a WebP y subir- trabaja sobre una copia en memoria y no depende mas del permiso del
   * sistema. Esto explica por que la prueba automatica SI funcionaba y la pantalla real no: la prueba le
   * entrega a la app una foto que ya esta en memoria.
   *
   * Y si el sistema no deja leer el archivo ni una vez, se dice con precision: es un problema de permiso del
   * telefono, no del formato, y no se le puede pedir a la persona que adivine.
   */
  /*
    Un HEIC no lo puede leer el navegador: se midio en el S23 FE y Chrome no lo decodifica por
    ninguna de las dos vias. Se pasa a WebP antes de optimizar. Para cualquier otro formato el
    archivo vuelve intacto, asi que esto no le cuesta nada a quien sube un JPG.

    Ojo: no hace falta leer los bytes aca. `prepararFotoParaSubir` YA lo hace, y es el punto por el que
    pasan todas las fotos -incluido el recorte del fondo, que ocurre antes de llegar a esta funcion-. El
    porque esta explicado alla, con la causa medida (`ERR_ACCESS_DENIED` sobre `blob:`).
  */
  const origen = await prepararFotoParaSubir(file);

  let upload = origen;
  try {
    upload = await optimizeImageForUpload(origen, preset, null);
  } catch (optimizeError) {
    const converted = await convertPhotoWithCanvas({ background, fallbackName, file: origen, size });
    if (!converted) {
      /*
        Ultimo recurso: ninguna de las dos vias pudo leer el archivo.

        El HEIC ya se convierte ANTES de llegar aca, asi que este mensaje aparece por otra cosa. Se
        incluyen los datos reales del archivo -- nombre, peso y tipo -- para poder diagnosticarlo
        sin adivinar: un tipo vacio fue justamente la pista que costo encontrar este problema la
        primera vez que aparecio.
      */
      const detalle = optimizeError instanceof Error ? optimizeError.message : "";
      throw new Error(
        `No pudimos leer esa foto (${file.name || "sin nombre"}, ${Math.round(file.size / 1024)} KB${file.type ? `, ${file.type}` : ""}). ` +
        "Probala de nuevo y, si vuelve a pasar, mandala por WhatsApp y subi la que te llega: llega en un formato que si se puede leer." +
        `${detalle ? ` [${detalle.slice(0, 80)}]` : ""}`
      );
    }
    upload = converted;
  }

  const extension = upload.type === "image/webp"
    ? "webp"
    : upload.name.split(".").pop()?.toLowerCase() || "jpg";
  const path = `${folder}/${Date.now().toString(36)}-${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from(bucket).upload(path, upload, {
    cacheControl: "31536000",
    contentType: upload.type || undefined,
    upsert: false
  });
  if (error) {
    // El error crudo de Storage no le dice nada a nadie. Los dos casos que pueden pasar se
    // traducen a algo accionable, con el detalle tecnico entre corchetes para poder
    // diagnosticar sin adivinar.
    if (/bucket/i.test(error.message)) {
      throw new Error(`Falta crear el espacio de fotos (bucket ${bucket}) en Supabase. [${error.message.slice(0, 80)}]`);
    }
    if (/row-level security|policy/i.test(error.message)) {
      throw new Error(`El espacio de fotos no acepto la subida de tu usuario. Fulbito tiene que revisar los permisos del bucket ${bucket}. [${error.message.slice(0, 80)}]`);
    }
    throw new Error(`No se pudo subir la foto: ${error.message}`);
  }
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

/** La ruta dentro del bucket, para poder borrar el archivo cuando se borra el perfil. */
export function photoPathInBucket(url: string | null | undefined, bucket: string) {
  const raw = (url ?? "").trim();
  if (!raw) return null;
  const marker = `/${bucket}/`;
  const index = raw.indexOf(marker);
  if (index < 0) return null;
  const path = raw.slice(index + marker.length).split("?")[0];
  return path || null;
}
