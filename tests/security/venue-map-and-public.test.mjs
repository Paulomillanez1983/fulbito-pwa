import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (path) => readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");

/**
 * Las prohibiciones de estas pruebas se aplican sobre CODIGO, no sobre comentarios.
 *
 * Y no es un detalle: el archivo del mapa EXPLICA el defecto que se arreglo —nombra las coordenadas
 * inventadas y el `index % 6`— precisamente para que nadie lo reintroduzca. Sin sacar los comentarios,
 * la prueba que existe para proteger ese arreglo lo denunciaria a el. Una prueba que no distingue el
 * codigo de la prosa obliga a no documentar, que es el peor intercambio posible.
 */
const sinComentarios = (fuente) =>
  fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

const codigoCanchas = sinComentarios(read("components/venue-map.tsx"));

/**
 * EL MAPA DE CANCHAS Y LA FICHA PUBLICA.
 *
 * El defecto que estas pruebas cierran, contado por el dueño del producto: "si se suscribe en dos o
 * tres canchas, no se va a poder porque tiene un puntero con grafico y no va a funcionar".
 *
 * Y era literal. El mapa tenia SEIS coordenadas de Buenos Aires escritas a mano y le asignaba una a
 * cada cancha sin ubicacion por turno (`index % 6`). Con dos o tres canchas sin coordenadas, todas
 * caian sobre los mismos puntos inventados: el mapa mostraba sedes donde no habia ninguna. Afirmar
 * una ubicacion falsa es peor que no mostrar nada.
 *
 * Encima estaba clavado —`dragPan`, `scrollZoom`, `touchZoomRotate`, `doubleClickZoom` y `keyboard`
 * en `false`— y el encuadre dependia de cual cancha venia primera en la lista (`points[0]`). Con el
 * mapa inmovil, la segunda y la tercera quedaban fuera de la vista sin forma de alcanzarlas.
 *
 * Estas pruebas son para que nada de eso pueda volver.
 */
const mapaCanchas = read("components/venue-map.tsx");
const pantallaCanchas = read("components/venues-screen.tsx");
const fichaCancha = read("app/v/[slug]/page.tsx");
const loaderCancha = read("lib/venue-public.ts");
const helpersCancha = read("lib/venues/public-venue.ts");
const botonCompartir = read("components/share-profile-button.tsx");

