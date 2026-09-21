"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { BadgeCheck, ChevronLeft, ChevronRight, Clock3, Flag, LockKeyhole, Package, Pencil, Search, ShieldCheck, Store, Trash2, X } from "lucide-react";
import { googleEntryHref } from "@/lib/auth-entry";
import { deleteStore } from "@/components/store-actions";
import { DeleteConfirm, StoreEditForm } from "@/components/store-edit-forms";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { StoresRegisterPanel, StoreRegisterForm } from "@/components/store-register-form";
import { StoreProductsPanel } from "@/components/store-products-panel";
import type { ArenaData } from "@/lib/types";
import {
  myStoreChangedEvent,
  safeExternalUrl,
  storeCardDisclaimer,
  storeDirectoryDisclaimer,
  storeIdentityLabel,
  storeInitials,
  storeLogoUrl,
  storeProductCategoryLabel,
  storeProductCategoryOptions,
  storeProductLink,
  storePurchaseLink,
  storeReportReasons,
  storeSellerName,
  storeStatusLabels,
  storeToneIndex
} from "@/lib/stores";
import type { OwnStore, StoreProduct, StoreProductWithSeller } from "@/lib/stores";

/**
 * Tiendas.
 *
 * El modelo de navegacion es TIENDAS, no productos: el usuario entra, ve las tiendas con
 * su logo y su nombre (las que pagan, primero y rotuladas), y entra a una tienda para ver
 * lo que vende. Antes esta pantalla mostraba solo productos sueltos: la grilla no tenia
 * con que identificarse y una publicacion ocupaba mas de media pantalla.
 *
 * Las tres reglas que se respetan:
 * 1. Lo que se cobra es la UBICACION, y va ROTULADA como publicidad. El orden natural de
 *    las tiendas (por nombre) no se vende ni se altera.
 * 2. La venta pasa afuera: cada tienda lleva a su tienda oficial. Sin precios, sin
 *    carrito, sin cobro y sin WhatsApp ni Instagram (chat directo = comprador sin
 *    respaldo).
 * 3. La identidad legal del vendedor esta a la vista en su ficha.
 */

/** Un aviso pagado. Lo escribe el anunciante, no Fulbito. */
type AdSpotlight = {
  id: string;
  advertiser_name: string;
  headline: string;
  body: string | null;
  logo_url: string | null;
  target_url: string | null;
};

/**
 * Se leen TODAS las columnas a proposito, en vez de una lista.
 *
 * Con una lista explicita, pedir una columna que todavia no existe (por ejemplo
 * `logo_url` antes de correr su migracion) hace fallar la consulta ENTERA y la pantalla
 * queda vacia sin decir por que. Es un error que ya cometimos una vez. Con `*` la ficha
 * se dibuja con lo que haya: si falta el logo, se usan las iniciales.
 */
const selectAll = "*";

/**
 * Cuantos elementos por pagina.
 *
 * Seis: en la grilla de dos columnas son tres filas, que es lo que entra comodo en un
 * telefono sin tener que scrollear media pantalla para saber si hay mas. Es el numero
 * que pidio Fulbito; cambiarlo es cambiar este valor y nada mas.
 */
const pageSize = 6;

/** Tono del recuadro de iniciales: estable por nombre, sin guardar nada. */
const tileTones = ["is-teal", "is-gold", "is-green", "is-purple", "is-magenta"];

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * Pasa la foto como variable CSS para que el recuadro la use de fondo difuminado.
 *
 * Es la pieza que hace que la imagen completa se vea BIEN: el producto entra entero
 * (sin recortar) y el espacio que sobra lo llena una copia agrandada y difuminada de la
 * misma foto, asi el recuadro no queda con franjas vacias. Sin esto, mostrar el producto
 * entero dejaba dos barras negras al costado y parecia un error.
 */
function photoLayer(src: string) {
  return { "--photo": `url("${src}")` } as CSSProperties;
}

/**
 * Imagen de la tienda: su logo y, si no tiene, la primera foto de sus productos.
 *
 * El respaldo importa: los primeros vendedores no van a tener logo el primer dia, y una
 * grilla de rectangulos vacios no se lee como tiendas. Con la foto del primer producto,
 * la vidriera ya se ve viva sin pedirle nada mas a nadie.
 */
