"use client";

import { useMemo, useState } from "react";
import { BadgeCheck, Ban, CheckCircle2, Clock3, Flag, MapPin, MessageCircle, Pencil, RotateCcw, Store, Trash2 } from "lucide-react";
import { deleteStoreProduct } from "@/components/store-product-actions";
import { deleteStore } from "@/components/store-actions";
import { DeleteConfirm, ProductEditForm, StoreEditForm } from "@/components/store-edit-forms";
import { AdminListControls, matchesAdminQuery, useAdminPager } from "@/components/admin-list-controls";
import { formatAdminDate } from "@/lib/admin-venues";
import type { AdminProfile } from "@/lib/admin-venues";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  safeExternalUrl,
  storeIdentityLabel,
  storeProductCategoryLabel,
  storeProductStatusLabels,
  storeReportReasons,
  storeWhatsAppLink
} from "@/lib/stores";

/**
 * Alta y verificacion de comercios, con el molde del panel de profesores.
 *
 * Lo que el admin revisa cambio con el modelo: ya no hay promociones que auditar,
 * hay DATOS que confirmar. Y el dato que mas importa es la identidad legal (razon
 * social y CUIT), porque es lo que hace que un reclamo del consumidor tenga a quien
 * ir a buscar en vez de terminar en Fulbito. Una ficha sin identidad verificada no
 * se publica.
 *
 * Los reportes tambien son parte de la defensa: la responsabilidad de un
 * intermediario deja de ser subjetiva cuando supo de un dato falso y no lo corrigio.
 */

export type AdminStore = {
  id: string;
  owner_id: string | null;
  name: string;
  slug: string;
  category: string;
  description: string | null;
  legal_name: string;
  tax_id: string;
  neighborhood: string;
  address: string | null;
  hours: string | null;
  phone: string | null;
  instagram_url: string | null;
  mercadolibre_url: string | null;
  latitude: number | null;
  longitude: number | null;
  status: string;
  verification_note: string | null;
  terms_accepted_at: string | null;
  created_at?: string;
};

export type AdminStoreProduct = {
  id: string;
  store_id: string;
  title: string;
  description: string | null;
  category: string;
  photo_url: string | null;
  product_url: string | null;
  status: string;
  created_at?: string;
};

export type AdminStoreReport = {
  id: string;
  store_id: string;
  reporter_id: string | null;
  reason: string;
  note: string | null;
  status: string;
  created_at: string;
};

type StoreFilter = "all" | "pending" | "active" | "suspended" | "reported";

function statusLabel(status: string) {
  if (status === "active") return "Publicada";
  if (status === "suspended") return "Suspendida";
  return "En revision";
}

function reasonLabel(value: string) {
  return storeReportReasons.find((reason) => reason.value === value)?.label ?? value;
}

