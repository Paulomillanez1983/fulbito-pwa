"use client";

import { storePhotoBucket, storePhotoPath, uploadStorePhoto } from "@/components/store-product-actions";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { OwnStore } from "@/lib/stores";

/**
 * Acciones sobre la TIENDA (no sobre sus publicaciones).
 *
 * Las usan los dos lados: el vendedor con sus propios datos y el admin con los de
 * cualquiera. Las politicas de la base ya lo permiten (`los duenos pueden actualizar su
 * tienda` y `los admins pueden administrar tiendas`), y el trigger de campos internos
 * cuida que desde el cliente nadie se cambie el estado ni el titular: eso sigue siendo
 * decision de Fulbito.
 */

export type StoreEditableFields = {
  name: string;
  description: string;
  legal_name: string;
  tax_id: string;
  phone: string;
  instagram_url: string;
  mercadolibre_url: string;
  logo_url: string | null;
};

/** Campos que puede tocar cada rol. El admin ademas puede la identidad legal. */
const ownerFields = ["name", "description", "phone", "instagram_url", "mercadolibre_url", "logo_url"] as const;
const adminExtraFields = ["legal_name", "tax_id"] as const;

export async function updateStore({
  fields,
  logo,
  scope,
  storeId,
  userId
}: {
  fields: StoreEditableFields;
  logo: File | null;
  scope: "admin" | "owner";
  storeId: string;
  userId: string;
}) {
  const supabase = createSupabaseBrowserClient();
  const changes: Record<string, string | null> = {};
  const allowed = scope === "admin" ? [...ownerFields, ...adminExtraFields] : ownerFields;
  allowed.forEach((field) => {
    changes[field] = fields[field];
  });

  let logoError: string | null = null;
  if (logo) {
    try {
      changes.logo_url = await uploadStorePhoto(userId, logo, "store_logo");
    } catch (error) {
      logoError = error instanceof Error ? error.message : "No se pudo subir el logo.";
    }
  }

  const { error } = await supabase.from("stores").update(changes).eq("id", storeId);
  if (error) throw error;
  return { logoError };
}

/**
 * Borra la tienda y todo lo que cuelga de ella.
 *
 * Los productos caen solos (la relacion es `on delete cascade`), pero las FOTOS no: si
 * no se borran quedan ocupando lugar en el bucket para siempre y nadie se acuerda de
 * ellas. Se piden antes de borrar la fila, porque despues ya no hay donde buscarlas.
 */
export async function deleteStore({ store }: { store: Pick<OwnStore, "id" | "logo_url"> }) {
  const supabase = createSupabaseBrowserClient();

  const { data: products } = await supabase
    .from("store_products")
    .select("photo_url")
    .eq("store_id", store.id);

  const paths = [
    ...(products ?? []).map((product) => storePhotoPath(product.photo_url)),
    storePhotoPath(store.logo_url ?? null)
  ].filter((path): path is string => Boolean(path));

  const { error } = await supabase.from("stores").delete().eq("id", store.id);
  if (error) throw error;

  // Los archivos se borran despues: si la fila no se pudo borrar, no se pierden las fotos.
  if (paths.length) await supabase.storage.from(storePhotoBucket).remove(paths);
}
