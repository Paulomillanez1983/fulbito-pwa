"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { Check, Trash2, X } from "lucide-react";
import { readStoreProductDraft, updateStoreProduct } from "@/components/store-product-actions";
import { updateStore } from "@/components/store-actions";
import type { StoreEditableFields } from "@/components/store-actions";
import { storeProductCategoryOptions } from "@/lib/stores";
import type { OwnStore, StoreProduct } from "@/lib/stores";

/**
 * Formularios de edicion, compartidos por el vendedor y por el admin.
 *
 * Estan en un archivo aparte porque son EL MISMO formulario en dos contextos: el vendedor
 * corrige su publicacion y el admin corrige la de cualquiera. Con una sola copia, un
 * campo nuevo no puede quedar en una y faltar en la otra.
 *
 * `scope` decide que se puede tocar: el admin ademas puede la identidad legal (razon
 * social y CUIT), que es lo que le da destino a un reclamo y por eso no la cambia el
 * propio vendedor sin revision.
 */

const fieldClass = "store-field";

export function ProductEditForm({
  onCancel,
  onSaved,
  product,
  userId
}: {
  onCancel: () => void;
  onSaved: (message: string) => void | Promise<void>;
  product: Pick<StoreProduct, "id" | "title" | "description" | "category" | "photo_url" | "product_url">;
  userId: string;
}) {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const draft = readStoreProductDraft(new FormData(form));
    if (!draft.title) {
      setMessage("El producto necesita un titulo.");
      return;
    }
    setPending(true);
    setMessage("");
    try {
      const { photoError } = await updateStoreProduct({
        draft,
        existingPhotoUrl: product.photo_url,
        productId: product.id,
        userId
      });
      await onSaved(photoError
        ? `Se guardaron los cambios, pero la foto no se pudo subir: ${photoError}`
        : "Publicación actualizada.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo guardar.");
      setPending(false);
    }
  }

  return (
    <form className="store-edit" onSubmit={submit}>
      <label className={fieldClass}>
        <span>Título</span>
        <input defaultValue={product.title} name="title" placeholder="Qué es" required />
      </label>
      <label className={fieldClass}>
        <span>Categoría</span>
        <select defaultValue={product.category} name="category">
          {storeProductCategoryOptions.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </label>
      <label className={fieldClass}>
        <span>Detalle (opcional)</span>
        <textarea defaultValue={product.description ?? ""} name="description" rows={3} />
      </label>
      <label className={fieldClass}>
        <span>Link a tu tienda</span>
        <input defaultValue={product.product_url ?? ""} name="productUrl" placeholder="https://..." required />
      </label>
      <label className={fieldClass}>
        <span>Foto {product.photo_url ? "(elegí otra para reemplazarla)" : "(todavía no tiene)"}</span>
        <input accept="image/*" name="photo" type="file" />
      </label>
      {message ? <p className="store-edit__message">{message}</p> : null}
      <div className="store-edit__actions">
        <button disabled={pending} onClick={onCancel} type="button"><X size={14} />Cancelar</button>
        <button className="is-primary" disabled={pending} type="submit">
          <Check size={14} />{pending ? "Guardando..." : "Guardar"}
        </button>
      </div>
    </form>
  );
}