function storeImage(store: Pick<OwnStore, "logo_url">, products: StoreProductWithSeller[]) {
  const logo = storeLogoUrl(store);
  if (logo) return { src: logo, kind: "logo" as const };
  const photo = products.find((product) => product.photo_url)?.photo_url ?? null;
  return photo ? { src: photo, kind: "product" as const } : null;
}

function StoreTile({
  category,
  count,
  onOpen,
  products,
  store
}: {
  category: string;
  count: number;
  onOpen: () => void;
  products: StoreProductWithSeller[];
  store: OwnStore;
}) {
  const image = storeImage(store, products);
  const tone = tileTones[storeToneIndex(store.name, tileTones.length)];
  return (
    <button className="store-tile" onClick={onOpen} type="button">
      <span className={`store-tile__image ${tone}`} style={image ? photoLayer(image.src) : undefined}>
        {image
          ? <img alt="" loading="lazy" src={image.src} />
          : <b>{storeInitials(store.name)}</b>}
      </span>
      <strong className="store-tile__name">{store.name}</strong>
      <small className="store-tile__category">{category}</small>
      <small className="store-tile__meta">{plural(count, "publicación", "publicaciones")}</small>
    </button>
  );
}

/**
 * Paginacion: flechas y numero de pagina.
 *
 * Antes habia un "Ver mas" que iba acumulando, asi que la lista crecia sin control y no
 * habia forma de saber cuantas tiendas hay ni de volver atras. Con paginas, la vidriera
 * se recorre igual que un catalogo y el largo de la pantalla no depende de cuantas
 * tiendas existan.
 */
function Pager({
  label,
  onNext,
  onPrev,
  page,
  totalPages
}: {
  label: string;
  onNext: () => void;
  onPrev: () => void;
  page: number;
  totalPages: number;
}) {
  if (totalPages <= 1) return null;
  return (
    <nav className="stores-pager" aria-label={label}>
      <button disabled={page <= 1} onClick={onPrev} type="button">
        <ChevronLeft size={14} />Anterior
      </button>
      <span>Página {page} de {totalPages}</span>
      <button disabled={page >= totalPages} onClick={onNext} type="button">
        Siguiente<ChevronRight size={14} />
      </button>
    </nav>
  );
}

