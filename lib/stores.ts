/**
 * Vitrina de productos de la comunidad.
 *
 * Que hace: cualquier usuario publica lo que vende —guantes, pelotas, reflectores,
 * camaras, indumentaria— con una foto y el link a SU tienda (MercadoLibre, Tienda
 * Nube, Empretienda o la propia). Fulbito muestra el producto y manda al comprador a
 * donde esa persona vende de verdad: ahi se paga, ahi se entrega y ahi responde el
 * vendedor.
 *
 * Que NO hay aca y por que: no hay precios, no hay carrito, no hay cobro, no hay
 * cupones y no hay destacados. Cobrar por publicar es lo que convirtio a Mercado Libre
 * en parte de la cadena comercial en la condena de "Claps", y "promover ofertas" es el
 * rol activo que observo la Camara Federal en "Nike". Sin oferta propia y sin plata de
 * por medio, Fulbito queda del lado del "mero canal" neutral que protegen "Kosten" y
 * "Vergara".
 *
 * Regla que no se negocia: TODO link que escribe el usuario pasa por `safeExternalUrl`.
 * Un href sin filtrar acepta `javascript:` y eso es ejecucion de codigo en el telefono
 * de cualquiera que abra la vitrina.
 */

export type StoreStatus = "pending" | "active" | "suspended";

export type StoreProductStatus = "active" | "paused" | "removed";

export type PublicStore = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  phone: string | null;
  // Opcional: el link de WhatsApp se arma con el telefono, y este campo quedo de la
  // primera version del modelo. No se lee, pero puede venir o no segun la consulta.
  whatsapp_url?: string | null;
  instagram_url: string | null;
  mercadolibre_url: string | null;
  // Opcionales a proposito: si la migracion que agrega el logo todavia no se corrio, la
  // grilla de tiendas tiene que seguir dibujandose con las iniciales en vez de romper.
  logo_url?: string | null;
  neighborhood?: string | null;
  legal_name: string;
  tax_id: string;
  status?: string;
};

export type OwnStore = PublicStore & { status: string; verification_note: string | null };

export type StoreProduct = {
  id: string;
  store_id: string;
  owner_id: string;
  title: string;
  description: string | null;
  category: string;
  photo_url: string | null;
  product_url: string | null;
  status: string;
  created_at?: string;
};

export type StoreProductWithSeller = StoreProduct & {
  stores: Pick<PublicStore, "id" | "name" | "legal_name" | "tax_id" | "phone" | "whatsapp_url" | "instagram_url" | "mercadolibre_url"> | null;
};

/**
 * Aviso de que cambio si el usuario tiene tienda: alta, baja o primera publicacion.
 *
 * Lo escucha el boton "Mi tienda" de la barra superior, que se dibuja solo para quien vende.
 * Sin este aviso, el vendedor recien dado de alta tendria que recargar la app para ver el
 * acceso a su propia tienda.
 */
export const myStoreChangedEvent = "fulbito:my-store-changed";

export const storeProductCategoryLabels: Record<string, string> = {
  guantes: "Guantes y arqueros",
  botines: "Botines y calzado",
  indumentaria: "Indumentaria",
  pelotas: "Pelotas",
  entrenamiento: "Entrenamiento",
  iluminacion: "Reflectores e iluminacion",
  tecnologia: "Camaras y tecnologia",
  accesorios: "Accesorios",
  servicios: "Servicios",
  otros: "Otros"
};

export const storeProductCategoryOptions: Array<{ value: string; label: string; detail: string }> = [
  { value: "guantes", label: "Guantes y arqueros", detail: "Guantes, ropa de arquero" },
  { value: "botines", label: "Botines y calzado", detail: "Botines, zapatillas, canilleras" },
  { value: "indumentaria", label: "Indumentaria", detail: "Camisetas, shorts, buzos" },
  { value: "pelotas", label: "Pelotas", detail: "De futbol, de entrenamiento" },
  { value: "entrenamiento", label: "Entrenamiento", detail: "Conos, escaleras, arcos" },
  { value: "iluminacion", label: "Reflectores e iluminacion", detail: "Reflectores, luces de cancha" },
  { value: "tecnologia", label: "Camaras y tecnologia", detail: "Camaras, relojes, GPS" },
  { value: "accesorios", label: "Accesorios", detail: "Botiquin, red, varios" },
  { value: "servicios", label: "Servicios", detail: "Diseño, fotografia, otros" },
  { value: "otros", label: "Otros", detail: "Otra cosa que vendas" }
];

export const storeStatusLabels: Record<string, string> = {
  pending: "En revision",
  active: "Publicada",
  suspended: "Suspendida"
};

