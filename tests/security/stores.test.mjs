import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

/**
 * Lee un archivo del repo, SIEMPRE con fin de linea LF.
 *
 * El `.replace` no es adorno y explica un test que estuvo en rojo sin que el producto tuviera nada
 * roto: git deja el working copy en CRLF en Windows, y una expresion regular que busca el final de
 * una sentencia (`;\n`) no encuentra nada en un archivo con `;\r\n`. La extraccion devolvia cadena
 * vacia y el test fallaba por el sistema operativo, no por el codigo. Con la normalizacion, el
 * veredicto es el mismo en Windows y en Linux.
 */
function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/**
 * Estas pruebas defienden una decision, no un capricho: Fulbito publica lo que venden
 * los usuarios con el link a SU tienda (MercadoLibre, Tienda Nube, Empretienda o la
 * propia) y no toca la operacion. Sin precio, sin carrito, sin cobro, sin cupones y
 * sin destacados.
 *
 * Por que: cobrar por publicar es el argumento con el que se condeno a Mercado Libre
 * ("Claps"), "promover ofertas" es el rol activo que observo la Camara Federal
 * ("Nike"), y publicar una oferta propia activa el art. 7 de la Ley 24.240. Si alguien
 * vuelve a meter cualquiera de esas piezas, estas pruebas tienen que frenarlo antes de
 * que llegue a produccion.
 */
const screen = read("components/stores-screen.tsx");
const register = read("components/store-register-form.tsx");
const panel = read("components/store-products-panel.tsx");
const actions = read("components/store-product-actions.ts");
const stores = read("lib/stores.ts");
const migration = read("supabase/migrations/20260920120004_store_products.sql");
const setupMigration = read("supabase/migrations/20260920120003_stores_directory_only.sql");
const adminPanel = read("components/admin-stores-panel.tsx");
const adminPage = read("app/admin/tiendas/page.tsx");

describe("tienda: vitrina de productos, no local de barrio", () => {
  it("la publicacion es un producto con foto y link a la tienda del vendedor", () => {
    assert.match(screen, /\.from\("store_products"\)/);
    assert.match(actions, /product_url: draft\.productUrl/);
    assert.match(actions, /photo_url: photoUrl/);
    assert.match(stores, /export function storeProductLink/);
  });

  it("se sube UNA foto por producto, no varias", () => {
    // Un campo de archivo, sin seleccion multiple, y una sola columna en la base. Si
    // alguien habilita `multiple`, la grilla y el limite de Storage dejan de tener
    // sentido juntos.
    // Un solo campo de archivo en cada pantalla que publica, y ninguno acepta seleccion
    // multiple. La comprobacion se hace DENTRO de la etiqueta <input>, no sobre todo el
    // archivo: los comentarios explican que no se acepta seleccion multiple, y esa
    // palabra en un comentario ya nos rompio una prueba antes.
    // Lo que importa es que NINGUN campo de foto acepte seleccion multiple y que la base
    // guarde una sola imagen por producto. Puede haber mas de un campo (el panel tiene
    // uno para publicar el producto y otro para reemplazar la foto), pero siempre de a
    // un archivo por publicacion.
    for (const [name, source] of [["el alta", register], ["el panel", panel]]) {
      const fileInputs = [...source.matchAll(/<input[\s\S]*?type="file"[\s\S]*?\/>/g)].map((match) => match[0]);
      assert.ok(fileInputs.length >= 1, `no encontre el campo de foto en ${name}`);
      fileInputs.forEach((fileInput) => assert.doesNotMatch(fileInput, /multiple/, `${name} acepta seleccion multiple`));
    }
    assert.match(migration, /photo_url text,/);
    assert.doesNotMatch(migration, /photo_urls|photo_url text\[\]/);
  });

  it("sin link no se puede publicar: el clic siempre lleva a la tienda del vendedor", () => {
    // La vitrina no vende: su unica salida es el link del vendedor. Si un producto
    // pudiera publicarse sin link, quedaria una ficha sin destino.
    assert.match(register, /productTitle\.trim\(\) && productUrl\.trim\(\) && photoName/);
    assert.match(register, /!photoName && "la foto del producto"/);
    assert.match(register, /!productUrl\.trim\(\) && "el link a tu tienda"/);
    assert.match(panel, /if \(!draft\.productUrl\)/);
    assert.match(panel, /Falta el link a tu tienda: sin link no hay a donde ir a comprar\./);
    // Cualquier plataforma de ecommerce sirve: el campo es texto libre, no una lista.
    assert.match(register, /MercadoLibre, Tienda Nube, Empretienda o la tuya/);
  });

  it("el producto puede tener link propio y, si no, la tienda del vendedor", () => {
    // El link directo al producto es el mejor caso: el comprador cae en la publicacion
    // exacta. El general es el respaldo.
    assert.match(screen, /const link = storeProductLink\(product\) \?\? storePurchaseLink\(product\.stores \?\? \{ mercadolibre_url: null \}\);/);
    assert.match(screen, /const link = storeProductLink\(product\) \?\? storePurchaseLink\(product\.stores \?\? \{ mercadolibre_url: null \}\);/);
  });

  it("no se publican precios: la compra sale de Fulbito", () => {
    // Un precio publicado por Fulbito seria una oferta propia y activaria el art. 7. El
    // precio vive en la tienda del vendedor, que es donde se compra.
    //
    // Se mira la forma del codigo y la del esquema, no las palabras sueltas: los
    // archivos explican en comentarios QUE no hay, y esas explicaciones tienen que poder
    // nombrarlo (ya nos paso dos veces que un comentario rompiera una prueba).
    assert.doesNotMatch(register, /name="price"/);
    assert.doesNotMatch(panel, /name="price"/);
    assert.doesNotMatch(migration, /\bprice\b|price_|_price/);
    assert.doesNotMatch(migration, /quantity|stock/);
    // El unico camino de compra es un enlace que sale del sitio.
    assert.match(screen, /<a className="is-primary" href=\{link\.href\} rel="noopener noreferrer" target="_blank">/);
  });

  it("la vitrina se lee y no se filtra en el cliente", () => {
    assert.match(screen, /\.eq\("status", "active"\)/);
    assert.match(migration, /create policy "public can read live products"/);
  });
});