describe("El mapa de canchas no inventa ubicaciones", () => {
  it("no hay coordenadas escritas a mano ni reparto por indice", () => {
    /* La senal exacta del defecto: un arreglo de coordenadas y un reparto circular. Si alguien
       reintroduce un punto por defecto, esto lo tiene que frenar. */
    assert.doesNotMatch(
      codigoCanchas,
      /buenosAiresCoordinates|venueCoordinate\s*\(/,
      "volvieron las coordenadas inventadas: una cancha sin ubicacion se dibujaria donde no esta"
    );
    assert.doesNotMatch(
      codigoCanchas,
      /%\s*6|\bindex\s*%\s*\w+\.length/,
      "volvio el reparto de posiciones por indice, que apila canchas distintas en el mismo punto"
    );
  });

  it("solo se dibuja lo que tiene coordenadas reales, y lo que no se cuenta", () => {
    assert.match(mapaCanchas, /tieneUbicacion/, "no hay comprobacion de coordenadas reales");
    assert.match(
      mapaCanchas,
      /sinUbicar/,
      "las canchas sin ubicacion desaparecen en silencio en vez de avisarse"
    );
  });

  it("el respaldo sin mapa no finge un mapa", () => {
    /* El respaldo viejo distribuia las canchas en una grilla con porcentajes fijos: parecia un mapa
       y no lo era. Un respaldo honesto es una lista, no una geografia inventada. */
    assert.doesNotMatch(
      codigoCanchas,
      /--x.+--y/,
      "el respaldo volvio a colocar canchas en posiciones falsas con --x/--y"
    );
  });
});

describe("El mapa de canchas se puede usar", () => {
  it("no esta clavado: se puede arrastrar y hacer zoom", () => {
    for (const gesto of ["dragPan", "scrollZoom", "touchZoomRotate", "doubleClickZoom", "keyboard"]) {
      assert.doesNotMatch(
        codigoCanchas,
        new RegExp(`${gesto}:\\s*false`),
        `el mapa volvio a desactivar ${gesto}: con 2 o 3 canchas no se pueden alcanzar todas`
      );
    }
  });

  it("el encuadre sale de los datos, no del orden de la lista", () => {
    assert.match(mapaCanchas, /fitBounds/, "no encuadra el conjunto: depende de cual cancha venga primera");
    assert.match(mapaCanchas, /LngLatBounds/, "no arma los limites con todas las canchas");
  });

  it("agrupa los puntos en vez de dibujar una chinche por cancha", () => {
    /* Es lo que lo hace aguantar miles: unos pocos circulos en vez de miles de nodos. */
    assert.match(mapaCanchas, /cluster:\s*true/, "se perdio el agrupamiento nativo");
    assert.match(mapaCanchas, /getClusterExpansionZoom/, "tocar un grupo ya no lo abre");
  });
});

describe("Cada cancha tiene su ficha publica", () => {
  it("la ruta existe y solo muestra canchas verificadas", () => {
    assert.ok(existsSync(join(root, "app/v/[slug]/page.tsx")), "no existe /v/[slug]");
    assert.match(
      loaderCancha,
      /\.eq\("status",\s*"verified"\)/,
      "la ficha publica no filtra por verificada: una cancha en revision seria publica e indexable"
    );
  });

  it("la ficha NO recalcula lo que ya sabe el directorio", () => {
    /* Dos implementaciones de la misma regla se separan en cuanto alguien cambia una: el directorio
       y la ficha empezarian a decir cosas distintas de la misma cancha. */
    assert.match(
      loaderCancha,
      /from "@\/lib\/venues\/public-venue"/,
      "la ficha dejo de apoyarse en los helpers que ya usa el directorio"
    );
    for (const duplicado of [
      /export function whatsappDe/,
      /export function precioHoraDe/,
      /export function enlaceMapsDe/,
      /export function fotosDe/
    ]) {
      assert.doesNotMatch(
        loaderCancha,
        duplicado,
        "volvio a implementarse en la ficha un calculo que ya existe en lib/venues/public-venue.ts"
      );
    }
    assert.match(helpersCancha, /export function venuePriceSummary/, "los helpers de cancha desaparecieron");
  });

  it("el enlace compartido apunta a la carpeta correcta en cada ficha", () => {
    assert.match(botonCompartir, /basePath = "\/p"/, "el default dejo de ser /p: las fichas de profes se romperian");
    assert.match(fichaCancha, /basePath="\/v"/, "la ficha de cancha comparte una direccion equivocada");
  });

  it("se puede llegar a la ficha desde el directorio", () => {
    /* Una ficha publica que nadie puede alcanzar no existe. */
    assert.match(
      read("components/venues-marketplace.tsx"),
      /\/v\/\$\{venue\.slug\}/,
      "no hay ningun enlace del directorio a la ficha publica de la cancha"
    );
  });
});

describe("El directorio de canchas se puede filtrar", () => {
  it("el filtro se aplica tambien al mapa, no solo a la lista", () => {
    /* Si la lista se filtra y el mapa no, la misma pantalla dice dos cosas distintas. */
    assert.match(
      pantallaCanchas,
      /venuesFiltradas/,
      "no existe el conjunto filtrado"
    );
    assert.match(
      pantallaCanchas,
      /venues=\{venuesFiltradas\}/,
      "el mapa sigue mostrando todas las canchas mientras la lista muestra las filtradas"
    );
  });

  it("el estado vacio distingue 'no hay canchas' de 'el filtro no coincide'", () => {
    assert.match(
      pantallaCanchas,
      /Ninguna cancha coincide/,
      "sin filtros, no hay canchas y ningun resultado se ven igual: el usuario no sabe que le pasa"
    );
    assert.match(pantallaCanchas, /limpiarFiltros/, "no hay forma de salir del filtro de un toque");
  });
});

/**
 * ============================================================================
 * EL MAPA: LO QUE LO ROMPIA, Y LO QUE LO HACIA ILEGAL
 * ============================================================================
 *
 * Estas pruebas cierran dos defectos que estuvieron EN PRODUCCION al mismo tiempo, y ninguno de los
 * dos daba un error visible.
 *
 * DEFECTO A — EL MAPA NO MOSTRABA NINGUN PIN.
 *
 * El componente creaba el mapa y llamaba a `addSource` y `addLayer` inmediatamente. MapLibre NO lo
 * permite: la fuente y las capas se agregan cuando el estilo termino de cargar. Las llamadas fallaban,
 * el `catch` marcaba el mapa como caido y el usuario veia "El mapa no se pudo cargar" SOBRE UNAS
 * TESELAS QUE SI SE VEIAN — porque el mapa estaba; lo que no estaban eran los pines.
 *
 * DEFECTO B — EL BASEMAP VIOLABA LOS TERMINOS DEL PROVEEDOR.
 *
 * Consumia el estilo de CARTO sin clave de API y con la atribucion tapada, que son exactamente las dos
 * cosas que sus terminos prohiben. El mapa de profesores ya lo habia arreglado usando OpenFreeMap y
 * sirviendo el estilo desde `/api/map-style`, pero el arreglo quedo encerrado en su archivo: al
 * construir el mapa de canchas se copio el basemap viejo porque era el que estaba a mano.
 *
 * Por eso estas pruebas no miran un archivo: miran que la decision sea COMPARTIDA. Un arreglo guardado
 * en un solo archivo no arregla nada.
 */

/* `sinComentarios` ya esta definido arriba: se reusa para que las prohibiciones de este bloque miren
   CODIGO y no prosa, igual que en el resto del archivo. */
const leer = (ruta) => readFileSync(join(root, ruta), "utf8").replace(/\r\n/g, "\n");

const ARCHIVOS_CON_MAPA = [
  "components/venue-map.tsx",
  "components/professors-map.tsx",
  "components/location-picker.tsx",
  "components/arena-actions.tsx"
];

describe("Ningun mapa consume un basemap que sus terminos prohiben", () => {
  it("no queda ninguna referencia a CARTO en toda la app", () => {
    for (const archivo of ARCHIVOS_CON_MAPA) {
      assert.doesNotMatch(
        sinComentarios(leer(archivo)),
        /cartocdn/,
        `${archivo} consume el basemap de CARTO: sin clave de API y con la atribucion tapada, que son las dos cosas que sus terminos prohiben`
      );
    }
  });

  it("todos los mapas sacan el estilo del mismo lugar", () => {
    /* Si cada pantalla escribe su propia URL, la proxima que se agregue va a copiar la que encuentre:
       es exactamente asi como el mapa de canchas nacio con el basemap equivocado. */
    assert.match(
      leer("lib/map-base.ts"),
      /export const ESTILO_MAPA = "\/api\/map-style"/,
      "el estilo dejo de venir de la ruta propia"
    );
    for (const archivo of ARCHIVOS_CON_MAPA) {
      assert.match(
        sinComentarios(leer(archivo)),
        /from "@\/lib\/map-base"/,
        `${archivo} no toma el estilo del modulo compartido: va a terminar con uno propio`
      );
    }
  });

  it("la atribucion se mantiene: es la contraprestacion del mapa gratuito", () => {
    assert.match(
      leer("lib/map-base.ts"),
      /export const ATRIBUCION_MAPA = "OpenFreeMap/,
      "desaparecio el credito obligatorio de OpenFreeMap"
    );
    for (const archivo of ARCHIVOS_CON_MAPA) {
      assert.match(
        sinComentarios(leer(archivo)),
        /customAttribution: ATRIBUCION_MAPA/,
        `${archivo} no muestra la atribucion obligatoria`
      );
    }
  });

  it("la hoja de estilos de MapLibre esta importada en los mapas", () => {
    /* Sin ella la atribucion se dibuja como un parrafo enorme tapando las calles: parece un error de
       la app y ademas rompe el requisito de que el credito sea legible sin molestar. */
    for (const archivo of ["components/venue-map.tsx", "components/professors-map.tsx"]) {
      assert.match(
        leer(archivo),
        /import "maplibre-gl\/dist\/maplibre-gl\.css"/,
        `${archivo} no importa la hoja de estilos de MapLibre`
      );
    }
  });
});

describe("El mapa de canchas carga sus capas cuando corresponde", () => {
  it("la fuente y las capas se agregan DENTRO de `load`, no antes", () => {
    /* MapLibre rechaza `addSource` y `addLayer` antes de que el estilo termine de cargar. Se comprueba
       por posicion: si `addSource` aparece antes de `map.on("load"`, vuelve el defecto. */
    const codigo = sinComentarios(leer("components/venue-map.tsx"));
    const posicionLoad = codigo.indexOf('map.on("load"');
    const posicionFuente = codigo.indexOf("addSource");
    assert.ok(posicionLoad >= 0, "no hay manejador de `load` en el mapa de canchas");
    assert.ok(posicionFuente >= 0, "el mapa de canchas no agrega ninguna fuente");
    assert.ok(
      posicionFuente > posicionLoad,
      "la fuente se agrega ANTES de que el estilo cargue: MapLibre la rechaza y el mapa queda sin pines"
    );
  });

  it("el mapa no se reconstruye en cada render", () => {
    /* El efecto de montaje no puede depender de identidades de objeto ni de la funcion de seleccion:
       esas cambian en cada render y el mapa se destruia y volvia a crear todo el tiempo. */
    const codigo = sinComentarios(leer("components/venue-map.tsx"));
    assert.match(
      codigo,
      /selectRef/,
      "el callback de seleccion volvio a ser dependencia del efecto: el mapa se reconstruye en cada render"
    );
    assert.match(
      codigo,
      /clavePuntos/,
      "no hay una clave estable de los puntos: el efecto se dispara aunque los datos no cambien"
    );
  });

  it("las tipografias son las que el estilo trae", () => {
    /* Si se pide una fuente que el estilo no tiene, MapLibre no dibuja el texto y NO avisa: el mapa
       queda con circulos vacios. Se ve bien y no dice nada. */
    assert.match(
      sinComentarios(leer("components/venue-map.tsx")),
      /"text-font": FUENTE_MAPA_FUERTE/,
      "el mapa de canchas volvio a pedir una tipografia que el estilo no trae"
    );
    assert.match(
      leer("lib/map-base.ts"),
      /export const FUENTE_MAPA_FUERTE = \["Noto Sans Bold"\]/,
      "cambiaron las tipografias del estilo sin revisar el mapa"
    );
  });
});

/**
 * ============================================================================
 * "SE VE VACIA": EL ERROR QUE YA HABIA PASADO Y VOLVIO A PASAR
 * ============================================================================
 *
 * El proyecto usa DOS hojas de estilo a proposito: el layout raiz carga solo `critical.css` —lo minimo
 * para que la portada no parpadee— y el diseño completo vive en `globals.css`, que cada rama importa en
 * su PROPIO `layout.tsx`. Asi lo hacen `/app`, `/p/[slug]`, `/t/[slug]`, `/f/[code]` y `/i/[code]`.
 *
 * La ficha del profe nacio sin ese archivo y quedo rota: su propio comentario lo cuenta con estas
 * palabras — *"se veia rota, en el preview y en el telefono. Costo verlo porque el HTML traia todo el
 * contenido correcto: faltaba el estilo, no los datos"*.
 *
 * La ficha de cancha nacio sin ese archivo TAMBIEN, y el sintoma fue el mismo en el telefono: la barra
 * de arriba y el boton de compartir salian bien —son elementos simples— y todo lo demas quedaba en
 * blanco. Una pantalla vacia con un encabezado.
 *
 * Por eso esta prueba no mira la ficha: mira TODAS las ramas publicas. Es la clase de error que no se
 * arregla arreglando una pantalla, porque la proxima rama que se agregue va a repetirlo.
 */
describe("Cada rama publica carga la hoja de estilos completa", () => {
  /**
   * Las rutas van EXPLICITAS y no con un patron generico, a proposito.
   *
   * La convencion del proyecto no es pareja: `/p` y `/v` ponen el layout en la raiz de la rama, y
   * `/t`, `/f` e `/i` lo ponen un nivel mas adentro, junto a la pagina. Un patron que acepte las dos
   * formas pasaria tambien cuando NO hay ningun layout, que es justo lo que hay que detectar: una
   * prueba que no puede fallar no sirve. Si se agrega una rama publica nueva, se suma aca.
   */
  const RAMAS_PUBLICAS = [
    { nombre: "/p (ficha de profesor, club, escuela, federacion)", layout: join("app", "p", "layout.tsx") },
    { nombre: "/v (ficha de cancha)", layout: join("app", "v", "layout.tsx") },
    { nombre: "/t (ficha de torneo)", layout: join("app", "t", "[slug]", "layout.tsx") },
    { nombre: "/f (amistoso)", layout: join("app", "f", "[code]", "layout.tsx") },
    { nombre: "/i (invitacion)", layout: join("app", "i", "[code]", "layout.tsx") }
  ];

  it("todas las ramas publicas tienen su layout.tsx con globals.css", () => {
    for (const { nombre, layout } of RAMAS_PUBLICAS) {
      assert.ok(
        existsSync(join(root, layout)),
        `${nombre} no tiene ${layout}: sin el, la rama solo carga critical.css y se ve vacia en el telefono aunque el HTML traiga todo el contenido correcto`
      );
      assert.match(
        readFileSync(join(root, layout), "utf8").replace(/\r\n/g, "\n"),
        /import "\.\.(\/\.\.)?\/globals\.css";/,
        `${layout} no importa globals.css: es exactamente el defecto que dejo la ficha en blanco`
      );
    }
  });

  it("la hoja completa NO se importa desde el layout raiz", () => {
    /* Si se metiera en el layout raiz, la cargaria TODA la app: se arreglaria una pantalla tocando
       todas. Es la razon por la que este proyecto tiene dos hojas, y conviene no revertirla sin querer. */
    assert.doesNotMatch(
      readFileSync(join(root, "app", "layout.tsx"), "utf8").replace(/\r\n/g, "\n"),
      /import "\.\/globals\.css";/,
      "el layout raiz empezo a cargar globals.css: ahora la carga toda la app, incluida la portada"
    );
  });
});

/**
 * ============================================================================
 * "0 SEDES" CON CUATRO CANCHAS CARGADAS
 * ============================================================================
 *
 * Este es el defecto que el dueño reporto como "no veo los cambios", y la causa NO estaba donde
 * parecia. Se buscó en el mapa (que si tenia un defecto propio, ya arreglado), en la cache del service
 * worker (que resultó estar impecable) y en los permisos de la base (que permiten leer todo).
 *
 * La causa estaba en la capa de datos: para un usuario con sesion, el directorio filtraba las canchas
 * por dueño. MEDIDO EN PRODUCCION: de 4 canchas, 3 no tienen dueño —incluida la unica VERIFICADA— y
 * la cuarta es de otra cuenta y esta a 700 km. Total: 0.
 *
 * Una cancha sin dueño es una sede cargada por el equipo o sembrada como contenido inicial, y es
 * justamente la que el directorio existe para mostrar. El filtro confundia "canchas mias" con
 * "directorio".
 */
describe("El directorio de canchas no esconde sedes por no tener dueño", () => {
  it("no hay filtro por dueño sobre las canchas que ve un usuario con sesion", () => {
    assert.doesNotMatch(
      sinComentarios(leer("lib/arena-data.ts")),
      /venues = rawVenues\.filter\(\(venue\) => Boolean\(venue\.owner_id\)/,
      "volvio el filtro por dueño: una sede sin dueño desaparece del directorio y la pestaña Canchas queda en cero"
    );
  });

  it("el filtro de 'mis canchas' sigue existiendo donde corresponde", () => {
    /* La distincion importa: quitar el filtro de la capa de datos NO quiere decir dejar de acotar las
       vistas propias. Si esto desaparece, "mis canchas" empezaria a mostrar las de todo el mundo. */
    assert.match(
      leer("components/venues-screen.tsx"),
      /ownedVenueCount[\s\S]{0,160}?venue\.owner_id === ownerId/,
      "desaparecio el filtro de 'mis canchas': ahora mostraria las sedes de todos"
    );
  });
});

/**
 * ============================================================================
 * LA CAPA MODERNA TIENE QUE LLEGAR A TODAS LAS RUTAS
 * ============================================================================
 *
 * `app/ui-modern.css` unifica lo que TODAS las pantallas comparten: radios, bordes, foco, movimiento,
 * tipografia y campos. Se aplica por ORDEN DE CASCADA —va importada despues de `globals.css` en cada
 * layout— porque el proyecto no usa `@layer` (ver el comentario de `venue-ui.css` para por que).
 *
 * Y ahi esta el riesgo: si una ruta nueva importa `globals.css` y se olvida de `ui-modern.css`, esa
 * pantalla queda con el diseño viejo y NINGUN error lo dice. Es la misma clase de defecto que dejo la
 * ficha de cancha en blanco por faltarle el layout: el marcado esta bien y falta una hoja.
 *
 * Por eso la prueba no revisa una ruta: revisa TODAS las que importan `globals.css`.
 */
describe("Todas las rutas que cargan los estilos reciben la capa moderna", () => {
  it("cada layout que importa globals.css importa tambien ui-modern.css", () => {
    const layouts = [];
    const recorrer = (dir) => {
      for (const entrada of readdirSync(join(root, dir), { withFileTypes: true })) {
        if (!entrada.isDirectory()) continue;
        if (entrada.name === "node_modules" || entrada.name.startsWith(".")) continue;
        const rel = join(dir, entrada.name);
        if (existsSync(join(root, rel, "layout.tsx"))) layouts.push(join(rel, "layout.tsx"));
        recorrer(rel);
      }
    };
    recorrer("app");

    assert.ok(layouts.length >= 10, `se esperaban varios layouts y se encontraron ${layouts.length}`);

    for (const ruta of layouts) {
      const fuente = readFileSync(join(root, ruta), "utf8").replace(/\r\n/g, "\n");
      // Solo aplica a los layouts que de verdad cargan la hoja completa: los que solo la nombran en un
      // comentario heredan los estilos del layout raiz y no tienen que importarla.
      if (!/^import "\.\.?(\/\.\.)?\/globals\.css";/m.test(fuente)) continue;
      assert.match(
        fuente,
        /^import "\.\.?(\/\.\.)?\/ui-modern\.css";/m,
        `${ruta} importa globals.css pero no ui-modern.css: esa ruta se queda con el diseño viejo y nada lo avisa`
      );
    }
  });
});