export function StoreEditForm({
  onCancel,
  onSaved,
  scope,
  store,
  userId
}: {
  onCancel: () => void;
  onSaved: (message: string, fields: StoreEditableFields) => void | Promise<void>;
  scope: "admin" | "owner";
  store: OwnStore;
  userId: string;
}) {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fields: StoreEditableFields = {
      name: String(form.get("name") ?? "").trim(),
      description: String(form.get("description") ?? "").trim(),
      legal_name: String(form.get("legal_name") ?? store.legal_name ?? "").trim(),
      tax_id: String(form.get("tax_id") ?? store.tax_id ?? "").trim(),
      phone: String(form.get("phone") ?? "").trim(),
      instagram_url: String(form.get("instagram_url") ?? "").trim(),
      mercadolibre_url: String(form.get("mercadolibre_url") ?? "").trim(),
      logo_url: store.logo_url ?? null
    };
    if (!fields.name) {
      setMessage("La tienda necesita un nombre.");
      return;
    }
    if (scope === "admin" && (!fields.legal_name || !fields.tax_id)) {
      setMessage("Sin razón social y CUIT el comercio queda sin responsable identificable.");
      return;
    }
    const logo = form.get("logo");
    setPending(true);
    setMessage("");
    try {
      const { logoError } = await updateStore({
        fields,
        logo: logo instanceof File && logo.size > 0 ? logo : null,
        scope,
        storeId: store.id,
        userId
      });
      // Se devuelven los campos ademas del mensaje: el admin actualiza su lista con lo
      // que se acaba de guardar en vez de mostrar datos viejos hasta recargar.
      await onSaved(
        logoError ? `Se guardaron los datos, pero el logo no se pudo subir: ${logoError}` : "Tienda actualizada.",
        fields
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudieron guardar los datos.");
      setPending(false);
    }
  }

  return (
    <form className="store-edit" onSubmit={submit}>
      <label className={fieldClass}>
        <span>Nombre de la tienda</span>
        <input defaultValue={store.name} name="name" required />
      </label>
      <label className={fieldClass}>
        <span>Qué vendés (opcional)</span>
        <textarea defaultValue={store.description ?? ""} name="description" rows={2} />
      </label>
      {scope === "admin" ? (
        <>
          <label className={fieldClass}>
            <span>Razón social o nombre y apellido</span>
            <input defaultValue={store.legal_name ?? ""} name="legal_name" required />
          </label>
          <label className={fieldClass}>
            <span>CUIT</span>
            <input defaultValue={store.tax_id ?? ""} inputMode="numeric" name="tax_id" required />
          </label>
        </>
      ) : null}
      <label className={fieldClass}>
        <span>WhatsApp (con código de país)</span>
        <input defaultValue={store.phone ?? ""} name="phone" placeholder="+54 9 11 ..." />
      </label>
      <label className={fieldClass}>
        <span>Link a tu tienda online</span>
        <input defaultValue={store.mercadolibre_url ?? ""} name="mercadolibre_url" placeholder="https://..." />
      </label>
      <label className={fieldClass}>
        <span>Instagram (opcional, no se muestra como contacto)</span>
        <input defaultValue={store.instagram_url ?? ""} name="instagram_url" placeholder="https://instagram.com/..." />
      </label>
      <label className={fieldClass}>
        <span>Logo {store.logo_url ? "(elegí uno para reemplazarlo)" : "(todavía no tiene)"}</span>
        <input accept="image/*" name="logo" type="file" />
      </label>
      {message ? <p className="store-edit__message">{message}</p> : null}
      <div className="store-edit__actions">
        <button disabled={pending} onClick={onCancel} type="button"><X size={14} />Cancelar</button>
        <button className="is-primary" disabled={pending} type="submit">
          <Check size={14} />{pending ? "Guardando..." : "Guardar"}
        </button>
      </div>
    </form>
  );
}

/**
 * Confirmacion en dos pasos para borrar. No se usa `window.confirm` porque en la app
 * instalada puede no mostrarse, y borrar una tienda se lleva todas sus publicaciones.
 */
export function DeleteConfirm({
  detail,
  label,
  onCancel,
  onConfirm,
  pending
}: {
  detail: string;
  label: string;
  onCancel: () => void;
  onConfirm: () => void;
  pending: boolean;
}) {
  return (
    <div className="store-delete">
      <strong><Trash2 size={14} />{label}</strong>
      <p>{detail}</p>
      <div className="store-edit__actions">
        <button disabled={pending} onClick={onCancel} type="button"><X size={14} />Cancelar</button>
        <button className="is-danger" disabled={pending} onClick={onConfirm} type="button">
          <Trash2 size={14} />{pending ? "Borrando..." : "Sí, borrar"}
        </button>
      </div>
    </div>
  );
}
