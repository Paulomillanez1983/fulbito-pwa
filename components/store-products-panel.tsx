"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { ImagePlus, Package, Pause, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { DeleteConfirm, ProductEditForm } from "@/components/store-edit-forms";
import {
  deleteStoreProduct,
  insertStoreProduct,
  readStoreProductDraft,
  replaceStoreProductPhoto,
  setStoreProductStatus
} from "@/components/store-product-actions";
import { storeProductCategoryLabel, storeProductCategoryOptions, storeProductStatusLabels } from "@/lib/stores";
import type { StoreProduct } from "@/lib/stores";

/**
 * Panel del vendedor: sus productos, uno por uno.
 *
 * El alta y la edicion de estado se hacen desde aca despues del alta inicial. El
 * producto se publica en el momento; lo que lo hace visible o invisible es el estado
 * del vendedor, que lo define Fulbito. Si el vendedor queda suspendido, todo su
 * catalogo desaparece sin tocar una sola fila de productos.
 */
export function StoreProductsPanel({
  initialOpen = false,
  onChanged,
  products,
  storeId,
  userId
}: {
  initialOpen?: boolean;
  onChanged: () => void | Promise<void>;
  products: StoreProduct[];
  storeId: string;
  userId: string;
}) {
  // Arranca abierto cuando se llega desde el aviso de "tu tienda no tiene productos":
  // obligar a un toque mas en ese caso es justo donde la gente abandona.
  const [open, setOpen] = useState(initialOpen);
  // Editar en linea: el formulario reemplaza la fila, asi no hay que salir de la lista ni
  // perder de vista el resto de las publicaciones.
  const [editingId, setEditingId] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const [category, setCategory] = useState("guantes");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const draft = readStoreProductDraft(new FormData(form));
    setMessage("");
    if (!draft.title) {
      setMessage("Ponele un titulo al producto.");
      return;
    }
    // Foto y link son obligatorios tambien aca, no solo en el alta: si el segundo
    // producto pudiera publicarse sin foto o sin link, la regla duraria un producto.
    if (!draft.photo) {
      setMessage("La foto del producto es obligatoria: es lo unico que se ve en la vitrina.");
      return;
    }
    if (!draft.productUrl) {
      setMessage("Falta el link a tu tienda: sin link no hay a donde ir a comprar.");
      return;
    }
    setPending(true);
    try {
      const { photoError } = await insertStoreProduct({ draft, storeId, userId });
      form.reset();
      setOpen(false);
      // Se publico igual aunque la foto haya fallado: perder todo el trabajo por una
      // imagen que no se pudo procesar es el peor resultado posible.
      setMessage(photoError
        ? `El producto se publico sin foto: ${photoError}`
        : "Producto publicado.");
      await onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo publicar el producto.");
    } finally {
      setPending(false);
    }
  }

  async function toggleStatus(product: StoreProduct) {
    setBusyId(product.id);
    setMessage("");
    try {
      await setStoreProductStatus(product.id, product.status === "active" ? "paused" : "active");
      await onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo cambiar el estado.");
    } finally {
      setBusyId("");
    }
  }

  async function remove(product: StoreProduct) {
    setBusyId(product.id);
    setMessage("");
    try {
      await deleteStoreProduct(product);
      await onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo borrar el producto.");
    } finally {
      setBusyId("");
    }
  }

  async function changePhoto(product: StoreProduct, photo: File) {
    setBusyId(product.id);
    setMessage("");
    try {
      await replaceStoreProductPhoto({ photo, productId: product.id, userId });
      setMessage("Foto actualizada. Ya se ve en la vitrina.");
      await onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo cambiar la foto.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="store-products" aria-label="Tus productos">
      <header>
        <strong><Package size={16} />Tus productos</strong>
        <button onClick={() => setOpen((current) => !current)} type="button">
          <Plus size={14} />{open ? "Cerrar" : "Sumar producto"}
        </button>
      </header>

      {open ? (
        <form className="store-products__form" onSubmit={submit}>
          <label className="store-field">
            <span>Foto del producto</span>
            <input accept="image/*" name="photo" type="file" />
          </label>
          <input name="title" placeholder="Que vendes, por ejemplo Guantes de arquero" required />
          <input name="category" readOnly type="hidden" value={category} />
          <section className="venue-surface-panel venue-surface-panel--compact" aria-label="Categoria del producto">
            <span>Categoria</span>
            <div className="venue-surface-options">
              {storeProductCategoryOptions.map((option) => (
                <button
                  aria-pressed={category === option.value}
                  className={category === option.value ? "is-active" : ""}
                  key={option.value}
                  onClick={() => setCategory(option.value)}
                  type="button"
                >
                  <strong>{option.label}</strong>
                  <small>{option.detail}</small>
                </button>
              ))}
            </div>
          </section>
          <textarea name="description" placeholder="Detalle: talle, estado, si es nuevo o usado" rows={3} />
          <input name="productUrl" placeholder="Link a este producto en tu tienda (MercadoLibre, Tienda Nube, la tuya)" />
          <small className="professor-flow__hint">
            El link es lo que lleva al comprador a tu tienda. La venta se cierra ahi, no en Fulbito.
          </small>
          <small className="professor-flow__hint">
            Una foto por producto. No se publican falsificados, copias ni productos prohibidos por la ley.
          </small>
          <button className="store-products__submit" disabled={pending} type="submit">
            <ImagePlus size={15} />{pending ? "Subiendo..." : "Publicar producto"}
          </button>
        </form>
      ) : null}

      {products.length ? (
        <ul className="store-products__list">
          {products.map((product) => (
            <li key={product.id}>
              {editingId === product.id ? (
                <ProductEditForm
                  onCancel={() => setEditingId("")}
                  onSaved={async (text) => { setEditingId(""); setMessage(text); await onChanged(); }}
                  product={product}
                  userId={userId}
                />
              ) : deletingId === product.id ? (
                <DeleteConfirm
                  detail="Se borra la publicación y su foto. No se puede deshacer."
                  label={`¿Borrar "${product.title}"?`}
                  onCancel={() => setDeletingId("")}
                  onConfirm={() => void remove(product)}
                  pending={busyId === product.id}
                />
              ) : (
              <>
              <span className="store-products__thumb">
                {product.photo_url
                  ? <img alt="" height={54} src={product.photo_url} width={54} />
                  : <Package size={20} />}
              </span>
              <div>
                <strong>{product.title}</strong>
                <small>
                  {storeProductCategoryLabel(product.category)} · {storeProductStatusLabels[product.status] ?? product.status}
                </small>
                <small className={product.product_url ? "is-ok" : ""}>
                  {product.product_url ? "Con link de compra" : "Sin link: nadie puede ir a comprar"}
                </small>
              </div>
              <div className="store-products__actions">
                <button disabled={busyId === product.id} onClick={() => setEditingId(product.id)} type="button">
                  <Pencil size={13} />Editar
                </button>
                {/* Cambiar la foto sin borrar la publicacion: hace falta para el
                    producto que quedo sin imagen porque la subida fallo. */}
                <label className={busyId === product.id ? "is-busy" : ""}>
                  <input
                    accept="image/*"
                    disabled={busyId === product.id}
                    onChange={(event) => {
                      const picked = event.target.files?.[0];
                      event.target.value = "";
                      if (picked) void changePhoto(product, picked);
                    }}
                    type="file"
                  />
                  <ImagePlus size={13} />
                  {product.photo_url ? "Cambiar foto" : "Agregar foto"}
                </label>
                <button disabled={busyId === product.id} onClick={() => toggleStatus(product)} type="button">
                  {product.status === "active" ? <><Pause size={13} />Pausar</> : <><Play size={13} />Publicar</>}
                </button>
                <button className="is-danger" disabled={busyId === product.id} onClick={() => setDeletingId(product.id)} type="button">
                  <Trash2 size={13} />Borrar
                </button>
              </div>
              </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="store-products__empty">Todavia no publicaste productos. Sin producto no hay nada que mostrar.</p>
      )}

      {message ? <p className="professor-register-message">{message}</p> : null}
    </section>
  );
}