export function AdminStoresPanel({
  products,
  profiles,
  reports: initialReports,
  stores: initialStores,
  userId
}: {
  products: AdminStoreProduct[];
  profiles: AdminProfile[];
  reports: AdminStoreReport[];
  stores: AdminStore[];
  // El id del admin que opera: la subida de fotos guarda cada archivo en la carpeta del
  // usuario que sube (es la condicion de las politicas de Storage), asi que hace falta
  // para poder reemplazar la foto de un producto ajeno.
  userId: string;
}) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [stores, setStores] = useState(initialStores);
  // Fulbito corrige y borra sin depender del vendedor: si alguien publica una foto
  // cortada, un titulo confuso o una publicacion que no corresponde, se arregla desde
  // aca. El vendedor no tiene que entrar a hacerlo.
  const [editingStoreId, setEditingStoreId] = useState("");
  const [deletingStoreId, setDeletingStoreId] = useState("");
  const [editingProductId, setEditingProductId] = useState("");
  const [deletingProductId, setDeletingProductId] = useState("");
  // Los productos borrados se recuerdan en esta sesion: la lista llega por props, asi que
  // el filtro se aplica al dibujar y no hace falta recargar la pagina.
  const [removedProductIds, setRemovedProductIds] = useState<string[]>([]);
  const [reports, setReports] = useState(initialReports);
  const [filter, setFilter] = useState<StoreFilter>("pending");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");

  const profileById = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles]);
  const productsByStore = useMemo(() => {
    const map = new Map<string, AdminStoreProduct[]>();
    products
      .filter((product) => !removedProductIds.includes(product.id))
      .forEach((product) => {
        map.set(product.store_id, [...(map.get(product.store_id) ?? []), product]);
      });
    return map;
  }, [products, removedProductIds]);
  const openReportsByStore = useMemo(() => {
    const map = new Map<string, AdminStoreReport[]>();
    reports.filter((report) => report.status === "open").forEach((report) => {
      map.set(report.store_id, [...(map.get(report.store_id) ?? []), report]);
    });
    return map;
  }, [reports]);

  const counts = useMemo(() => ({
    all: stores.length,
    pending: stores.filter((store) => store.status === "pending").length,
    active: stores.filter((store) => store.status === "active").length,
    suspended: stores.filter((store) => store.status === "suspended").length,
    reported: openReportsByStore.size
  }), [stores, openReportsByStore]);

  const filtered = useMemo(() => stores.filter((store) => {
    const matchesFilter = filter === "all"
      || (filter === "pending" && store.status === "pending")
      || (filter === "active" && store.status === "active")
      || (filter === "suspended" && store.status === "suspended")
      || (filter === "reported" && openReportsByStore.has(store.id));
    if (!matchesFilter) return false;
    return matchesAdminQuery(query, [
      store.name,
      store.neighborhood,
      store.address,
      store.legal_name ?? "",
      store.tax_id ?? "",
      profileById.get(store.owner_id ?? "")?.display_name,
      // Buscar por titulo de producto es lo que el admin realmente necesita cuando
      // alguien reporta una publicacion concreta.
      ...(productsByStore.get(store.id) ?? []).map((product) => product.title)
    ]);
  }), [stores, filter, query, profileById, openReportsByStore]);

  const { page, pageItems, setPage, totalPages } = useAdminPager(filtered, 10);

  async function setStatus(store: AdminStore, nextStatus: "active" | "suspended" | "pending") {
    setBusyId(store.id);
    setNotice("");
    try {
      const note = nextStatus === "active"
        ? "Datos verificados por Fulbito."
        : nextStatus === "suspended"
          ? "Comercio suspendido por Fulbito."
          : "Devuelto a revision.";
      const { error } = await supabase
        .from("stores")
        .update({ status: nextStatus, verification_note: note })
        .eq("id", store.id);
      if (error) throw error;
      setStores((current) => current.map((item) => item.id === store.id
        ? { ...item, status: nextStatus, verification_note: note }
        : item));
      setNotice(`Comercio ${nextStatus === "active" ? "publicado" : nextStatus === "suspended" ? "suspendido" : "devuelto a revision"}: ${store.name}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo actualizar el comercio.");
    } finally {
      setBusyId("");
    }
  }

  /**
   * Borra un comercio desde el panel. Se lleva sus publicaciones y sus fotos, y por eso
   * pide confirmacion en dos pasos: es la unica accion del panel que no se puede
   * deshacer.
   */
  async function removeStore(store: AdminStore) {
    setBusyId(store.id);
    setNotice("");
    try {
      await deleteStore({ store });
      setStores((current) => current.filter((item) => item.id !== store.id));
      setNotice(`Comercio borrado: ${store.name}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo borrar el comercio.");
    } finally {
      setBusyId("");
      setDeletingStoreId("");
    }
  }

  async function removeProduct(product: AdminStoreProduct) {
    setBusyId(product.id);
    setNotice("");
    try {
      await deleteStoreProduct({ id: product.id, photo_url: product.photo_url });
      setRemovedProductIds((current) => [...current, product.id]);
      setNotice(`Publicación borrada: ${product.title}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo borrar la publicación.");
    } finally {
      setBusyId("");
      setDeletingProductId("");
    }
  }

  async function resolveReport(report: AdminStoreReport, nextStatus: "resolved" | "dismissed") {
    setBusyId(report.id);
    try {
      const { error } = await supabase
        .from("store_reports")
        .update({ status: nextStatus, resolved_at: new Date().toISOString() })
        .eq("id", report.id);
      if (error) throw error;
      setReports((current) => current.map((item) => item.id === report.id ? { ...item, status: nextStatus } : item));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo cerrar el reporte.");
    } finally {
      setBusyId("");
    }
  }

  const filters: Array<{ id: StoreFilter; label: string; count: number }> = [
    { id: "pending", label: "En revision", count: counts.pending },
    { id: "active", label: "Publicadas", count: counts.active },
    { id: "suspended", label: "Suspendidas", count: counts.suspended },
    { id: "reported", label: "Reportadas", count: counts.reported },
    { id: "all", label: "Todas", count: counts.all }
  ];

  return (
    <main className="admin-shell">
      <header className="admin-topbar">
        <a href="/admin">Fulbito Arena</a>
        <span>Comercios</span>
      </header>

      <section className="admin-hero">
        <span>Comercios del barrio</span>
        <h1>Alta y verificacion de datos</h1>
        <p>
          El directorio es gratis y publica datos, no promociones. Lo que se verifica es que el comercio exista y que
          la razon social y el CUIT coincidan: es el dato que le da destino a un reclamo.
        </p>
      </section>

      <section className="admin-professor-metrics" aria-label="Resumen de comercios">
        <article><strong>{counts.pending}</strong><small>Por revisar</small></article>
        <article><strong>{counts.active}</strong><small>Publicados</small></article>
        <article><strong>{counts.suspended}</strong><small>Suspendidos</small></article>
        <article><strong>{counts.reported}</strong><small>Con reportes</small></article>
      </section>

      <nav className="admin-professor-filters" aria-label="Filtrar comercios">
        {filters.map((item) => (
          <button
            aria-pressed={filter === item.id}
            className={filter === item.id ? "is-active" : ""}
            key={item.id}
            onClick={() => setFilter(item.id)}
            type="button"
          >
            <span>{item.label}</span>
            <strong>{item.count}</strong>
          </button>
        ))}
      </nav>

      {notice ? <p className="admin-notice">{notice}</p> : null}

      <AdminListControls
        count={filtered.length}
        label="comercios"
        onQueryChange={setQuery}
        page={page}
        placeholder="Buscar por comercio, barrio, razon social o CUIT"
        query={query}
        setPage={setPage}
        totalPages={totalPages}
      />

      {pageItems.length ? (
        <section className="admin-professor-list" aria-label="Comercios">
          {pageItems.map((store) => {
            const owner = profileById.get(store.owner_id ?? "");
            const storeReports = openReportsByStore.get(store.id) ?? [];
            const storeProducts = productsByStore.get(store.id) ?? [];
            const waLink = storeWhatsAppLink(store.phone, store.name);
            const shopLink = safeExternalUrl(store.mercadolibre_url);
            const busy = busyId === store.id;
            return (
              <article className="admin-professor-card" key={store.id}>
                <header>
                  <span className="admin-professor-card__avatar"><Store size={18} /></span>
                  <div className="admin-professor-card__title">
                    <strong>{store.name}</strong>
                    <small><MapPin size={12} />{store.neighborhood}{store.address ? ` · ${store.address}` : ""}</small>
                  </div>
                  <span className={`admin-professor-status is-${store.status === "active" ? "verified" : store.status === "suspended" ? "suspended" : "pending_pro"}`}>
                    {store.status === "active" ? <BadgeCheck size={12} /> : store.status === "suspended" ? <Ban size={12} /> : <Clock3 size={12} />}
                    {statusLabel(store.status)}
                  </span>
                </header>

                {/* Identidad legal primero: es lo que se esta verificando. */}
                <p className="admin-store-identity"><BadgeCheck size={13} />{storeIdentityLabel(store)}</p>

                <div className="admin-professor-card__disciplines">
                  <span>{storeProducts.length} publicacion{storeProducts.length === 1 ? "" : "es"}</span>
                  {shopLink ? <span>Con tienda online</span> : <span>Sin tienda online</span>}
                </div>

                {/* Lo que se revisa no es solo el vendedor: es lo que publica. La foto y el
                    texto salen a la vista del comprador, asi que el admin los ve antes de
                    habilitar al vendedor. */}
                {storeProducts.length ? (
                  <ul className="admin-store-products">
                    {storeProducts.map((product) => (
                      <li key={product.id}>
                        {editingProductId === product.id ? (
                          <ProductEditForm
                            onCancel={() => setEditingProductId("")}
                            onSaved={async (text) => { setEditingProductId(""); setNotice(text); }}
                            product={product}
                            userId={userId}
                          />
                        ) : deletingProductId === product.id ? (
                          <DeleteConfirm
                            detail="Se borra la publicación y su foto. No se puede deshacer."
                            label={`¿Borrar "${product.title}"?`}
                            onCancel={() => setDeletingProductId("")}
                            onConfirm={() => void removeProduct(product)}
                            pending={busyId === product.id}
                          />
                        ) : (
                          <>
                            <span className="admin-store-products__thumb">
                              {product.photo_url
                                ? <img alt="" height={46} src={product.photo_url} width={46} />
                                : <Store size={18} />}
                            </span>
                            <div>
                              <strong>{product.title}</strong>
                              <small>
                                {storeProductCategoryLabel(product.category)} · {storeProductStatusLabels[product.status] ?? product.status}
                              </small>
                              {product.description ? <em>{product.description}</em> : null}
                              <small>{product.product_url ? "Con link de compra" : "SIN LINK: no se puede comprar"}</small>
                            </div>
                            <div className="admin-store-products__actions">
                              <button onClick={() => setEditingProductId(product.id)} type="button"><Pencil size={12} />Editar</button>
                              <button className="is-danger" onClick={() => setDeletingProductId(product.id)} type="button"><Trash2 size={12} />Borrar</button>
                            </div>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : <p className="admin-professor-card__note">Todavia no publico ningun producto.</p>}

                {storeReports.length ? (
                  <ul className="admin-store-reports">
                    {storeReports.map((report) => (
                      <li key={report.id}>
                        <strong><Flag size={12} />{reasonLabel(report.reason)}</strong>
                        <small>Reportado el {formatAdminDate(report.created_at)}</small>
                        {report.note ? <em>{report.note}</em> : null}
                        <div>
                          <button disabled={busyId === report.id} onClick={() => resolveReport(report, "resolved")} type="button">
                            Marcar resuelto
                          </button>
                          <button disabled={busyId === report.id} onClick={() => resolveReport(report, "dismissed")} type="button">
                            Descartar
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : null}

                <dl className="admin-professor-card__meta">
                  <div><dt>WhatsApp</dt><dd>{store.phone || "Sin telefono"}</dd></div>
                  <div><dt>Tienda online</dt><dd>{shopLink || "Sin link"}</dd></div>
                  <div><dt>Titular de la cuenta</dt><dd>{owner?.display_name || "Usuario Fulbito"}</dd></div>
                  <div><dt>Alta</dt><dd>{formatAdminDate(store.created_at)}</dd></div>
                  <div><dt>Declaracion aceptada</dt><dd>{store.terms_accepted_at ? formatAdminDate(store.terms_accepted_at) : "Sin registrar"}</dd></div>
                </dl>

                {store.verification_note ? <p className="admin-professor-card__note">{store.verification_note}</p> : null}

                {/* Fulbito arregla sin depender del vendedor: si alguien publica una foto
                    cortada, un titulo confuso o algo que no corresponde, se corrige aca.
                    El borrado va en dos pasos porque se lleva las publicaciones y las
                    fotos, y es lo unico del panel que no se puede deshacer. */}
                {deletingStoreId === store.id ? (
                  <DeleteConfirm
                    detail={`Se borra el comercio y sus ${storeProducts.length} publicación${storeProducts.length === 1 ? "" : "es"}, con sus fotos. No se puede deshacer.`}
                    label={`¿Borrar "${store.name}"?`}
                    onCancel={() => setDeletingStoreId("")}
                    onConfirm={() => void removeStore(store)}
                    pending={busyId === store.id}
                  />
                ) : editingStoreId === store.id ? (
                  <StoreEditForm
                    onCancel={() => setEditingStoreId("")}
                    onSaved={async (text, fields) => {
                      setEditingStoreId("");
                      setNotice(text);
                      setStores((current) => current.map((item) => (item.id === store.id
                        ? { ...item, ...fields }
                        : item)));
                    }}
                    scope="admin"
                    store={store}
                    userId={userId}
                  />
                ) : (
                  <footer>
                  <button onClick={() => setEditingStoreId(store.id)} type="button"><Pencil size={14} />Editar</button>
                  <button className="is-danger" onClick={() => setDeletingStoreId(store.id)} type="button"><Trash2 size={14} />Borrar</button>
                  {waLink ? <a href={waLink} rel="noopener noreferrer" target="_blank"><MessageCircle size={14} />WhatsApp</a> : null}
                  {shopLink ? <a href={shopLink} rel="noopener noreferrer" target="_blank">Tienda online</a> : null}
                  {store.status !== "active" ? (
                    <button disabled={busy} onClick={() => setStatus(store, "active")} type="button">
                      <CheckCircle2 size={14} />{busy ? "Guardando..." : "Publicar"}
                    </button>
                  ) : null}
                  {store.status === "active" ? (
                    <button className="is-danger" disabled={busy} onClick={() => setStatus(store, "suspended")} type="button">
                      <Ban size={14} />{busy ? "Guardando..." : "Suspender"}
                    </button>
                  ) : null}
                  {store.status === "suspended" ? (
                    <button disabled={busy} onClick={() => setStatus(store, "pending")} type="button">
                      <RotateCcw size={14} />{busy ? "Guardando..." : "Volver a revision"}
                    </button>
                  ) : null}
                  </footer>
                )}
              </article>
            );
          })}
        </section>
      ) : (
        <section className="admin-empty">
          <Store size={22} />
          <strong>{filter === "pending" ? "No hay comercios por revisar" : "Sin comercios en este filtro"}</strong>
          <span>{filter === "pending"
            ? "Cuando alguien sume su comercio desde la app, aparece aca para verificar."
            : "Proba con otro filtro o limpia la busqueda."}</span>
        </section>
      )}

      <p className="admin-professor-footnote">
        El estado solo se cambia desde aca: el comerciante no puede autopublicarse, y la razon social y el CUIT son
        obligatorios porque son el dato que le da destino a un reclamo. Un reporte se cierra resolviendo o descartando:
        la respuesta rapida ante un aviso es lo que sostiene la posicion de intermediario neutral. Este directorio no
        publica promociones y no cobra, a proposito.
      </p>
    </main>
  );
}