export const storeProductStatusLabels: Record<string, string> = {
  active: "Publicado",
  paused: "Pausado",
  removed: "Dado de baja"
};

export const storeReportReasons: Array<{ value: string; label: string }> = [
  { value: "producto", label: "El producto no corresponde o es falsificado" },
  { value: "contenido", label: "La foto o el texto no corresponden" },
  { value: "datos_falsos", label: "Los datos del vendedor son falsos" },
  { value: "no_existe", label: "El vendedor no existe" },
  { value: "otro", label: "Otro motivo" }
];

/**
 * El aviso que va a la vista en cada publicacion, no escondido en los terminos. Es el
 * deber de informacion: quien publica el dato de un tercero tiene que decir de quien
 * es el dato y quien responde.
 */
export const storeDirectoryDisclaimer =
  "Fulbito publica lo que declara cada vendedor y no participa de la operacion. La compra, el pago y la entrega se hacen en la tienda del vendedor, que es el unico responsable.";

export const storeCardDisclaimer =
  "Fulbito no vende, no cobra y no entrega. Se compra en la tienda del vendedor.";

export function storeProductCategoryLabel(value: string) {
  return storeProductCategoryLabels[value] ?? value;
}

/**
 * Solo http y https. Cualquier otra cosa (javascript:, data:, file:) devuelve null y el
 * link simplemente no se dibuja. El usuario no necesita mas que eso, y un href sin
 * filtrar es ejecucion de codigo en el telefono del vecino.
 */
export function safeExternalUrl(value: string | null | undefined) {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Instagram suele venir como "@usuario" o "usuario", no como link completo. */
export function storeInstagramUrl(value: string | null | undefined) {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  const direct = safeExternalUrl(raw);
  if (direct) return direct;
  const handle = raw.replace(/^@+/, "").replace(/^instagram\.com\//i, "").replace(/^https?:\/\//i, "");
  if (!/^[\w.]{2,40}$/.test(handle)) return null;
  return `https://instagram.com/${handle}`;
}

/** El link directo al producto en la tienda del vendedor. Es la salida de la vitrina. */
export function storeProductLink(product: Pick<StoreProduct, "product_url">) {
  const href = safeExternalUrl(product.product_url);
  return href ? { href, label: "Comprar en su tienda" } : null;
}

/** El link general a la tienda del vendedor, cuando el producto no trae uno propio. */
export function storePurchaseLink(store: Pick<PublicStore, "mercadolibre_url">) {
  const href = safeExternalUrl(store.mercadolibre_url);
  return href ? { href, label: "Ver su tienda" } : null;
}

export function storeWhatsAppLink(phone: string | null | undefined, name: string) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(`Hola ${name}, te escribo desde Fulbito por lo que publicaste.`)}`;
}

/**
 * Logo de la tienda, ya validado. Devuelve null si no hay o si el valor no es http(s):
 * el campo lo escribe el vendedor, asi que pasa por el mismo filtro que el resto.
 */
export function storeLogoUrl(store: Partial<Pick<PublicStore, "logo_url">>) {
  return safeExternalUrl(store.logo_url);
}

/**
 * Iniciales para cuando la tienda no tiene logo ni productos con foto todavia.
 *
 * Existe para que la grilla no se llene de huecos grises en los primeros dias: una
 * tarjeta con "V" en un circulo de color se lee como una tienda, un rectangulo vacio se
 * lee como algo roto.
 */
export function storeInitials(name: string) {
  const clean = name.trim();
  if (!clean) return "?";
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

/**
 * Color estable por tienda, para el fondo de las iniciales. Sale del nombre, asi que la
 * misma tienda tiene siempre el mismo color sin guardar nada.
 */
export function storeToneIndex(seed: string, total: number) {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) % 100000;
  }
  return hash % total;
}

/** Razon social y CUIT juntos: es la identificacion que le da destino al reclamo. */
export function storeIdentityLabel(store: Partial<Pick<PublicStore, "legal_name" | "tax_id">>) {
  const legalName = (store.legal_name ?? "").trim();
  const taxId = (store.tax_id ?? "").trim();
  return [legalName, taxId ? `CUIT ${taxId}` : ""].filter(Boolean).join(" · ");
}

export function formatStoreDate(value?: string | null) {
  if (!value) return "Sin fecha";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Sin fecha";
  return date.toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" });
}

/** Nombre para mostrar del vendedor: la marca si la puso, si no su nombre legal. */
export function storeSellerName(product: StoreProductWithSeller) {
  const name = product.stores?.name?.trim();
  if (name) return name;
  const legal = product.stores?.legal_name?.trim();
  return legal || "Vendedor de Fulbito";
}