function AdBlock({ ads }: { ads: AdSpotlight[] }) {
  if (!ads.length) return null;
  return (
    <section className="store-ads" aria-label="Publicidad">
      <header>
        <span className="store-ads__label">Publicidad</span>
        <small>Espacios pagados. El aviso lo escribe el anunciante.</small>
      </header>
      <div className="store-ads__grid">
        {ads.map((ad) => (
          <a
            className="store-ad"
            href={safeExternalUrl(ad.target_url) ?? "#"}
            key={ad.id}
            rel="noopener noreferrer"
            target="_blank"
          >
            {ad.logo_url ? <img alt="" height={48} src={ad.logo_url} width={48} /> : null}
            <div>
              <strong>{ad.headline}</strong>
              {ad.body ? <p>{ad.body}</p> : null}
              <small>{ad.advertiser_name}</small>
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}

function ProductCard({
  onReport,
  product,
  seller
}: {
  onReport: () => void;
  product: StoreProductWithSeller;
  seller?: string;
}) {
  const link = storeProductLink(product) ?? storePurchaseLink(product.stores ?? { mercadolibre_url: null });
  return (
    <article className="store-card product-card">
      {/* Sin foto la tarjeta se achica: reservar un cuadrado entero para un icono deja
          un hueco enorme que se lee como imagen rota. */}
      <div
        className={`product-card__media${product.photo_url ? "" : " is-empty"}`}
        style={product.photo_url ? photoLayer(product.photo_url) : undefined}
      >
        {product.photo_url
          ? <img alt="" loading="lazy" src={product.photo_url} />
          : <Package size={22} />}
        <span className="store-card__category">{storeProductCategoryLabel(product.category)}</span>
      </div>
      <strong className="product-card__title">{product.title}</strong>
      {seller ? <small className="product-card__seller">{seller}</small> : null}
      <footer>
        {link ? (
          <a className="is-primary" href={link.href} rel="noopener noreferrer" target="_blank">
            <Store size={15} />{link.label}
          </a>
        ) : <span className="store-card__no-contact">El vendedor todavía no cargó su tienda.</span>}
        <button className="store-card__report" onClick={onReport} type="button">
          <Flag size={13} />Reportar
        </button>
      </footer>
    </article>
  );
}

/**
 * Ficha de una tienda: su identidad, su link oficial y lo que vende.
 *
 * Aca vive la identidad legal (razon social y CUIT) porque es el dato que le da destino
 * a un reclamo, y el aviso de que Fulbito no participa de la operacion: pegados a la
 * tienda, no escondidos en los terminos.
 */
function StoreProfile({
  onBack,
  onReport,
  onReportProduct,
  products,
  store
}: {
  onBack: () => void;
  onReport: () => void;
  onReportProduct: (label: string, storeId: string) => void;
  products: StoreProductWithSeller[];
  store: OwnStore;
}) {
  const link = storePurchaseLink(store);
  const identity = storeIdentityLabel(store);
  const image = storeImage(store, products);
  const tone = tileTones[storeToneIndex(store.name, tileTones.length)];

  // Cada tienda pagina sus propias publicaciones. El componente se monta con `key` por
  // tienda, asi que al cambiar de tienda la pagina vuelve sola a la primera.
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(products.length / pageSize));
  const currentPage = Math.min(page, pages);
  const shown = products.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  return (
    <section className="store-profile" aria-label={`Tienda ${store.name}`}>
      <button className="store-profile__back" onClick={onBack} type="button">
        <ChevronLeft size={15} />Todas las tiendas
      </button>

      <header className="store-profile__head">
        <span className={`store-profile__logo ${tone}`} style={image ? photoLayer(image.src) : undefined}>
          {image
            ? <img alt="" loading="lazy" src={image.src} />
            : <b>{storeInitials(store.name)}</b>}
        </span>
        <div>
          <strong>{store.name}</strong>
          <small>{plural(products.length, "publicación", "publicaciones")}</small>
        </div>
      </header>

      {store.description ? <p className="store-profile__bio">{store.description}</p> : null}
      {identity ? <p className="store-profile__identity"><BadgeCheck size={12} />{identity}</p> : null}

      {link ? (
        <a className="store-profile__cta" href={link.href} rel="noopener noreferrer" target="_blank">
          <Store size={15} />{link.label}
        </a>
      ) : null}

      <p className="store-profile__disclaimer">{storeCardDisclaimer}</p>

      <div className="store-profile__products">
        {products.length ? (
          <>
            <div className="store-grid">
              {shown.map((product) => (
                <ProductCard key={product.id} onReport={() => onReportProduct(product.title, product.store_id)} product={product} />
              ))}
            </div>
            <Pager
              label="Paginas de esta tienda"
              onNext={() => setPage(currentPage + 1)}
              onPrev={() => setPage(currentPage - 1)}
              page={currentPage}
              totalPages={pages}
            />
          </>
        ) : (
          <p className="store-profile__empty">Esta tienda todavía no publicó nada.</p>
        )}
      </div>

      <button className="store-card__report" onClick={onReport} type="button">
        <Flag size={13} />Reportar esta tienda
      </button>
    </section>
  );
}

function ReportDialog({
  label,
  onClose,
  onSent,
  pending
}: {
  label: string;
  onClose: () => void;
  onSent: (event: FormEvent<HTMLFormElement>) => void;
  pending: boolean;
}) {
  return (
    <div className="store-modal-backdrop" role="dialog" aria-label="Reportar">
      <form className="store-modal" onSubmit={onSent}>
        <button aria-label="Cerrar" className="store-modal__close" onClick={onClose} type="button"><X size={16} /></button>
        <span className="store-modal__kicker">Reportar</span>
        <strong className="store-modal__title">{label}</strong>
        <p className="store-modal__text">
          Contanos qué pasa. Si la publicación no existe, tiene datos falsos o no se puede
          comprar ahí, la revisamos y la damos de baja.
        </p>
        <div className="store-field">
          <span>Motivo</span>
          <select defaultValue="no_existe" name="reason">
            {storeReportReasons.map((reason) => (
              <option key={reason.value} value={reason.value}>{reason.label}</option>
            ))}
          </select>
        </div>
        <div className="store-field">
          <span>Detalle (opcional)</span>
          <textarea name="note" placeholder="Contanos un poco más" rows={3} />
        </div>
        <button className="store-report__submit" disabled={pending} type="submit">
          {pending ? "Enviando..." : "Enviar reporte"}
        </button>
      </form>
    </div>
  );
}

/**
 * @param mineRequest Cuantas veces se pidio "Mi tienda" desde la barra superior. Es un
 * contador y no un booleano porque el pedido tiene que volver a funcionar cuando el vendedor
 * ya esta en Tiendas: con un booleano, el segundo clic no cambiaria nada.
 */
export function StoresScreen({ data, mineRequest = 0 }: { data: ArenaData; mineRequest?: number }) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const userId = data.user?.id ?? null;
  const [stores, setStores] = useState<OwnStore[]>([]);
  const [products, setProducts] = useState<StoreProductWithSeller[]>([]);
  const [ownStores, setOwnStores] = useState<OwnStore[]>([]);
  const [ownProducts, setOwnProducts] = useState<StoreProduct[]>([]);
  const [adSpotlights, setAdSpotlights] = useState<AdSpotlight[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [selectedStoreId, setSelectedStoreId] = useState("");
  const [storesPage, setStoresPage] = useState(1);
  const [resultsPage, setResultsPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [forceProductForm, setForceProductForm] = useState(false);
  const [mine, setMine] = useState(false);
  const [editingStore, setEditingStore] = useState(false);
  const [deletingStore, setDeletingStore] = useState(false);
  const [storePending, setStorePending] = useState(false);
  const [report, setReport] = useState<{ label: string; storeId: string } | null>(null);
  const [reportPending, setReportPending] = useState(false);

  const registerRef = useRef<HTMLDivElement>(null);

  const loadPublic = useCallback(async () => {
    setLoading(true);
    // `select *` y no una lista de columnas: si una migracion nueva todavia no se corrio,
    // pedir una columna que no existe hace fallar TODA la lectura y la pantalla queda
    // vacia. Con `*` la ficha se dibuja igual con lo que haya.
    const [storesResult, productsResult] = await Promise.all([
      supabase.from("stores").select(selectAll).eq("status", "active").order("name", { ascending: true }).limit(200),
      supabase.from("store_products").select(selectAll).eq("status", "active").order("created_at", { ascending: false }).limit(400)
    ]);
    const error = storesResult.error ?? productsResult.error;
    if (error) {
      // Distinguir "no se pudo leer" de "no hay nada" no es un detalle: mostrar una
      // pantalla vacia cuando en realidad fallo la lectura es imposible de diagnosticar.
      console.error("No se pudo leer la tienda:", error.message);
      setLoadError(true);
    } else {
      setLoadError(false);
      setStores((storesResult.data ?? []) as unknown as OwnStore[]);
      setProducts((productsResult.data ?? []) as unknown as StoreProductWithSeller[]);
    }
    setLoading(false);

    // Los avisos se piden SOLO con sesion iniciada: al rol publico le falta el permiso de
    // tabla en `ad_campaigns` y la lectura contesta 401 (medido con la clave publica).
    // Con sesion funciona, que es como el resto de la app lee los anuncios.
    if (!userId) {
      setAdSpotlights([]);
      return;
    }
    const { data: ads } = await supabase
      .from("ad_campaigns")
      .select("id,advertiser_name,headline,body,logo_url,target_url,placement,sort_order")
      .eq("placement", "store_spotlight")
      .order("sort_order", { ascending: true })
      .limit(3);
    setAdSpotlights(((ads ?? []) as AdSpotlight[]).filter((ad) => Boolean(safeExternalUrl(ad.target_url))));
  }, [supabase, userId]);

  const loadOwn = useCallback(async () => {
    if (!userId) return;
    const [storesResult, productsResult] = await Promise.all([
      supabase.from("stores").select(selectAll).eq("owner_id", userId).order("created_at", { ascending: false }),
      supabase.from("store_products").select(selectAll).eq("owner_id", userId).order("created_at", { ascending: false })
    ]);
    setOwnStores((storesResult.data ?? []) as unknown as OwnStore[]);
    setOwnProducts((productsResult.data ?? []) as unknown as StoreProduct[]);
  }, [supabase, userId]);

  useEffect(() => {
    void loadPublic();
    void loadOwn();
  }, [loadPublic, loadOwn]);

  /**
   * El pedido de "Mi tienda" que llega desde la barra superior.
   *
   * Se atiende cuando cambia el contador y no en el primer render: al entrar por la barra de
   * abajo el contador vale 0 y la pantalla tiene que abrir en la vitrina. `openMine` limpia la
   * tienda abierta y vuelve arriba, asi el vendedor cae en su panel y no en la ficha de otro.
   */
  useEffect(() => {
    if (!mineRequest) return;
    openMine();
  }, [mineRequest]);

  const productsByStore = useMemo(() => {
    const map = new Map<string, StoreProductWithSeller[]>();
    products.forEach((product) => {
      map.set(product.store_id, [...(map.get(product.store_id) ?? []), product]);
    });
    return map;
  }, [products]);

  /** Rubro de la tienda = el que mas repite entre sus publicaciones. */
  const categoryOfStore = useCallback((storeId: string) => {
    const list = productsByStore.get(storeId) ?? [];
    if (!list.length) return "Sin publicaciones";
    const counts = new Map<string, number>();
    list.forEach((product) => counts.set(product.category, (counts.get(product.category) ?? 0) + 1));
    const winner = [...counts.entries()].sort((left, right) => right[1] - left[1])[0][0];
    return storeProductCategoryLabel(winner);
  }, [productsByStore]);

  const usedCategories = useMemo(
    () => [...new Set(products.map((product) => product.category))],
    [products]
  );

  const matchesQuery = useCallback((...fields: Array<string | null | undefined>) => {
    if (!query.trim()) return true;
    const needle = query.trim().toLowerCase();
    return fields.some((field) => (field ?? "").toLowerCase().includes(needle));
  }, [query]);

  const matchingStores = useMemo(() => stores.filter((store) => {
    const list = productsByStore.get(store.id) ?? [];
    if (category && !list.some((product) => product.category === category)) return false;
    return matchesQuery(store.name, store.legal_name, store.description, store.neighborhood)
      || list.some((product) => matchesQuery(product.title));
  }), [stores, productsByStore, category, matchesQuery]);

  const matchingProducts = useMemo(() => products.filter((product) => {
    if (category && product.category !== category) return false;
    if (!query.trim()) return false;
    const store = stores.find((item) => item.id === product.store_id);
    return matchesQuery(product.title, product.description) || matchesQuery(store?.name);
  }), [products, stores, category, matchesQuery, query]);

  const selectedStore = selectedStoreId ? stores.find((store) => store.id === selectedStoreId) ?? null : null;
  const pendingOwn = ownStores.filter((store) => store.status !== "active");
  const activeWithoutProducts = ownStores.filter((store) => store.status === "active"
    && !ownProducts.some((product) => product.store_id === store.id));

  function openRegister() {
    setShowForm(true);
    window.requestAnimationFrame(() => registerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  /**
   * Alta de tienda terminada.
   *
   * Ademas de recargar los datos propios, avisa a la barra superior: recien ahi el vendedor
   * gana el boton "Mi tienda" y no tiene que recargar la app para encontrarlo.
   */
  function handleRegistered() {
    void loadOwn();
    window.dispatchEvent(new Event(myStoreChangedEvent));
  }

  /**
   * Abre "Mi tienda" con el formulario de producto ya desplegado.
   *
   * Se usa desde el cartel de "tu tienda no tiene productos": el camino mas corto entre
   * enterarse y arreglarlo.
   */
  function openProducts() {
    setForceProductForm(true);
    setSelectedStoreId("");
    setMine(true);
    window.scrollTo({ behavior: "smooth", top: 0 });
  }

  /**
   * Baja de la tienda por su propio dueno.
   *
   * Se lleva todas sus publicaciones (la relacion es `on delete cascade`) y las fotos del
   * bucket, por eso pide confirmacion aparte. Despues se recarga todo: si no, la tienda
   * seguiria en pantalla como si nada.
   */
  async function removeOwnStore() {
    const store = ownStores[0];
    if (!store) return;
    setStorePending(true);
    try {
      await deleteStore({ store });
      setDeletingStore(false);
      setSelectedStoreId("");
      setMessage("Tu tienda quedó dada de baja.");
      await loadOwn();
      await loadPublic();
      // Sin tienda ya no hay "Mi tienda" que abrir: se avisa para que el boton de la barra
      // superior se vaya solo en vez de quedar apuntando a una pantalla vacia.
      window.dispatchEvent(new Event(myStoreChangedEvent));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo dar de baja la tienda.");
    } finally {
      setStorePending(false);
    }
  }

  function openStore(storeId: string) {
    setMine(false);
    setSelectedStoreId(storeId);
    window.scrollTo({ behavior: "smooth", top: 0 });
  }

  /**
   * "Mi tienda": gestionar la propia.
   *
   * Antes el panel del vendedor estaba al final de la pantalla, despues de toda la
   * vidriera: para cambiar la foto de su tienda tenia que bajar hasta abajo y no habia
   * ninguna senal de que eso existiera. Ahora es una vista propia, con su boton arriba.
   */
  function openMine() {
    setSelectedStoreId("");
    setMine(true);
    window.scrollTo({ behavior: "smooth", top: 0 });
  }

  async function sendReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!report) return;
    if (!userId) {
      setMessage("Entrá con tu cuenta de Google para reportar una publicación.");
      return;
    }
    setReportPending(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    const { error } = await supabase.from("store_reports").insert({
      store_id: report.storeId,
      reporter_id: userId,
      reason: String(form.get("reason") ?? "otro"),
      note: String(form.get("note") ?? "").trim() || null,
      status: "open"
    });
    setReportPending(false);
    if (error) {
      setMessage(`No se pudo enviar el reporte: ${error.message}`);
      return;
    }
    setReport(null);
    setMessage("Gracias. Fulbito revisa el reporte y da de baja lo que no corresponda.");
  }

  /**
   * La pagina se acota en el render y no con un efecto: si una busqueda deja menos
   * resultados, la pagina vuelve sola al rango valido sin un render extra ni un estado
   * intermedio invalido.
   */
  const storePages = Math.max(1, Math.ceil(matchingStores.length / pageSize));
  const currentStoresPage = Math.min(storesPage, storePages);
  const shownStores = matchingStores.slice((currentStoresPage - 1) * pageSize, currentStoresPage * pageSize);

  const resultPages = Math.max(1, Math.ceil(matchingProducts.length / pageSize));
  const currentResultsPage = Math.min(resultsPage, resultPages);
  const shownProducts = matchingProducts.slice((currentResultsPage - 1) * pageSize, currentResultsPage * pageSize);

  /**
   * Sin sesion no hay vitrina.
   *
   * Regla de Fulbito: la tienda de un vendedor la ve la comunidad con cuenta, no cualquiera
   * que entre a mirar. El corte va aca Y en la base (la politica de lectura de `stores` pide
   * sesion): tapar la grilla solo con CSS dejaria los datos del vendedor igual de publicos
   * para quien consulte la API a mano.
   *
   * No es una pantalla muerta: dice por que y donde entrar. El boton de Google esta en la
   * barra de arriba, a la vista.
   */
  if (!userId) {
    return (
      <section className="stores-screen-flow">
        <header className="stores-hero">
          <span><Store size={18} />Tiendas</span>
          <strong>Tiendas de la comunidad</strong>
          <p>Lo que venden los jugadores, con el link a su tienda.</p>
        </header>
        <section className="professor-start-card">
          <span className="professor-start-card__icon"><LockKeyhole size={24} /></span>
          <strong>Entrá para ver las tiendas</strong>
          <p>
            Las tiendas y sus publicaciones son para la comunidad con cuenta: adentro está quién vende
            y a dónde reclamarle. Entrá con tu cuenta de Google y aparecen al instante.
          </p>
          {/* Vuelve directo a Tiendas despues de entrar: el que toco aca quiere ver esto, no
              el inicio de la app. */}
          <a className="professor-start-card__cta" href={googleEntryHref("player", "/app?start=stores&tab=stores", data.configured)}>
            Continuar con Google
          </a>
        </section>
        <p className="store-directory-notice"><ShieldCheck size={13} />{storeDirectoryDisclaimer}</p>
      </section>
    );
  }

  return (
    <section className="stores-screen-flow">
      {/* Encabezado corto a proposito: antes habia un panel grande, una invitacion a
          vender y un aviso legal de cuatro lineas ANTES del contenido, asi que la primera
          pantalla no mostraba ni una tienda. */}
      <header className="stores-hero">
        <span><Store size={18} />Tiendas</span>
        <strong>{stores.length ? `${plural(stores.length, "tienda", "tiendas")} en Fulbito` : "Tiendas de la comunidad"}</strong>
        <p>Publicá gratis con una foto y el link a tu tienda. La compra se cierra en la tienda del vendedor.</p>
        {userId ? (
          <button className="stores-hero__action" onClick={ownStores.length ? openMine : openRegister} type="button">
            {ownStores.length ? "Mi tienda" : "Vender"}
          </button>
        ) : null}
      </header>

      <AdBlock ads={adSpotlights} />

      {activeWithoutProducts.length ? (
        <section className="store-needs-product" aria-label="Tu tienda necesita productos">
          <strong>Tu tienda ya está publicada, pero todavía no tiene productos</strong>
          <p>En la vitrina se muestran las tiendas y sus publicaciones. Sumá una y aparece acá al instante.</p>
          <button onClick={openProducts} type="button">Sumar mi producto</button>
        </section>
      ) : null}

      {message ? <p className="admin-notice">{message}</p> : null}

      {mine && ownStores.length ? (
        <section className="store-owner-panel" aria-label="Mi tienda">
          <button className="store-profile__back" onClick={() => setMine(false)} type="button">
            <ChevronLeft size={15} />Todas las tiendas
          </button>
          <header>
            <strong><ShieldCheck size={16} />Mi tienda</strong>
            <small>Cambiá la foto de tu tienda, editá tus datos y sumá, cambiá o sacá productos.</small>
          </header>
          {editingStore ? (
            <StoreEditForm
              onCancel={() => setEditingStore(false)}
              onSaved={async (text) => { setEditingStore(false); setMessage(text); await loadOwn(); await loadPublic(); }}
              scope="owner"
              store={ownStores[0]}
              userId={userId as string}
            />
          ) : deletingStore ? (
            <DeleteConfirm
              detail="Se borra tu tienda y TODAS sus publicaciones, con sus fotos. No se puede deshacer."
              label={`¿Dar de baja "${ownStores[0].name}"?`}
              onCancel={() => setDeletingStore(false)}
              onConfirm={() => void removeOwnStore()}
              pending={storePending}
            />
          ) : (
            <div className="store-owner-panel__manage">
              <button onClick={() => setEditingStore(true)} type="button"><Pencil size={13} />Cambiar foto o datos</button>
              <button className="is-danger" onClick={() => setDeletingStore(true)} type="button"><Trash2 size={13} />Dar de baja mi tienda</button>
            </div>
          )}
          <ul className="store-owner-panel__list">
            {ownStores.map((store) => (
              <li key={store.id}>
                <div>
                  <strong>{store.name}</strong>
                  <small>{storeIdentityLabel(store)}</small>
                </div>
                <span className={`admin-professor-status is-${store.status === "active" ? "verified" : "pending_pro"}`}>
                  {store.status === "active" ? <BadgeCheck size={12} /> : <Clock3 size={12} />}
                  {storeStatusLabels[store.status] ?? store.status}
                </span>
              </li>
            ))}
          </ul>
          <StoreProductsPanel
            initialOpen={forceProductForm}
            onChanged={() => { void loadOwn(); void loadPublic(); }}
            products={ownProducts}
             storeId={ownStores[0].id}
             userId={userId ?? ""}
           />
        </section>
      ) : selectedStore ? (
        <StoreProfile
          key={selectedStore.id}
          onBack={() => setSelectedStoreId("")}
          onReport={() => setReport({ label: selectedStore.name, storeId: selectedStore.id })}
          onReportProduct={(label, storeId) => setReport({ label, storeId })}
          products={productsByStore.get(selectedStore.id) ?? []}
          store={selectedStore}
        />
      ) : (
        <>
          <div className="stores-toolbar">
            <label className="professors-search">
              <Search size={15} />
              <input onChange={(event) => setQuery(event.target.value)} placeholder="Buscar tienda o producto" value={query} />
            </label>
            {usedCategories.length > 1 ? (
              <div className="stores-chips">
                <button className={category ? "" : "is-active"} onClick={() => setCategory("")} type="button">Todas</button>
                {storeProductCategoryOptions
                  .filter((option) => usedCategories.includes(option.value))
                  .map((option) => (
                    <button
                      className={category === option.value ? "is-active" : ""}
                      key={option.value}
                      onClick={() => setCategory(option.value)}
                      type="button"
                    >
                      {option.label}
                    </button>
                  ))}
              </div>
            ) : null}
          </div>

          {loading ? (
            <p className="professors-directory__state">Buscando tiendas...</p>
          ) : loadError ? (
            <section className="empty-arena-state">
              <span><Store /></span>
              <div>
                <strong>No pudimos cargar la tienda</strong>
                <p>Hubo un problema al leer las publicaciones. Proba de nuevo en un rato.</p>
                <button onClick={() => { void loadPublic(); }} type="button">Reintentar</button>
              </div>
            </section>
          ) : (
            <>
              {shownStores.length ? (
                <div className="store-tiles">
                  {shownStores.map((store) => (
                    <StoreTile
                      category={categoryOfStore(store.id)}
                      count={(productsByStore.get(store.id) ?? []).length}
                      key={store.id}
                      onOpen={() => openStore(store.id)}
                      products={productsByStore.get(store.id) ?? []}
                      store={store}
                    />
                  ))}
                </div>
              ) : (
                <section className="empty-arena-state">
                  <span><Store /></span>
                  <div>
                    <strong>{stores.length ? "Ninguna tienda coincide con la búsqueda" : "Todavía no hay tiendas publicadas"}</strong>
                    <p>{stores.length
                      ? "Probá con otra categoría o limpiá la búsqueda."
                      : "Publicá lo que vendés: es gratis y aparece cuando Fulbito valide al vendedor."}</p>
                  </div>
                </section>
              )}

              <Pager
                label="Paginas de tiendas"
                onNext={() => setStoresPage(currentStoresPage + 1)}
                onPrev={() => setStoresPage(currentStoresPage - 1)}
                page={currentStoresPage}
                totalPages={storePages}
              />

              {/* Los productos aparecen cuando hay busqueda: sin busqueda manda la grilla
                  de tiendas, que es el modelo. */}
              {matchingProducts.length ? (
                <section className="stores-results" aria-label="Productos que coinciden">
                  <strong className="stores-results__title">{plural(matchingProducts.length, "producto", "productos")} con esa búsqueda</strong>
                  <div className="store-grid">
                    {shownProducts.map((product) => (
                      <ProductCard
                        key={product.id}
                        onReport={() => setReport({ label: product.title, storeId: product.store_id })}
                        product={product}
                        seller={storeSellerName(product)}
                      />
                    ))}
                  </div>
                  <Pager
                    label="Paginas de productos"
                    onNext={() => setResultsPage(currentResultsPage + 1)}
                    onPrev={() => setResultsPage(currentResultsPage - 1)}
                    page={currentResultsPage}
                    totalPages={resultPages}
                  />
                </section>
              ) : null}
            </>
          )}
        </>
      )}

      {/* En "Mi tienda" no van ni el aviso ni la invitacion a vender: el que esta ahi ya
          vende, y meterle la vidriera debajo solo le tapa lo que vino a hacer. */}
      {mine ? null : <p className="store-directory-notice"><ShieldCheck size={13} />{storeDirectoryDisclaimer}</p>}

      {/* El boton de vender solo aparece con sesion: sin cuenta no hay a donde llevarlo y
          un boton que no hace nada es peor que no tenerlo. Al que no entro lo cubre la
          tarjeta de "Entra para vender" de abajo. */}
      {userId && !mine ? (
        <section className="store-sell-cta" aria-label="Vende desde Fulbito">
          <div>
            <strong>{ownStores.length ? "Sumá otro producto" : "¿Tenés algo para vender?"}</strong>
            <p>
              {ownStores.length
                // A un vendedor ya dado de alta no se le ofrece abrir otra tienda: se lo
                // manda directo a cargar el producto que falta.
                ? "Tu tienda ya está en Fulbito. Cargá otro producto y aparece en la vitrina al instante."
                : "Publicá tu producto con una foto y el link a tu tienda de MercadoLibre, Tienda Nube, Empretienda o la tuya. Gratis y sin comisión."}
            </p>
          </div>
          <button onClick={ownStores.length ? openProducts : openRegister} type="button">
            {ownStores.length ? "Sumar un producto" : "Vendé desde Fulbito"}
          </button>
        </section>
      ) : null}

      {/* El asistente de alta es SOLO para quien todavia no tiene tienda. Mostrarselo a
          alguien que ya publico lo invita a crear una segunda, y ahi quedan dos tiendas
          con el mismo titular y el panel administrando una sola. */}
      {userId && !ownStores.length ? (
        <div ref={registerRef}>
          <StoresRegisterPanel onToggle={() => setShowForm((current) => !current)} open={showForm}>
            <StoreRegisterForm onRegistered={handleRegistered} userId={userId} />
          </StoresRegisterPanel>
        </div>
      ) : !userId ? (
        <section className="professor-start-card">
          <span className="professor-start-card__icon"><Store size={24} /></span>
          <strong>Entrá para vender</strong>
          <p>Con tu cuenta de Google publicás tu producto gratis y lo ve toda la comunidad.</p>
        </section>
      ) : null}

      {report ? (
        <ReportDialog
          label={report.label}
          onClose={() => setReport(null)}
          onSent={sendReport}
          pending={reportPending}
        />
      ) : null}

    </section>
  );
}
