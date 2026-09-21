"use client";

import { photoPathInBucket, uploadPhoto } from "@/lib/photo-upload";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { safeExternalUrl } from "@/lib/stores";

/**
 * Acciones de producto compartidas por el alta guiada y por el panel del vendedor.
 *
 * Viven en un archivo aparte y no adentro de cada componente porque el mismo alta se
 * hace en dos lugares: en el asistente, cuando alguien publica su primer producto, y en
 * el panel, cuando suma el segundo. Con la logica escrita una sola vez, el limite de
 * peso de la foto y la validacion del link no pueden quedar distintos en cada pantalla.
 */

export const storePhotoBucket = "store-photos";

export type StoreProductDraft = {
  title: string;
  description: string | null;
  category: string;
  productUrl: string | null;
  photo: File | null;
};

export function readStoreProductDraft(form: FormData): StoreProductDraft {
  const photo = form.get("photo");
  return {
    title: String(form.get("title") || "").trim(),
    description: String(form.get("description") || "").trim() || null,
    category: String(form.get("category") || "otros"),
    // Se valida al leer: si el vendedor pego cualquier cosa, el link no se guarda y la
    // publicacion queda sin boton de compra en vez de con un link peligroso.
    productUrl: safeExternalUrl(String(form.get("productUrl") || "")),
    photo: photo instanceof File && photo.size > 0 ? photo : null
  };
}

/** Medidas de salida. Tienen que coincidir con los presets del optimizador. */
const imageSizes = {
  store_logo: { height: 512, width: 512 },
  store_product: { height: 600, width: 800 }
} as const;

export type StoreImageKind = keyof typeof imageSizes;

/**
 * Fondo con el que se completa la imagen cuando no llena el recuadro. Es el mismo color
 * del fondo de las tarjetas: asi el producto parece apoyado en la tarjeta y no sobre un
 * parche de otro color.
 */
const photoBackground = "#0b1019";

/**
 * Sube la foto del producto o del logo. La ruta empieza con el id del usuario porque esa es la
 * condicion de las politicas de Storage: cada uno escribe solo en su carpeta.
 *
 * El rescate de las fotos que el navegador no puede optimizar (HEIC de iPhone, archivos
 * enormes) vive en `lib/photo-upload.ts` junto con la traduccion de los errores de Storage: es
 * la misma pieza que usa el perfil del profesor, y con dos copias un arreglo quedaba en una
 * sola de las dos.
 */
export async function uploadStorePhoto(userId: string, file: File, kind: StoreImageKind = "store_product") {
  return uploadPhoto({
    background: photoBackground,
    bucket: storePhotoBucket,
    fallbackName: kind === "store_logo" ? "tienda" : "producto",
    file,
    folder: userId,
    preset: kind,
    size: imageSizes[kind]
  });
}

/** La ruta dentro del bucket, para poder borrar el archivo cuando se borra el producto. */
export function storePhotoPath(url: string | null | undefined) {
  return photoPathInBucket(url, storePhotoBucket);
}

export async function insertStoreProduct({
  draft,
  storeId,
  status = "active",
  userId
}: {
  draft: StoreProductDraft;
  storeId: string;
  status?: "active" | "paused";
  userId: string;
}) {
  const supabase = createSupabaseBrowserClient();
  /**
   * La foto NO puede matar la publicacion.
   *
   * Un caso real: el vendedor completo los tres pasos y la subida fallo porque el
   * espacio de fotos todavia no existia. Como el error cortaba todo antes del insert,
   * la tienda quedo creada y el producto NO, sin que se entendiera por que ("publique
   * y no aparece"). Perder el trabajo entero por una imagen es el peor resultado
   * posible: ahora el producto se crea igual, sin foto, y se devuelve el motivo para
   * que se pueda avisar y arreglar.
   */
  let photoUrl: string | null = null;
  let photoError: string | null = null;
  if (draft.photo) {
    try {
      photoUrl = await uploadStorePhoto(userId, draft.photo);
    } catch (error) {
      photoError = error instanceof Error ? error.message : "No se pudo subir la foto.";
    }
  }
  const { error } = await supabase.from("store_products").insert({
    store_id: storeId,
    owner_id: userId,
    title: draft.title,
    description: draft.description,
    category: draft.category,
    photo_url: photoUrl,
    product_url: draft.productUrl,
    status
  });
  if (error) throw error;
  return { photoError };
}

/**
 * Reemplaza la foto de un producto ya publicado.
 *
 * Existe por un caso real: un producto quedo publicado SIN foto porque la subida fallo
 * (el navegador no pudo decodificar el archivo) y no habia ninguna forma de arreglarlo
 * sin borrar la publicacion y cargarla de nuevo, perdiendo el link y el texto.
 */
export async function replaceStoreProductPhoto({
  photo,
  productId,
  userId
}: {
  photo: File;
  productId: string;
  userId: string;
}) {
  const supabase = createSupabaseBrowserClient();
  const photoUrl = await uploadStorePhoto(userId, photo);
  if (!photoUrl) throw new Error("No se pudo subir la foto.");
  const { error } = await supabase.from("store_products").update({ photo_url: photoUrl }).eq("id", productId);
  if (error) throw error;
  return photoUrl;
}

/**
 * Edita una publicacion ya existente: titulo, categoria, detalle, link y foto.
 *
 * Antes lo unico que se podia hacer era pausarla o borrarla: para corregir un titulo
 * habia que borrar la publicacion y cargarla de nuevo, perdiendo el link y el orden.
 * La foto es opcional: si no se elige una nueva, se conserva la que tenia.
 */
export async function updateStoreProduct({
  draft,
  existingPhotoUrl,
  productId,
  userId
}: {
  draft: StoreProductDraft;
  existingPhotoUrl: string | null;
  productId: string;
  userId: string;
}) {
  const supabase = createSupabaseBrowserClient();
  let photoUrl = existingPhotoUrl;
  let photoError: string | null = null;
  if (draft.photo) {
    try {
      photoUrl = await uploadStorePhoto(userId, draft.photo);
    } catch (error) {
      // Igual que al publicar: perder la edicion entera por la foto seria el peor
      // resultado. Se guarda el resto y se avisa que la foto no cambio.
      photoError = error instanceof Error ? error.message : "No se pudo subir la foto.";
    }
  }
  const { error } = await supabase.from("store_products").update({
    title: draft.title,
    description: draft.description,
    category: draft.category,
    photo_url: photoUrl,
    product_url: draft.productUrl
  }).eq("id", productId);
  if (error) throw error;
  return { photoError };
}

export async function setStoreProductStatus(productId: string, status: "active" | "paused") {
  const supabase = createSupabaseBrowserClient();
  const { error } = await supabase.from("store_products").update({ status }).eq("id", productId);
  if (error) throw error;
}

export async function deleteStoreProduct(product: { id: string; photo_url: string | null }) {
  const supabase = createSupabaseBrowserClient();
  const path = storePhotoPath(product.photo_url);
  const { error } = await supabase.from("store_products").delete().eq("id", product.id);
  if (error) throw error;
  // El archivo se borra despues: si la fila no se pudo borrar, no se pierde la foto.
  if (path) await supabase.storage.from(storePhotoBucket).remove([path]);
}