describe("tienda: el vendedor no aparece sin identidad", () => {
  it("la base exige razon social y CUIT", () => {
    assert.match(setupMigration, /add column if not exists legal_name text not null default ''/);
    assert.match(setupMigration, /add column if not exists tax_id text not null default ''/);
    assert.match(setupMigration, /check \(btrim\(legal_name\) <> '' and btrim\(tax_id\) <> ''\) not valid/);
  });

  it("el alta no avanza sin identidad", () => {
    assert.match(register, /const taxIdOk = taxIdDigits\.length === 11;/);
    assert.match(register, /const storeReady = Boolean\(name\.trim\(\) && legalName\.trim\(\) && taxIdOk && phoneNational\.trim\(\)\);/);
    assert.match(register, /legal_name: legalName\.trim\(\)/);
    assert.match(register, /tax_id: taxIdDigits/);
  });

  it("la identidad se ve en cada publicacion", () => {
    assert.match(stores, /export function storeIdentityLabel/);
    assert.match(screen, /const identity = storeIdentityLabel\(store\);/);
    assert.match(screen, /\{identity \? <p className="store-profile__identity">/);
  });
});

describe("tienda: ningun cobro, ningun cupon, ningun destacado", () => {
  const payments = read("lib/payments.ts");
  const preference = read("app/api/payments/mercadopago/preference/route.ts");
  const fulfillment = read("lib/payment-fulfillment.ts");
  const types = read("lib/types.ts");

  it("no existe ningun plan pago de la tienda", () => {
    // Se mira la forma del codigo y no la palabra suelta: el archivo explica en un
    // comentario POR QUE se saco el plan, y esa explicacion tiene que poder nombrarlo.
    assert.doesNotMatch(payments, /code: "store_pro"/);
    assert.doesNotMatch(payments, /targetType: "store"/);
    assert.doesNotMatch(types, /"store_pro"/);
    assert.doesNotMatch(preference, /store_pro/);
    assert.doesNotMatch(fulfillment, /store_pro/);
  });

  it("la vitrina no cobra ni muestra planes", () => {
    assert.doesNotMatch(screen, /PaymentConsole/);
    assert.doesNotMatch(screen, /planCodes/);
  });

  it("no hay cupones ni ofertas en el codigo de la app", () => {
    // Las tablas siguen existiendo en la base (vacias y sin uso), pero la app no las
    // escribe: si alguna vuelve a aparecer, esta prueba falla.
    for (const source of [screen, register, panel, actions]) {
      assert.doesNotMatch(source, /offer_redemptions/);
      assert.doesNotMatch(source, /from\("store_offers"\)/);
      assert.doesNotMatch(source, /buildCouponCode/);
    }
  });

  it("la hoja de estilos no conserva restos de cupones ni de ofertas", () => {
    const css = read("app/globals.css");
    assert.match(css, /\.product-card__media \{/);
    assert.match(css, /\.store-products__list \{/);
    assert.doesNotMatch(css, /\.store-coupon/);
    assert.doesNotMatch(css, /\.store-offers-manager/);
    assert.doesNotMatch(css, /\.store-redemptions/);
  });
});

describe("tienda: publicidad rotulada", () => {
  const admin = read("components/admin-payments-panel.tsx");

  it("el bloque de publicidad se lee de su propio destino", () => {
    // La lectura general de anuncios usa una lista blanca de destinos, asi que un aviso
    // de Tiendas no se filtra a la cancha ni al splash.
    assert.match(screen, /\.eq\("placement", "store_spotlight"\)/);
    const arenaData = read("lib/arena-data.ts");
    assert.doesNotMatch(arenaData, /store_spotlight/);
  });

  it("no pide los avisos sin sesion (el rol publico no tiene permiso y da 401)", () => {
    // Medido con la clave publica: `stores` responde 200 y `ad_campaigns` 401. Sin esta
    // guarda, cada visitante sin cuenta se llevaba un 401 rojo en la consola.
    assert.match(screen, /if \(!userId\) \{\s*\n\s*setAdSpotlights\(\[\]\);\s*\n\s*return;\s*\n\s*\}/);
    assert.match(screen, /\}, \[supabase, userId\]\);/);
  });

  it("va rotulado como PUBLICIDAD", () => {
    // El rotulo es la pieza central, no un detalle: es lo que hace que esto sea un
    // espacio publicitario (tercero identificado) y no un orden natural manipulado.
    assert.match(screen, /store-ads__label">Publicidad</);
    assert.match(screen, /Espacios pagados\. El aviso lo escribe el anunciante\./);
    assert.match(screen, /<small>\{ad\.advertiser_name\}<\/small>/);
    assert.match(read("app/globals.css"), /\.store-ads__label \{/);
  });

  it("el link del aviso tambien pasa por el filtro", () => {
    // El destino lo escribe el anunciante: mismo riesgo de `javascript:` que el resto.
    assert.match(screen, /className="store-ad"[\s\S]{0,80}href=\{safeExternalUrl\(ad\.target_url\) \?\? "#"\}/);
    assert.match(screen, /\.filter\(\(ad\) => Boolean\(safeExternalUrl\(ad\.target_url\)\)\)/);
  });

  it("el admin puede cargar un aviso con ese destino", () => {
    assert.match(admin, /<option value="store_spotlight">Tiendas \(destacado en la vitrina\)<\/option>/);
    assert.match(admin, /campaign\.placement === "store_spotlight"[\s\S]{0,40}"Destacado en Tiendas"/);
  });
});

describe("tienda: la unidad de navegacion es la TIENDA, no el producto", () => {
  const actions = read("components/store-product-actions.ts");
  const css = read("app/globals.css");
  const optimizer = read("lib/image-optimizer.ts");

  it("el directorio muestra tiendas en grilla, no productos sueltos", () => {
    // Este es el modelo de UI/UX pedido por Fulbito: entras, ves las TIENDAS con su
    // recuadro de identificacion y entras a una para ver lo que vende. La version
    // anterior mostraba solo productos: la grilla no tenia con que identificarse y una
    // publicacion ocupaba mas de media pantalla.
    assert.match(screen, /<div className="store-tiles">/);
    assert.match(screen, /<StoreTile/);
    assert.match(css, /\.store-tiles \{[\s\S]{0,60}grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
    // Alto fijo y no `aspect-ratio` + `max-height`: la pelea entre las dos reglas daba
    // 145x132 (casi cuadrado pero no) y la grilla quedaba despareja.
    assert.match(css, /\.store-tile__image \{ aspect-ratio: auto; height: 132px; max-height: none; \}/);
  });

  it("el buscador no ocupa 200px de alto dentro de la columna", () => {
    // Medido en el navegador: `.professors-search` traia `flex: 1 1 200px` de la fila
    // horizontal de Profesores, y dentro de una columna ese 200px es el ALTO. La pantalla
    // mostraba un hueco enorme con el buscador flotando en el medio.
    assert.match(css, /\.stores-toolbar \.professors-search \{ flex: 0 0 auto; \}/);
  });

  it("cada tienda se identifica con su logo, la foto de su producto o sus iniciales", () => {
    // Los primeros vendedores no van a tener logo: sin respaldo la grilla se llena de
    // rectangulos vacios que se leen como algo roto.
    assert.match(screen, /function storeImage\(store: Pick<OwnStore, "logo_url">, products: StoreProductWithSeller\[\]\) \{/);
    assert.match(screen, /const logo = storeLogoUrl\(store\);/);
    assert.match(screen, /const photo = products\.find\(\(product\) => product\.photo_url\)\?\.photo_url \?\? null;/);
    assert.match(screen, /<b>\{storeInitials\(store\.name\)\}<\/b>/);
    assert.match(read("lib/stores.ts"), /export function storeInitials\(name: string\) \{/);
  });

  it("entrar a una tienda muestra su identidad, su link oficial y lo que vende", () => {
    assert.match(screen, /function StoreProfile\(\{/);
    assert.match(screen, /className="store-profile__back"/);
    assert.match(screen, /<p className="store-profile__identity"><BadgeCheck size=\{12\} \/>\{identity\}<\/p>/);
    assert.match(screen, /className="store-profile__cta"/);
    assert.match(screen, /<p className="store-profile__disclaimer">\{storeCardDisclaimer\}<\/p>/);
    assert.match(screen, /const selectedStore = selectedStoreId \? stores\.find/);
  });

  it("la vidriera esta paginada, con flechas y numero de pagina", () => {
    // Antes habia un "Ver mas" que acumulaba: la lista crecia sin control y no se podia
    // saber cuantas tiendas hay ni volver atras. Con paginas se recorre como un catalogo
    // y el largo de la pantalla no depende de cuantas tiendas existan.
    assert.match(screen, /const pageSize = 6;/);
    assert.match(screen, /function Pager\(\{/);
    assert.match(screen, /<span>Página \{page\} de \{totalPages\}<\/span>/);
    assert.match(screen, /<button disabled=\{page <= 1\} onClick=\{onPrev\} type="button">/);
    assert.match(screen, /<button disabled=\{page >= totalPages\} onClick=\{onNext\} type="button">/);
    assert.doesNotMatch(screen, /Ver más tiendas/);
    // La pagina se acota en el render, sin efecto: si la busqueda deja menos resultados,
    // la pagina vuelve sola al rango valido.
    assert.match(screen, /const currentStoresPage = Math\.min\(storesPage, storePages\);/);
    assert.match(screen, /const currentResultsPage = Math\.min\(resultsPage, resultPages\);/);
    assert.match(screen, /const currentPage = Math\.min\(page, pages\);/);
  });

  it("la imagen del producto se ve ENTERA, sin recortar", () => {
    // Reclamo de Fulbito: de un envase se veia solo el medio. La foto se recortaba al
    // centro (`cover`) y el producto quedaba irreconocible. Ahora se regenera completa
    // (`contain` con el fondo del recuadro) y el CSS lo garantiza tambien para las fotos
    // que se guardaron antes del cambio.
    assert.match(optimizer, /fit: "contain",\s*\n\s*background: "#0b1019",\s*\n\s*fallbackName: "producto"/);
    assert.match(optimizer, /fit: "contain",\s*\n\s*background: "#0b1019",\s*\n\s*fallbackName: "tienda"/);
    // El plan B del canvas dibuja la imagen entera: `Math.min` (entra completa) y no
    // `Math.max` (recorte al centro).
    // El plan B vive en `lib/photo-upload.ts`: lo comparten la tienda y el perfil del profesor.
    const uploader = read("lib/photo-upload.ts");
    assert.match(uploader, /const scale = Math\.min\(canvas\.width \/ image\.naturalWidth, canvas\.height \/ image\.naturalHeight\);/);
    assert.match(uploader, /context\.fillStyle = background;/);
    assert.doesNotMatch(uploader, /const scale = Math\.max\(canvas\.width/);
    // Y el CSS: la red que cubre lo ya guardado.
    for (const selector of [".product-card__media img", ".store-tile__image img", ".store-profile__logo img"]) {
      assert.ok(
        css.includes(`${selector} { object-fit: contain; }`),
        `falta object-fit contain en ${selector}`
      );
    }
  });

  it("el espacio que sobra lo llena la misma foto difuminada", () => {
    // Mostrar el producto entero deja franjas libres: si quedan negras parece un error de
    // carga. El fondo lo genera la misma foto, agrandada y difuminada.
    assert.match(screen, /function photoLayer\(src: string\) \{/);
    assert.match(screen, /\{ "--photo": `url\("\$\{src\}"\)` \} as CSSProperties/);
    assert.match(screen, /style=\{product\.photo_url \? photoLayer\(product\.photo_url\) : undefined\}/);
    assert.match(screen, /style=\{image \? photoLayer\(image\.src\) : undefined\}/);
    assert.match(css, /\.product-card__media::before,[\s\S]{0,200}background: var\(--photo\) center \/ cover no-repeat;/);
    assert.match(css, /filter: blur\(16px\) brightness\(\.48\) saturate\(1\.15\);/);
  });

  it("la publicidad va arriba de la grilla y la grilla no se ordena por pago", () => {
    // Lo que se cobra es la UBICACION en un bloque rotulado. El orden de las tiendas
    // organicas es por nombre y no se toca: vender el orden natural es publicidad
    // enganosa y es el criterio de "Nike".
    const adsIndex = screen.indexOf("<AdBlock ads={adSpotlights} />");
    const tilesIndex = screen.indexOf('<div className="store-tiles">');
    assert.ok(adsIndex > 0 && tilesIndex > adsIndex, "la publicidad tiene que ir antes de la grilla");
    assert.match(screen, /\.order\("name", \{ ascending: true \}\)/);
  });
});

describe("tienda: el boton 'Mi tienda' es la puerta del vendedor", () => {
  const css = read("app/globals.css");

  it("el encabezado ofrece 'Mi tienda' al que ya vende y 'Vender' al que no", () => {
    // Antes el panel del vendedor estaba al final de la pantalla, despues de toda la
    // vidriera: para cambiar la foto de su tienda tenia que bajar hasta abajo, y no habia
    // ninguna senal de que eso existiera.
    assert.match(screen, /onClick=\{ownStores\.length \? openMine : openRegister\}/);
    assert.match(screen, /\{ownStores\.length \? "Mi tienda" : "Vender"\}/);
  });

  it("'Mi tienda' abre una vista propia, no un cartel al final de la lista", () => {
    assert.match(screen, /function openMine\(\) \{/);
    assert.match(screen, /const \[mine, setMine\] = useState\(false\);/);
    assert.match(screen, /\{mine && ownStores\.length \? \(/);
    assert.match(screen, /aria-label="Mi tienda"/);
    assert.match(screen, /<ChevronLeft size=\{15\} \/>Todas las tiendas/);
    // Y el panel viejo del fondo ya no existe: duplicarlo daria dos pantallas de gestion
    // para lo mismo, que se desincronizan.
    assert.doesNotMatch(screen, /aria-label="Tu tienda"/);
  });

  it("desde 'Mi tienda' se cambia la foto, se editan los datos y se manejan los productos", () => {
    assert.match(screen, /Cambiá la foto de tu tienda, editá tus datos y sumá, cambiá o sacá productos\./);
    assert.match(screen, /<Pencil size=\{13\} \/>Cambiar foto o datos/);
    assert.match(screen, /<StoreProductsPanel/);
    assert.match(screen, /<StoreEditForm/);
    assert.match(screen, /Dar de baja mi tienda/);
  });

  it("el cartel de 'sin productos' lleva a Mi tienda con el formulario abierto", () => {
    // El camino mas corto entre enterarse y arreglarlo.
    assert.match(screen, /function openProducts\(\) \{[\s\S]{0,160}setForceProductForm\(true\);[\s\S]{0,140}setMine\(true\);/);
    assert.match(screen, /En la vitrina se muestran las tiendas y sus publicaciones\./);
  });

  it("en 'Mi tienda' no se cuela la vidriera ni la invitacion a vender", () => {
    // El que esta ahi ya vende: meterle la vidriera debajo solo le tapa lo que vino a
    // hacer.
    assert.match(screen, /\{mine \? null : <p className="store-directory-notice">/);
    assert.match(screen, /\{userId && !mine \? \(/);
    assert.match(css, /\.store-owner-panel \{/);
  });
});

describe("tienda: el acceso esta en la barra superior, y es uno solo", () => {
  // Antes el unico acceso a "Mi tienda" estaba dentro de la seccion de Tiendas: desde
  // Partidos, Torneos o Canchas, el vendedor no tenia como llegar a su propio panel.
  //
  // Despues hubo DOS botones de tienda pegados -"Tiendas" y "Mi tienda"- y no entraban juntos:
  // medido con la hoja real a 384 px, con los dos la marca se queda con 84 px y la linea de estado
  // no entra en la barra. Ahora es UN boton solo, y el destino depende de quien lo toca.
  const css = read("app/globals.css");
  const menu = read("components/user-menu.tsx");
  const button = read("components/topbar-store-access.tsx");
  const arena = read("components/arena-experience.tsx");

  it("va arriba a la derecha, al lado de Soporte", () => {
    const direccion = menu.indexOf("<TopbarStoreAccess");
    const soporte = menu.indexOf('aria-label="Abrir soporte"');
    assert.ok(direccion > 0, "no se encontro el acceso a Tiendas en el menu de cuenta");
    assert.ok(soporte > direccion, "el acceso tiene que ir antes del de soporte, en la misma fila");
    assert.match(menu, /<TopbarStoreAccess onOpenMine=\{onOpenMyStore\} onOpenStores=\{onOpenStores\}/);
    assert.match(menu, /onOpenMyStore: \(\) => void;/);
    assert.match(button, /className="game-topbar__acceso"/);
    assert.match(css, /\.game-topbar__acceso \{/);
  });

  it("quien vende va a su panel y quien no, a la vitrina", () => {
    // Una lectura de una columna. Si falla, el boton sigue abriendo la vitrina: es un destino
    // valido para cualquiera, asi que no hay nada que esconder ni que inventar.
    assert.match(button, /\.from\("stores"\)\s*\n\s*\.select\("id"\)\s*\n\s*\.eq\("owner_id", userId\)/);
    assert.match(button, /onClick=\{hasStore \? onOpenMine : onOpenStores\}/);
    assert.match(button, /const \[hasStore, setHasStore\] = useState\(false\);/);
    // Ya no se dibuja condicionalmente: el acceso es para todos.
    assert.doesNotMatch(button, /if \(!hasStore\) return null;/);
  });

  it("se entera de los cambios sin recargar la app", () => {
    // El que acaba de publicar tiene que poder entrar a su tienda en el acto; y el que dio de baja
    // la suya no puede quedarse con un acceso que abre su panel vacio.
    assert.match(read("lib/stores.ts"), /export const myStoreChangedEvent = "fulbito:my-store-changed";/);
    assert.match(button, /window\.addEventListener\(myStoreChangedEvent, refresh\)/);
    assert.match(button, /window\.removeEventListener\(myStoreChangedEvent, refresh\)/);
    assert.match(screen, /window\.dispatchEvent\(new Event\(myStoreChangedEvent\)\)/);
  });

  it("abre Tiendas directo en 'Mi tienda'", () => {
    assert.match(arena, /onOpenMyStore=\{openMyStore\}/);
    assert.match(arena, /setActiveTab\("stores"\);\s*\n\s*setMyStoreRequest\(\(current\) => current \+ 1\);/);
    assert.match(arena, /<StoresScreen data=\{data\} mineRequest=\{myStoreRequest\} \/>/);
    // Un contador y no un booleano: si ya esta en Tiendas, el segundo clic tiene que volver a
    // abrir su panel en vez de no hacer nada.
    assert.match(screen, /mineRequest = 0 \}: \{ data: ArenaData; mineRequest\?: number \}/);
    assert.match(screen, /useEffect\(\(\) => \{\s*\n\s*if \(!mineRequest\) return;\s*\n\s*openMine\(\);\s*\n\s*\}, \[mineRequest\]\);/);
  });

  it("la barra angosta no parte el nombre de la app", () => {
    // El wordmark pide 98,3 px y a 390 de ancho su columna se queda en 72, asi que se partia en DOS
    // lineas -medido con la hoja real, que es lo que se veia en el telefono-. Entra completo recien
    // a partir de 420, asi que el corte en 430 deja margen.
    assert.match(css, /@media \(max-width: 430px\) \{\s*\n\s*\.game-topbar \.game-brand strong \{\s*\n\s*display: none !important;/);
    // El estado NO se esconde con el nombre: dice si lo que se ve son datos reales o de muestra.
    assert.match(css, /\.top-user-menu--with-notifications \{\s*\n\s*gap: 4px !important;\s*\n\s*\}/);
    // Todos los accesos miden lo mismo en la barra angosta.
    assert.match(css, /\.game-topbar \.game-topbar__acceso,\s*\n\s*\.game-topbar \.top-support-button,/);
  });
});

describe("tienda: la vitrina es para la comunidad con cuenta", () => {
  const screen = read("components/stores-screen.tsx");
  const entry = read("lib/auth-entry.ts");
  const boot = read("components/home-boot-shell.tsx");

  it("sin sesion no se listan tiendas ni publicaciones", () => {
    assert.match(screen, /if \(!userId\) \{/);
    assert.match(screen, /<strong>Entrá para ver las tiendas<\/strong>/);
    // El corte va antes de la grilla: si el return de la vitrina se alcanzara sin sesion, el
    // gate no serviria de nada.
    const gate = screen.indexOf("if (!userId) {");
    const grilla = screen.indexOf('<div className="store-tiles">');
    const avisos = screen.indexOf("<AdBlock ads={adSpotlights} />");
    assert.ok(gate > 0 && grilla > gate && avisos > gate, "el corte tiene que ir antes de la vitrina");
  });

  it("la base tambien lo exige, no solo la pantalla", () => {
    // La clave publica de Supabase viaja en el navegador: tapar la grilla sin cambiar la
    // politica dejaba los datos del vendedor saliendo por la API para quien armara la
    // consulta a mano.
    const members = read("supabase/migrations/20260920130000_stores_members_only.sql");
    assert.match(members, /drop policy if exists "public can read active stores" on public\.stores;/);
    assert.match(members, /on public\.stores for select\s*\n\s*to authenticated\s*\n\s*using \(status = 'active'\);/);
    assert.match(members, /drop policy if exists "public can read live products" on public\.store_products;/);
    assert.match(members, /on public\.store_products for select\s*\n\s*to authenticated/);
    // El bucket sigue publico (las fotos se ven con un <img src>), pero listarlo ya no.
    assert.match(members, /drop policy if exists "store photos are public" on storage\.objects;/);
    assert.match(members, /on storage\.objects for select\s*\n\s*to authenticated/);
  });

  it("no es una pantalla muerta: explica y ofrece entrar", () => {
    assert.match(screen, /className="professor-start-card__cta"/);
    assert.match(screen, /href=\{googleEntryHref\("player", "\/app\?start=stores&tab=stores", data\.configured\)\}/);
  });

  it("los accesos con Google se arman en un solo lugar", () => {
    // Estaba escrito a mano en la portada. Con la vitrina pidiendo sesion son tres lugares, y
    // con tres copias cambiar el parametro en una sola dejaba a las otras dos entrando sin rol.
    assert.match(entry, /export function googleEntryHref\(role: AppRole, next: string, configured: boolean\) \{/);
    assert.match(entry, /return `\/auth\/start\?\$\{params\.toString\(\)\}`;/);
    assert.match(entry, /if \(!configured\) return next;/);
    assert.match(boot, /import \{ googleEntryHref \} from "@\/lib\/auth-entry";/);
    assert.doesNotMatch(boot, /function googleEntryHref/);
    assert.match(screen, /import \{ googleEntryHref \} from "@\/lib\/auth-entry";/);
  });
});

describe("tienda: editar y borrar, del lado del vendedor y del admin", () => {
  const admin = read("components/admin-stores-panel.tsx");
  const css = read("app/globals.css");
  const forms = read("components/store-edit-forms.tsx");
  const panel = read("components/store-products-panel.tsx");
  // Ojo con los nombres: `productActions` es el de publicaciones y `storeActions` el de
  // la tienda. Confundirlos hace que el test busque la funcion en el archivo que no es.
  const productActions = read("components/store-product-actions.ts");
  const storeActions = read("components/store-actions.ts");

  it("el vendedor puede editar su publicacion sin borrarla", () => {
    // Antes lo unico posible era pausar o borrar: para corregir un titulo habia que
    // borrar la publicacion y cargarla de nuevo, perdiendo el link y el orden.
    assert.match(productActions, /export async function updateStoreProduct\(\{/);
    assert.match(productActions, /\.from\("store_products"\)\.update\(\{\s*\n\s*title: draft\.title,/);
    assert.match(forms, /export function ProductEditForm\(\{/);
    assert.match(panel, /<ProductEditForm/);
    assert.match(panel, /onClick=\{\(\) => setEditingId\(product\.id\)\}/);
  });

  it("el vendedor puede editar sus datos y dar de baja la tienda", () => {
    assert.match(storeActions, /export async function updateStore\(\{/);
    assert.match(storeActions, /export async function deleteStore\(\{/);
    assert.match(screen, /<StoreEditForm/);
    assert.match(screen, /<DeleteConfirm/);
    assert.match(screen, /Dar de baja mi tienda/);
    assert.match(screen, /async function removeOwnStore\(\)/);
  });

  it("el admin puede editar y borrar tiendas y productos", () => {
    // Lo que pidio Fulbito: no depender del vendedor para arreglar una foto cortada, un
    // titulo confuso o algo que no corresponde.
    assert.match(admin, /scope="admin"/);
    assert.match(admin, /onClick=\{\(\) => setEditingStoreId\(store\.id\)\}/);
    assert.match(admin, /onClick=\{\(\) => setDeletingStoreId\(store\.id\)\}/);
    assert.match(admin, /onClick=\{\(\) => setEditingProductId\(product\.id\)\}/);
    assert.match(admin, /onClick=\{\(\) => setDeletingProductId\(product\.id\)\}/);
    assert.match(admin, /async function removeStore\(store: AdminStore\) \{/);
    assert.match(admin, /async function removeProduct\(product: AdminStoreProduct\) \{/);
  });

  it("borrar una tienda se lleva las fotos del bucket", () => {
    // Las filas caen solas por `on delete cascade`, pero los archivos quedarian ocupando
    // lugar para siempre y nadie se acuerda de ellos. Se piden ANTES de borrar la fila:
    // despues ya no hay donde buscarlos.
    assert.match(storeActions, /\.from\("store_products"\)\s*\n\s*\.select\("photo_url"\)\s*\n\s*\.eq\("store_id", store\.id\);/);
    assert.match(storeActions, /\.from\("stores"\)\.delete\(\)\.eq\("id", store\.id\);/);
    assert.ok(
      storeActions.indexOf("const { error } = await supabase.from(\"stores\").delete()") < storeActions.indexOf(".storage.from(storePhotoBucket).remove(paths)"),
      "las fotos tienen que borrarse despues de la fila"
    );
  });

  it("borrar pide confirmacion en dos pasos y no usa window.confirm", () => {
    // En la app instalada `window.confirm` puede no aparecer, y borrar una tienda se
    // lleva todas sus publicaciones: es la unica accion que no se puede deshacer.
    assert.match(forms, /export function DeleteConfirm\(\{/);
    assert.match(forms, /Sí, borrar/);
    // Se busca la LLAMADA y no la palabra: los comentarios explican por que no se usa
    // `window.confirm`, y esa mencion ya nos rompio una prueba antes.
    assert.doesNotMatch(forms, /window\.confirm\(/);
    assert.doesNotMatch(panel, /window\.confirm\(/);
    assert.doesNotMatch(admin, /window\.confirm\(/);
  });

  it("el vendedor no puede cambiarse la identidad legal ni el estado", () => {
    // La razon social y el CUIT son lo que le da destino a un reclamo, y el estado lo
    // define Fulbito: si el vendedor pudiera tocarlos, la verificacion no valdria nada.
    assert.match(storeActions, /const ownerFields = \["name", "description", "phone", "instagram_url", "mercadolibre_url", "logo_url"\] as const;/);
    assert.match(storeActions, /const adminExtraFields = \["legal_name", "tax_id"\] as const;/);
    assert.match(storeActions, /const allowed = scope === "admin" \? \[\.\.\.ownerFields, \.\.\.adminExtraFields\] : ownerFields;/);
    assert.doesNotMatch(storeActions, /changes\.status/);
  });

  it("los formularios de edicion se ven bien", () => {
    assert.match(css, /\.store-edit,\s*\n\.store-delete \{[\s\S]{0,120}flex: 1 1 100%;/);
    assert.match(css, /\.store-edit__actions button\.is-danger \{/);
  });
});

describe("tienda: la foto se guarda en la medida justa", () => {
  const optimizer = read("lib/image-optimizer.ts");
  const css = read("app/globals.css");

  it("se guarda en WebP, recortada a 4:3 y lo mas liviana posible", () => {
    // La medida la manda la tarjeta, no un numero lindo: la imagen se guarda con la
    // MISMA proporcion que ocupa en pantalla y recortada al centro, asi entra sin
    // margenes, no se recorta dos veces y no se guarda mas de lo que se ve.
    //
    // Con 800x600 en WebP entran ~25.000 productos en el gigabyte gratis y cada visita
    // pesa cuatro veces menos que con la version de 900x900 y 180 KB.
    assert.match(optimizer, /width: 800,\s*\n\s*height: 600,/);
    assert.match(optimizer, /maxBytes: 60 \* 1024,/);
    assert.match(optimizer, /fit: "cover",/);
  });

  it("la tarjeta usa la misma proporcion que la foto guardada", () => {
    assert.match(css, /\.product-card__media \{[\s\S]{0,80}aspect-ratio: 4 \/ 3;/);
    assert.match(css, /\.product-card__media img \{ width: 100%; height: 100%; object-fit: cover; display: block; \}/);
  });

  it("cuando la foto no se puede subir, el mensaje dice que hacer", () => {
    // El HEIC ya se convierte solo antes de llegar aca (ver `lib/heic.ts`), asi que este
    // mensaje cubre lo que quede: un archivo que el navegador no puede leer por ninguna via.
    // Sin esto el vendedor ve "no funciona" y no tiene forma de saber que paso. Los mensajes
    // viven en `lib/photo-upload.ts` junto con la subida: los usan la tienda y el perfil del
    // profesor por igual.
    const uploader = read("lib/photo-upload.ts");
    assert.match(uploader, /Probala de nuevo y, si vuelve a pasar, mandala por WhatsApp y subi la que te llega/);
    // Los datos REALES del archivo (nombre, peso y tipo) van en el mensaje. Sin eso no hay
    // forma de saber que llego: un tipo vacio fue la pista que costo encontrar el HEIC.
    assert.match(uploader, /sin nombre/);
    assert.match(uploader, /Math\.round\(file\.size \/ 1024\)\} KB/);
    assert.match(uploader, /\$\{file\.type \?/);
    // El detalle tecnico va entre corchetes para poder diagnosticar sin adivinar.
    assert.match(uploader, /\[\$\{detalle\.slice\(0, 80\)\}\]/);
    assert.match(uploader, /El espacio de fotos no acepto la subida de tu usuario/);
  });
});

describe("tienda: contacto solo por la tienda oficial", () => {
  it("la tarjeta no ofrece WhatsApp ni Instagram", () => {
    // A pedido de Fulbito: el comprador solo puede ir a la tienda oficial del vendedor,
    // donde la compra tiene respaldo. El chat directo saca la operacion de toda
    // plataforma y deja al comprador sin proteccion.
    assert.doesNotMatch(screen, /WhatsApp<\/a>/);
    assert.doesNotMatch(screen, />Instagram</);
    assert.doesNotMatch(screen, /storeWhatsAppLink|storeInstagramUrl/);
    assert.match(screen, /<Store size=\{15\} \/>\{link\.label\}/);
  });

  it("el telefono se sigue guardando para Fulbito, solo que no se publica", () => {
    // El dato sigue siendo parte de la identidad del vendedor y lo ve el admin; lo que
    // se quito es el boton publico.
    assert.match(register, /phone/);
    assert.match(read("components/admin-stores-panel.tsx"), /storeWhatsAppLink/);
  });
});

describe("tienda: una publicacion no se pierde por la foto", () => {
  it("si el optimizador falla, la foto se convierte igual en WebP", () => {
    // Caso real: el bucket quedo vacio. `createImageBitmap` no puede con las fotos
    // enormes (48 MP) ni con las HEIC, y el error cortaba antes de subir nada: el
    // vendedor completaba el alta, el producto se publicaba sin foto y no habia forma
    // de entender por que. Ahora hay un plan B que convierte con canvas a WebP con la
    // medida de la tarjeta, asi que SIEMPRE termina en una imagen chica y visible.
    const uploader = read("lib/photo-upload.ts");
    // Antes de optimizar se pasa por el puente de HEIC: lo que el navegador no puede leer
    // (medido en Android) se convierte primero. Para el resto de formatos vuelve intacto.
    //
    // Y antes de eso, los bytes se leen UNA sola vez, en el punto COMPARTIDO (`prepararFotoParaSubir`): la
    // foto es un archivo del telefono detras de una direccion `content://`, y despues cualquier lectura por
    // `blob:` es rechazada con `ERR_ACCESS_DENIED`. Leyendo al entrar, el resto pasa en memoria.
    assert.match(read("lib/heic.ts"), /const bytes = await file\.arrayBuffer\(\);/);
    assert.match(uploader, /const origen = await prepararFotoParaSubir\(file\);/);
    assert.match(uploader, /upload = await optimizeImageForUpload\(origen, preset, null\);/);
    assert.match(uploader, /const converted = await convertPhotoWithCanvas\(\{ background, fallbackName, file: origen, size \}\);/);
    assert.match(uploader, /canvas\.toBlob\(resolve, "image\/webp", 0\.74\)/);
    assert.match(uploader, /canvas\.width = size\.width;/);
    // Las medidas salen del preset y de `imageSizes`, para que el logo de la tienda y la foto
    // del producto no compartan tamano por accidente.
    assert.match(actions, /store_logo: \{ height: 512, width: 512 \},/);
    assert.match(actions, /store_product: \{ height: 600, width: 800 \}/);
    // Se sube lo que quedo en `upload`: el optimizado o el convertido, nunca el original.
    assert.match(uploader, /\.upload\(path, upload, \{/);
    // Y si el navegador no puede ni mostrarla, ahi si no hay nada que hacer: se avisa, con los
    // datos reales del archivo para poder diagnosticarlo.
    assert.match(uploader, /Probala de nuevo y, si vuelve a pasar, mandala por WhatsApp y subi la que te llega/);
    assert.match(uploader, /if \(!converted\) \{/);
  });

  it("se puede arreglar la foto sin borrar la publicacion", () => {
    // El producto que quedo sin foto no tenia como corregirse: habia que borrarlo y
    // cargarlo de nuevo, perdiendo el link y el texto.
    assert.match(actions, /export async function replaceStoreProductPhoto\(\{/);
    assert.match(actions, /\.update\(\{ photo_url: photoUrl \}\)\.eq\("id", productId\)/);
    assert.match(panel, /product\.photo_url \? "Cambiar foto" : "Agregar foto"/);
    assert.match(panel, /await replaceStoreProductPhoto\(\{ photo, productId: product\.id, userId \}\);/);
    assert.match(read("app/globals.css"), /\.store-products__actions label input\[type="file"\] \{ display: none; \}/);
  });

  it("sin foto la tarjeta se achica en vez de dejar un hueco", () => {
    assert.match(screen, /is-empty/);
    assert.match(read("app/globals.css"), /\.product-card__media\.is-empty \{/);
  });

  it("si la foto falla, el producto se publica igual", () => {
    // Caso real: el vendedor completo los tres pasos, la subida fallo porque el espacio
    // de fotos todavia no existia, y como el error cortaba antes del insert la tienda
    // quedo creada y el producto NO. El reporte fue "publique y no aparece".
    assert.match(actions, /let photoUrl: string \| null = null;/);
    assert.match(actions, /let photoError: string \| null = null;/);
    assert.match(actions, /photoError = error instanceof Error \? error\.message : "No se pudo subir la foto\.";/);
    assert.match(actions, /return \{ photoError \};/);
    // El insert tiene que estar FUERA del try de la subida.
    const uploadIndex = actions.indexOf("photoUrl = await uploadStorePhoto");
    const insertIndex = actions.indexOf('from("store_products").insert');
    assert.ok(uploadIndex > 0 && insertIndex > uploadIndex, "el insert quedo dentro del bloque de la foto");
  });

  it("el vendedor se entera de que quedo sin foto", () => {
    assert.match(read("components/store-products-panel.tsx"), /El producto se publico sin foto: \$\{photoError\}/);
    assert.match(register, /pero sin foto: \$\{photoError\}/);
  });

  it("avisa cuando la tienda esta publicada pero no tiene productos", () => {
    assert.match(screen, /const activeWithoutProducts = ownStores\.filter/);
    assert.match(screen, /Tu tienda ya está publicada, pero todavía no tiene productos/);
    assert.match(screen, /En la vitrina se muestran las tiendas y sus publicaciones\./);
    assert.match(screen, /initialOpen=\{forceProductForm\}/);
    assert.match(read("components/store-products-panel.tsx"), /const \[open, setOpen\] = useState\(initialOpen\);/);
  });
});

describe("tienda: los links que carga el usuario no pueden ejecutar codigo", () => {
  it("solo se aceptan http y https", () => {
    // El link lo escribe el vendedor y se dibuja en un href: sin este filtro,
    // `javascript:` es ejecucion de codigo en el telefono de cualquiera que abra la
    // vitrina. Es la prueba mas importante de este archivo.
    assert.match(stores, /export function safeExternalUrl/);
    assert.match(stores, /if \(url\.protocol !== "http:" && url\.protocol !== "https:"\) return null;/);
  });

  it("todo link del vendedor pasa por el filtro", () => {
    assert.match(stores, /const href = safeExternalUrl\(product\.product_url\);/);
    assert.match(stores, /const href = safeExternalUrl\(store\.mercadolibre_url\);/);
    assert.match(actions, /productUrl: safeExternalUrl\(String\(form\.get\("productUrl"\) \|\| ""\)\)/);
    assert.match(adminPanel, /const shopLink = safeExternalUrl\(store\.mercadolibre_url\);/);
  });

  it("el Instagram tambien pasa por el filtro", () => {
    assert.match(stores, /export function storeInstagramUrl/);
    assert.match(stores, /const direct = safeExternalUrl\(raw\);/);
  });
});

describe("tienda: fotos de producto", () => {
  it("existe el bucket y su politica por carpeta", () => {
    assert.match(migration, /values \('store-photos', 'store-photos', true\)/);
    assert.match(migration, /create policy "store photos are public"/);
    assert.match(migration, /\(storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text/);
  });

  it("la foto se optimiza antes de subir", () => {
    // Una foto de celular sin tocar son 4 MB, y el bucket gratis tiene 1 GB: sin
    // optimizar, veinte productos llenan el espacio.
    assert.match(read("lib/image-optimizer.ts"), /store_product: \{/);
    assert.match(read("lib/photo-upload.ts"), /optimizeImageForUpload\(origen, preset, null\)/);
    assert.match(actions, /preset: kind,/);
  });

  it("al borrar el producto se borra la foto", () => {
    assert.match(actions, /export function storePhotoPath/);
    assert.match(actions, /remove\(\[path\]\)/);
    // El archivo se borra DESPUES de la fila: si la fila no se pudo borrar, la foto no
    // se pierde.
    const order = actions.indexOf('delete().eq("id", product.id)') < actions.indexOf("remove([path])");
    assert.ok(order, "la foto se esta borrando antes que la fila");
  });
});

describe("tienda: aviso, reporte y baja", () => {
  it("el aviso de que Fulbito no vende esta en cada publicacion", () => {
    assert.match(stores, /export const storeDirectoryDisclaimer/);
    assert.match(stores, /export const storeCardDisclaimer/);
    assert.match(stores, /Fulbito no vende, no cobra y no entrega\./);
    assert.match(screen, /storeCardDisclaimer/);
    assert.match(screen, /store-directory-notice/);
    assert.match(register, /Declaro que los datos, el producto y la foto son reales y mios/);
  });

  it("las reglas estan a la vista, no solo adentro del checkbox", () => {
    // El riesgo mas concreto de una vitrina abierta son las replicas: el caso "Nike"
    // fue exactamente eso. La proteccion no es el aviso, es el registro de que el
    // vendedor lo sabia y acepto; y eso necesita poder leerse antes de aceptar.
    assert.match(register, /store-rules/);
    assert.match(register, /No se publican productos falsificados, copias ni replicas\./);
    assert.match(register, /No se publican productos prohibidos por la ley\./);
    assert.match(register, /La foto y el texto tienen que ser tuyos y mostrar el producto real\./);
    assert.match(register, /no\s*\n?\s*publico productos falsificados, copias ni productos prohibidos por la ley/);
    assert.match(read("app/globals.css"), /\.store-rules \{/);
  });

  it("existe la tabla de reportes con sus politicas", () => {
    assert.match(setupMigration, /create table if not exists public\.store_reports/);
    assert.match(setupMigration, /create policy "signed in users can report stores"/);
    assert.match(setupMigration, /reporter_id = \(select auth\.uid\(\)\)/);
    assert.match(setupMigration, /create policy "admins can manage store reports"/);
  });

  it("se puede reportar una publicacion desde la ficha", () => {
    assert.match(screen, /store-card__report/);
    assert.match(screen, /\.from\("store_reports"\)/);
    assert.match(screen, /reporter_id: userId/);
    assert.match(screen, /Entrá con tu cuenta de Google para reportar una publicación\./);
  });

  it("el reporte se guarda contra el vendedor, no contra el producto", () => {
    // Es el vendedor el que se suspende, y con el cae todo su catalogo.
    assert.match(screen, /onReport=\{\(\) => setReport\(\{ label: product\.title, storeId: product\.store_id \}\)\}/);
    assert.match(screen, /store_id: report\.storeId/);
  });

  it("el admin puede cerrar el reporte", () => {
    assert.match(adminPanel, /async function resolveReport/);
    assert.match(adminPanel, /Marcar resuelto/);
    assert.match(adminPage, /from\("store_reports"\)\.select\("\*"\)\.eq\("status", "open"\)/);
  });
});

describe("tienda: el vendedor lo publica Fulbito", () => {
  const actor = read("supabase/migrations/20260920120002_add_stores_actor.sql");

  it("el dueno no puede autopublicarse", () => {
    assert.match(actor, /create or replace function app_private\.protect_store_internal_fields\(\)/);
    assert.match(actor, /raise exception 'El estado de la tienda lo define Fulbito\.'/);
  });

  it("el alta del vendedor entra en revision", () => {
    assert.match(register, /status: "pending"/);
    assert.match(actor, /and status = 'pending'/);
  });

  it("suspender al vendedor esconde todo su catalogo", () => {
    // La politica publica exige que la tienda este activa: no hay que tocar una sola
    // fila de productos para darla de baja.
    assert.match(migration, /create policy "public can read live products"/);
    assert.match(migration, /where s\.id = store_id and s\.status = 'active'/);
  });

  it("un vendedor no puede moverse un producto al catalogo de otro", () => {
    assert.match(migration, /create policy "owners can update own products"/);
    const policy = migration.match(/create policy "owners can update own products"[\s\S]*?;\n/)?.[0] ?? "";
    assert.match(policy, /where s\.id = store_id and s\.owner_id = \(select auth\.uid\(\)\)/);
  });

  it("el admin ve los productos antes de habilitar al vendedor", () => {
    assert.match(adminPanel, /admin-store-products/);
    assert.match(adminPanel, /Todavia no publico ningun producto\./);
    assert.match(adminPanel, /SIN LINK: no se puede comprar/);
    assert.match(adminPanel, /async function setStatus/);
    assert.match(adminPanel, /El estado solo se cambia desde aca/);
  });
});

describe("tienda: entrada desde el inicio", () => {
  const cards = read("components/mode-card-grid.tsx");
  const boot = read("components/home-boot-shell.tsx");
  const loader = read("components/arena-experience-loader.tsx");
  const arena = read("components/arena-experience.tsx");
  const appPage = read("app/app/page.tsx");

  it("la tarjeta se llama Tiendas y navega", () => {
    // El nombre es corto a pedido de Fulbito. El subtitulo sigue el patron de las otras
    // cuatro tarjetas, que son acciones: aca la accion es comprar y vender.
    assert.doesNotMatch(cards, /stores: \{[^}]*soon: true/);
    assert.match(cards, /stores: \{ name: "Tiendas", hint: "Comprá y vendé"/);
    assert.doesNotMatch(cards, /Descuentos del barrio/);
  });

  it("no se le ofrece crear una segunda tienda a quien ya tiene una", () => {
    // Con la tienda creada, el asistente de alta invitaba a crear OTRA: quedaban dos
    // tiendas con el mismo titular y el panel administrando una sola (la primera).
    assert.match(screen, /\{userId && !ownStores\.length \? \(/);
    assert.match(screen, /<strong>\{ownStores\.length \? "Sumá otro producto" : "¿Tenés algo para vender\?"\}<\/strong>/);
    assert.match(screen, /<button onClick=\{ownStores\.length \? openProducts : openRegister\} type="button">/);
  });

  it("hay un boton para sumarse al final de la vitrina", () => {
    // Lo ve quien recorrio y no encontro lo suyo, que es el momento en que tiene
    // sentido ofrecerle publicar. Abre el alta y baja hasta el formulario.
    assert.match(screen, /Vendé desde Fulbito/);
    assert.match(screen, /className="store-sell-cta"/);
    assert.match(screen, /registerRef\.current\?\.scrollIntoView/);
    assert.match(read("app/globals.css"), /\.store-sell-cta \{/);
  });

  it("las dos portadas llevan a la seccion, pidiendo sesion", () => {
    // El destino no cambio (el servidor tiene que seguir aceptando `tab=stores`), pero ahora
    // se pasa por el camino con Google: la vitrina es para la comunidad con cuenta.
    assert.match(boot, /href: googleEntryHref\("player", "\/app\?start=stores&tab=stores", configured\)/);
    assert.match(loader, /onStartGoogleLogin\?\.\("\/app\?start=stores&tab=stores", "player"\)/);
  });

  it("se llega a la seccion desde adentro de la app, sin tarjeta en el cuerpo", () => {
    /*
      El inicio de la app y la portada previa al login son DOS pantallas distintas. Esta prueba existe
      porque una version anterior dejo la tarjeta solo en la portada: estando logueado, la seccion no se
      podia alcanzar desde ningun lado.

      CAMBIO DEL 07/10/2026, pedido por el dueño: "donde dice tiendas, compra y vendé, lo saquemos porque
      ya lo tenemos al boton en la barra superior". La tarjeta habia sido necesaria mientras la barra no
      tenia su boton; el intento de moverla habia fallado por meter un cuarto hijo en un grid de TRES
      columnas -la fila se partia en dos lineas en un telefono de 384 px, medido en el dispositivo-, y ese
      problema ya esta resuelto. Queda UNA entrada, la de la barra de arriba, que vive en el menu del
      usuario y por eso esta en todas las pantallas de adentro.

      Lo que la prueba cuida no cambio: que se llegue desde adentro.
    */
    assert.doesNotMatch(arena, /<ModeCardGrid/, "la tarjeta del inicio salio el 07/10/2026");
    assert.match(read("components/user-menu.tsx"), /<TopbarStoreAccess/, "el boton de la barra es la entrada");
  });

  it("la barra de abajo marca Inicio mientras se esta adentro", () => {
    assert.match(arena, /active=\{active === "stores" \? "home" : active\}/);
  });

  it("todas las tarjetas abren la seccion que prometen", () => {
    // `start` solo adelanta el arranque de la app; el que elige la pantalla es `tab`.
    for (const tab of ["venues", "professors"]) {
      assert.ok(boot.includes(`href: "/app?start=${tab}&tab=${tab}"`), `la portada del servidor no abre ${tab}`);
      assert.ok(loader.includes(`onOpenFullExperience?.("/app?start=${tab}&tab=${tab}")`), `la portada del arranque no abre ${tab}`);
    }
    // Tiendas promete la misma pantalla y ademas viaja al login: el `next` la trae de vuelta.
    assert.ok(boot.includes('googleEntryHref("player", "/app?start=stores&tab=stores", configured)'), "la portada del servidor no abre stores");
    assert.ok(loader.includes('onStartGoogleLogin?.("/app?start=stores&tab=stores", "player")'), "la portada del arranque no abre stores");
  });

  it("el arranque lee la pestaña del link que abre", () => {
    assert.match(loader, /const \[requestedTab, setRequestedTab\] = useState\(props\.initialTab \?\? ""\);/);
    /*
      Se mira el ELEMENTO, no el renglon exacto. Antes esto exigia que la pantalla se devolviera en una
      sola linea; envolverla para mostrar el aviso de la invitacion pendiente es un cambio legitimo, y
      atar la prueba a la forma exacta la ponia en rojo por algo que no tiene nada que ver con lo que
      custodia: que la pestaña que trae el link llegue a la app.
    */
    assert.match(loader, /<ArenaExperience[\s\S]{0,240}?initialTab=\{requestedTab \|\| props\.initialTab\}/);
  });

  it("el servidor acepta la pantalla y la barra no suma una septima pestaña", () => {
    assert.match(appPage, /const appTabs = new Set\(\[[^\]]*"stores"\]\)/);
    assert.match(arena, /type TabId = "home" \| "matches" \| "league" \| "squad" \| "venues" \| "professors" \| "stores";/);
    /* El tipo lleva `soloIcono?,` desde que Canchas y Profes van sin texto. La expresion acepta las
       dos formas a proposito: lo que este test cuida es CUANTAS pestañas hay y que "stores" no este
       entre ellas, no la forma exacta del tipo. */
    const tabbar =
      arena.match(/const tabs: Array<\{ id: TabId; label: string; icon: typeof Gamepad2;?[^}]*\}> = \[[\s\S]*?\];/)?.[0] ?? "";
    assert.ok(tabbar, "no se encontro la definicion de pestanas");
    assert.equal((tabbar.match(/\{ id: "/g) ?? []).length, 6);
    assert.doesNotMatch(tabbar, /id: "stores"/);
  });
});
