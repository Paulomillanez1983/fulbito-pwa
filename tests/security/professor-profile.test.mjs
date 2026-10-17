import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

/** Lee un archivo del repo siempre con fin de linea LF: sin esto el veredicto depende del sistema. */
function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

describe("perfil del profesor: la foto", () => {
  const screen = read("components/professors-screen.tsx");
  const actions = read("components/professor-actions.ts");
  const lib = read("lib/professors.ts");
  const optimizer = read("lib/image-optimizer.ts");
  const css = read("app/globals.css");

  it("la tarjeta muestra la foto y, si no hay, las iniciales", () => {
    // Antes todas las tarjetas tenian el mismo icono violeta: no habia forma de reconocer a
    // nadie de un vistazo en el directorio.
    assert.match(screen, /const photo = professorPhotoUrl\(professor\);/);
    assert.match(screen, /style=\{photo \? photoLayer\(photo\) : undefined\}/);
    assert.match(screen, /photo \? <img alt="" loading="lazy" src=\{photo\} \/> : professorInitials\(professor\.name\)/);
    assert.match(lib, /export function professorInitials\(name: string\) \{/);
  });

  it("la foto se GUARDA entera, y en la lista se recorta a un circulo", () => {
    // AL GUARDAR NO SE RECORTA NADA, y ese criterio no cambio: se normaliza con `contain` para que
    // la foto quede completa en el archivo, igual que en la tienda. Recortar al centro al guardar
    // dejaria afuera lo que la persona quiso mostrar, y eso despues no se recupera.
    // El bloque del preset lleva su explicacion larga adentro: el margen tiene que ser suficiente
    // para que el comentario no rompa la prueba.
    assert.match(optimizer, /professor_photo: \{[\s\S]{0,900}fit: "contain",\s*\n\s*background: "#0b1019",\s*\n\s*fallbackName: "profe"/);

    // LO QUE SI CAMBIO ES DONDE SE MUESTRA ENTERA, y hay que saber por que para no deshacerlo.
    // Antes la tarjeta del directorio la mostraba completa, a 338x254 px: media pantalla por profe,
    // una fila y media por pantalla. Medido en el telefono, con 100 fichas eso es una pared de
    // posters. En una fila de lista la cara va en un circulo de 54 px —que es como se lee una cara
    // en una lista— y a ese tamano el recorte no pierde nada que se note. El tratamiento de fondo
    // difuminado se fue con la tarjeta; sobrevive en la fila del mapa, que sigue leyendo `--photo`.
    assert.match(css, /\.professor-row__foto \{[\s\S]{0,400}border-radius: 50%;/);
    assert.match(css, /\.professor-row__foto img \{[\s\S]{0,140}object-fit: cover;/);

    // Y la lista tiene que seguir siendo una LISTA: una sola columna y filas parejas. Si vuelve la
    // grilla de anchos variables, se pierde lo unico que hace comparable una fila con otra.
    assert.match(css, /\.professor-grid \{[\s\S]{0,140}grid-template-columns: 1fr;/);
  });

  it("la subida usa el mismo camino que la tienda", () => {
    // La logica de subir (optimizar, plan B con canvas, errores traducidos) vive en un solo
    // archivo: con dos copias, un arreglo quedaba en una sola de las dos.
    assert.match(actions, /import \{ photoPathInBucket, uploadPhoto \} from "@\/lib\/photo-upload";/);
    assert.match(actions, /preset: "professor_photo"/);
    // Bucket publico con politicas por dueno: sube, reemplaza y borra lo suyo sin un bucket nuevo.
    assert.match(actions, /export const professorPhotoBucket = "player-photos";/);
    assert.match(actions, /folder: `profesores\/\$\{userId\}`/);
  });

  it("la foto se puede cambiar y tambien sacar", () => {
    const panel = read("components/professor-profile-panel.tsx");
    assert.match(panel, /export async function removeProfessorPhoto|import \{[\s\S]{0,400}removeProfessorPhoto/);
    assert.match(actions, /export async function removeProfessorPhoto\(professor: \{ id: string; photo_url: string \| null \}\)/);
    // Sacar la foto no puede dejar el archivo colgado en el bucket.
    assert.match(actions, /const path = photoPathInBucket\(professor\.photo_url, professorPhotoBucket\);\s*\n\s*if \(path\) await supabase\.storage\.from\(professorPhotoBucket\)\.remove\(\[path\]\);/);
  });

  it("la foto no puede tumbar el alta ni la edicion", () => {
    // El caso real con la tienda: la subida fallaba y el producto no se publicaba. Ahora el
    // perfil se guarda igual y se avisa por que fallo la foto.
    assert.match(screen, /warning = photoFailure instanceof Error/);
    assert.match(screen, /La foto no subió: \{photoWarning\}/);
    assert.match(actions, /photoError = error instanceof Error \? error\.message : "No se pudo subir la foto\.";/);
  });
});

describe("perfil del profesor: el mapa", () => {
  const map = read("components/professors-map.tsx");
  const screen = read("components/professors-screen.tsx");
  const lib = read("lib/professors.ts");
  const css = read("app/globals.css");
  const icon = read("lib/professor-icon.ts");

  /*
   * ESTOS TRES TESTS SE REESCRIBIERON, Y CONVIENE SABER POR QUE PARA NO DESHACERLO.
   *
   * Afirmaban cosas del mapa VIEJO: un marcador armado con `document.createElement` por cada profe,
   * con el birrete dibujado a mano adentro del componente. Ese mapa aguantaba 300 puntos; con 3.000
   * se caia. Cuando se paso a MapLibre con puntos agrupados —que es lo que permite mostrar miles—,
   * los marcadores de DOM desaparecieron y los tres tests quedaron en rojo.
   *
   * Lo que NO se cayo es lo que los tests cuidaban: el icono sigue siendo el birrete y sigue
   * saliendo de un solo lugar, la foto sigue apareciendo en la ficha del mapa, y al mapa siguen
   * llegando solo los publicados y con ubicacion. Se reescribieron apuntando a donde vive cada cosa
   * hoy. Si algun dia vuelven a rojo, hay que mirar el codigo antes de tocar el test.
   */
  it("el icono de profe es un birrete, y sale de un solo lugar", () => {
    // El alta prometia "aparecer en el mapa" y ese mapa no existia. Ahora existe, y el marcador se
    // lee como "profe": en el mismo barrio hay sedes (gota dorada) y profesores.
    //
    // El dibujo vivia adentro del mapa. Ahora vive en `lib/professor-icon.ts` porque lo usan cuatro
    // pantallas (la pestaña Profes, el mapa, la franja del directorio y la tarjeta de captacion):
    // si cada una lo dibujara por su cuenta, el dia que cambie quedan cuatro dibujos distintos.
    assert.match(icon, /export const PROFESSOR_ICON_SVG/);
    assert.match(icon, /M21\.42 10\.922a1 1 0 0 0-\.019-1\.838L12\.83 5\.18/);
    assert.match(map, /import \{ PROFESSOR_ICON_SVG \} from "@\/lib\/professor-icon";/);
    assert.match(css, /\.professor-map-marker__cap \{[\s\S]{0,300}color: var\(--gold\);/);
    assert.match(css, /\.professor-map-marker \{[\s\S]{0,300}border-radius: 50%;/);
    // Y sigue dibujandose con capas del mapa y no con un nodo del DOM por profe: es la diferencia
    // entre 300 y miles de puntos.
    assert.match(map, /cluster: true/);
    assert.match(map, /id: "profes-punto"/);
  });

  it("la foto del profe aparece en la ficha del mapa", () => {
    // En el chinche no entra: con miles de puntos, una foto por marcador es justo lo que hacia
    // lento al mapa viejo. Pero la ficha que se abre al tocar el chinche SI la muestra, porque es
    // lo primero que mira quien busca.
    //
    // La foto viaja en la propiedad `p` de CADA punto hasta el telefono. Este test existe porque
    // esa promesa ya se rompio una vez: el comentario decia que la foto volvia en la ficha y la
    // propiedad se mandaba... para que no la dibujara nadie.
    assert.match(map, /p: professorPhotoUrl\(point\.professor\) \?\? ""/);
    assert.match(map, /const foto = String\(props\.p \?\? ""\);/);
    assert.match(map, /imagen\.src = foto;/);
    assert.match(css, /\.professor-map-popup__foto img \{[\s\S]{0,80}object-fit: cover;/);
  });

  it("solo se dibujan los publicados y con ubicacion", () => {
    // El que no marco donde da clases aparece en el directorio pero no tiene punto que dibujar.
    assert.match(lib, /export function professorsWithLocation<T extends Pick<PublicProfessor, "latitude" \| "longitude">>\(professors: T\[\]\) \{/);
    assert.match(lib, /typeof professor\.latitude === "number" && typeof professor\.longitude === "number"/);
    // El mapa solo dibuja esa lista: si el filtro se saltea, alguien sin ubicacion aparece en el
    // medio del mapa en el punto (0, 0) o no aparece y nadie se entera.
    assert.match(map, /professorsWithLocation\(professors\)/);
    // Y la pantalla le pasa la lista ya buscada y filtrada: el mapa y el directorio hablan de la
    // misma gente, no de dos conjuntos distintos.
    //
    // ESTE COMENTARIO DECIA ESO Y LA AFIRMACION DE ABAJO LO CONTRADECIA. Pasaba la lista del mapa
    // sin los filtros de la pantalla, asi que el mapa dibujaba gente que el directorio acababa de
    // esconder —y el encabezado del mapa contaba otra cosa que el de la lista—. Ahora el mapa
    // recibe `profesDelMapa`, que es la lista del mapa pasada por los mismos filtros.
    assert.match(screen, /<ProfessorsMap\s*professors=\{profesDelMapa\}/);
    assert.match(screen, /const profesDelMapa = useMemo\(\s*\(\) => \(profesEnZona \?\? professors\)\.filter\(pasaLosFiltros\)/);
  });

  it("no arrastra maplibre al bundle inicial", () => {
    assert.match(map, /await import\("maplibre-gl"\)/);
    assert.match(screen, /const ProfessorsMap = dynamic\(\(\) => import\("@\/components\/professors-map"\)/);
    assert.match(screen, /ssr: false/);
  });
});

describe("la placa se baja con el nombre que corresponde al contenido", () => {
  const screen = read("components/professors-screen.tsx");

  it("el archivo baja con la extension correcta y no en una pestana", () => {
    // Tenia el atributo `download`: en Android eso manda el archivo a la carpeta de descargas SIN
    // mostrar nada —sin vista previa, sin confirmacion, sin progreso—. El usuario lo describio exacto
    // ("se descarga, pero cuando presiono, abre nada") y desde adentro de la app es imposible saber
    // si funciono o si el boton esta roto. Es el fallo silencioso de siempre.
    //
    // Abriendola en una pestana, la placa SE VE, y desde ahi la guarda o la comparte al estado, que
    // es el paso que de verdad quiere hacer: para compartir a un estado hay que ver lo que se comparte.
    const enlace = screen.match(/className="professors-publicidad__placa"[\s\S]{0,240}?>/)?.[0] ?? "";
    assert.ok(enlace, "no se encontro el enlace de la placa");
    // Y EL NOMBRE DEL ARCHIVO TIENE QUE COINCIDIR CON EL CONTENIDO: ese era el error de verdad.
    // El enlace lo guardaba como `.png` mientras la ruta devuelve `image/jpeg`. Android lo baja
    // con el nombre equivocado y despues la galeria no puede abrirlo — el usuario lo conto como
    // "la descargo, pero me da error la descarga". El error estaba al ABRIR, no al bajar.
    assert.match(enlace, /download=/, "tiene que bajar");
    assert.match(enlace, /\.jpg/, "el nombre tiene que decir .jpg");
    assert.doesNotMatch(enlace, /\.png/, "el contenido es JPEG: llamarlo .png lo vuelve ilegible");
    // Y no abre una pestana: el usuario lo quiere bajado, porque lo comparte desde el estado.
    assert.doesNotMatch(enlace, /target="_blank"/);
    assert.match(screen, /Descargar mi placa/);
  });
});

describe("el alta no le pide anotarse a quien ya esta anotado", () => {
  const screen = read("components/professors-screen.tsx");

  it("el cartel de alta dice lo que corresponde segun quien lo ve", () => {
    // La misma tarjeta se usa en dos situaciones opuestas: el que NO tiene ficha y viene a anotarse,
    // y el que YA tiene su ficha de profe y suma un club. Con el texto fijo, al segundo le aparecia
    // "Anotate como profesor" y los tres pasos del alta — explicarle como hacer algo que ya hizo. El
    // usuario lo reporto como sobrante.
    assert.match(screen, /titulo = "Anotate como profesor"/, "el alta publica tiene que conservar su texto");
    assert.match(screen, /accion\?: string;/);
    assert.match(screen, /pasos\?: boolean;/);
    // La seccion del que ya tiene ficha pide su propio texto y esconde los pasos.
    assert.match(screen, /titulo="¿Tenés club, escuela o federación\?"/);
    assert.match(screen, /accion="Sumar"/);
    assert.match(screen, /pasos=\{false\}/);
    // Y no repite la pregunta con una cabecera propia arriba del cartel: se dice una sola vez.
    assert.doesNotMatch(screen, /professors-teach"[\s\S]{0,120}<header>/);
  });
});

describe("Canchas y Profes en la barra: solo icono, con color propio", () => {
  const nav = read("components/game-navigation.tsx");
  const experience = read("components/arena-experience.tsx");
  const css = read("app/globals.css");

  it("las dos pestañas van sin texto y el nombre no se pierde", () => {
    // Son las dos que hay que reconocer de un vistazo. Sacandoles el texto el icono crece y el color
    // hace el trabajo. El `label` se conserva como nombre accesible: sin el, la barra seria seis
    // botones sin nombre para un lector de pantalla.
    assert.match(nav, /soloIcono\?: boolean;/);
    assert.match(nav, /aria-label=\{item\.soloIcono \? item\.label : undefined\}/);
    assert.match(nav, /item\.soloIcono \? null : <span>\{item\.label\}<\/span>/);
    assert.match(experience, /id: "venues", label: "Canchas", icon: MapPinned \}/, "Canchas conserva su texto");
    // Y va pegada a Profes, al lado derecho de Equipo: las dos que tienen color propio quedan juntas.
    assert.match(experience, /id: "squad", label: "Equipo", icon: Shield \},\s*\n\s*\{ id: "venues"/);
    assert.match(experience, /id: "professors", label: "Profes", icon: GraduationCap, soloIcono: true/);
    // Las otras cuatro conservan su etiqueta.
    assert.doesNotMatch(experience, /label: "Inicio", icon: Gamepad2, soloIcono/);
  });

  it("el color esta SIEMPRE, apagado o encendido, no solo al elegir", () => {
    // Esto es lo que el usuario pidio con la palabra "siempre", y era justo lo que no pasaba: la
    // identidad verde de Canchas y la violeta de Profes solo aparecian con la pestaña elegida, y ahi
    // encima las tapaba el dorado de la activa. En la practica las dos se veian grises, iguales a las
    // otras cuatro: el color existia en el archivo y no llegaba a verse nunca.
    // La regla de Canchas NO puede exigir `is-solo-icono`: esa pestaña conserva su texto, y si el
    // color dependiera de ir sin texto, se quedaria sin verde.
    assert.match(css, /\.game-tabbar button\.is-venue-tab svg \{[\s\S]{0,80}color: #7ff0ad;/);
    // EL TAMANO DEL ICONO VA EN EL CSS, NO EN EL COMPONENTE. `size={30}` en el JSX no alcanza: hay
    // una regla `.game-tabbar svg` que fija el tamano y le gana, porque el atributo del elemento no
    // compite con una declaracion de hoja de estilo. Se descubrio midiendo: el icono seguia en 18 px
    // con el cambio ya hecho en el componente — parecia hecho y no se veia.
    assert.match(css, /\.game-tabbar button\.is-solo-icono svg \{[\s\S]{0,140}width: 30px;[\s\S]{0,40}height: 30px;/);
    assert.match(css, /\.game-tabbar button\.is-professors-tab svg \{[\s\S]{0,80}color: #c3aeff;/);
    // Y la elegida se enciende con SU color, no con el dorado de las otras cuatro: asi el color dice
    // cual es la pestaña y la intensidad dice donde estas parado.
    assert.match(css, /\.game-tabbar button\.is-venue-tab\.is-active \{/);
    assert.match(css, /\.game-tabbar button\.is-professors-tab\.is-active \{/);
    // Estas reglas van DESPUES de la que apaga las identidades cuando no estan activas: tienen la
    // misma especificidad, asi que gana la ultima y el orden es parte del arreglo.
    const apaga = css.indexOf(".game-tabbar button.is-venue-tab:not(.is-active)");
    const enciende = css.indexOf(".game-tabbar button.is-venue-tab {");
    assert.ok(apaga > 0 && enciende > apaga, "las reglas nuevas tienen que ir despues de las que apagan");

    // Y LA CLASE DE IDENTIDAD SE PONE SIEMPRE, QUE ERA LA OTRA MITAD DEL PROBLEMA.
    // Estaba con `&& active === item.id`: apagada la pestaña no tenia la clase, asi que el color no se
    // aplicaba; y encendida si la tenia, pero ahi el dorado de la activa le ganaba. Dos caminos, los
    // dos cerrados: el color existia en el archivo y era inalcanzable. Encontrado midiendo la barra en
    // produccion — la pestaña sin texto salia con el color gris del texto y no con el suyo.
    assert.match(experience, /item\.id === "venues" \? "is-venue-tab" : item\.id === "professors" \? "is-professors-tab" : ""/);
    assert.doesNotMatch(experience, /item\.id === "venues" && active === item\.id/, "la clase volvio a depender de estar activa");
  });
});

describe("el mapa: varios en la misma direccion no quedan encerrados", () => {
  const map = read("components/professors-map.tsx");
  const css = read("app/globals.css");

  it("si el grupo esta todo en el mismo lugar, se abre la lista en vez de acercar", () => {
    // El usuario lo reporto exacto: "aparece un numero 3... y si los dos estan en la misma ubicacion
    // es como que no funciona porque no abre". El algoritmo agrupa por cercania, y si los puntos
    // estan en la MISMA coordenada no hay distancia que los separe: acercar no los parte nunca y el
    // segundo profe queda inalcanzable. Acercar era un callejon sin salida disfrazado de solucion.
    assert.match(map, /const hojas = await fuente\.getClusterLeaves\(Number\(grupo\), 25, 0\);/);
    assert.match(map, /const mismoLugar =/);
    // LA DISTANCIA SE MIDE EN METROS, NO EN GRADOS. Los datos reales tienen dos fichas a 13 metros
    // una de la otra —comparten la casa— y a esa distancia tampoco hay zoom que las separe. Con una
    // tolerancia de centimetros (1e-6 grados) esta salida no se activaba nunca: el arreglo parecia
    // hecho y su caso seguia roto. Se descubrio mirando los datos antes de darlo por bueno.
    assert.match(map, /const RADIO_MISMO_LUGAR_METROS = 40;/);
    assert.match(map, /metrosEntre\(punto, coordenadas\) <= RADIO_MISMO_LUGAR_METROS/);
    assert.match(map, /if \(mismoLugar\) \{/);
    // Y la salida son enlaces a cada ficha: es donde estan los datos y el WhatsApp de cada uno.
    assert.match(map, /professor-map-popup__hoja/);
    // EL POPUP SE ABRE HACIA ARRIBA. Verificado con toques reales en el telefono: abriendo hacia
    // abajo quedaba cortado por el borde del mapa, con los nombres fuera de la vista y la
    // atribucion de OpenStreetMap encima. El popup estaba completo en el DOM —o sea que ninguna
    // medicion lo habria delatado— y sin embargo no se podia leer. Se vio mirando el aparato.
    assert.match(map, /anchor: "bottom", closeButton: true, maxWidth: "260px", offset: 16/);
    assert.match(map, /\/p\/\$\{slug\}/);
    // El slug tiene que viajar en los datos: sin el no se puede enlazar a la ficha desde el mapa.
    assert.match(map, /s: point\.professor\.slug \?\? ""/);
    // Y el acercamiento sigue existiendo para los grupos que SI se pueden separar.
    assert.match(map, /getClusterExpansionZoom\(Number\(grupo\)\)/);
    // Las filas de la lista tienen estilo propio, un escalon arriba del enlace suelto del popup.
    assert.match(css, /\.professor-map-popup a\.professor-map-popup__hoja \{/);
  });
});

describe("la placa encuadra la cara, no la foto que le toque", () => {
  const assets = read("lib/og-assets.tsx");
  const tarjeta = read("app/p/[slug]/opengraph-image.tsx");

  it("la placa le pasa al recorte la geometria del panel", () => {
    // El usuario comparo dos fichas: la de Paulo se veia como retrato y la de Maximo mostraba el
    // cuarto con la cara chica. Medido: las dos fotos estan normalizadas a 512x512, o sea que el
    // recorte automatico era identico — la placa heredaba el encuadre que traia la foto. Pasando la
    // geometria, la foto llega ya encuadrada y todas las placas se ven parecidas.
    assert.match(tarjeta, /fotoComoDataUrl\(profesor \? professorPhotoUrl\(profesor\) : null, \{ ancho: 560, alto: 630 \}\)/);
    assert.match(assets, /export async function fotoComoDataUrl\(/);
    assert.match(assets, /recorte\?: \{ ancho: number; alto: number; acercar\?: number \}/);
  });

  it("el recorte esta anclado al techo, que es lo que lo vuelve seguro", () => {
    // Se probaron 1,15 / 1,25 / 1,30 / 1,35 sobre las dos fotos reales. Centrado, con 1,30 la cabeza
    // de Paulo se cortaba. Anclado al techo y con 1,25, las dos quedan bien: la ventana arranca en el
    // borde de arriba y come desde abajo, asi arriba NUNCA se pierde nada en ninguna foto.
    assert.match(assets, /const ACERCAMIENTO_DE_FOTO = 1\.25;/);
    assert.match(assets, /top: 0,/);
    assert.match(assets, /left: Math\.round\(\(anchoFoto - anchoVentana\) \/ 2\)/);
    // Y la orientacion EXIF se aplica antes de medir: si no, el recorte sale corrido en las fotos de
    // celular, que son casi todas.
    assert.match(assets, /const enderezada = await sharp\(crudo\)\.rotate\(\)\.toBuffer\(\);/);
  });
});

describe("las dos decisiones que se delegaron", () => {
  const screen = read("components/professors-screen.tsx");
  const venueMap = read("components/venue-map.tsx");

  it("la puerta del que ya tiene ficha esta encendida y no puede volver a apagarse sola", () => {
    // Estaba escrita y con un `display: none` puesto: en la practica era solo costo, porque montaba
    // una segunda instancia del panel de alta, invisible, para todo el que entra con perfil. Se
    // enciende porque la oferta es el lado que hay que hacer crecer, y el que ya tiene ficha es el
    // candidato mas caliente que existe.
    assert.match(screen, /className="professors-teach" aria-label="Sumar un club, escuela o federación"/);
    assert.doesNotMatch(screen, /professors-teach"[^>]*display: "none"/, "la seccion volvio a quedar oculta");
    // Y nombra a los tres tipos que puede sumar, federacion incluida.
    assert.match(screen, /¿Tenés club, escuela o federación\?/);
    // Lo unico que la volvia peligrosa era que el alta pisara la ficha propia. Hace un insert de una
    // fila nueva, y eso es lo que la hace segura: si algun dia pasa a update, este test avisa.
    assert.match(screen, /\.from\("professors"\)\s*\n\s*\.insert\(\{/);
    assert.match(screen, /owner_id: userId,/);
  });

  it("el mapa de canchas deja el credito del proveedor puesto", () => {
    // El credito es la CONTRAPRESTACION del mapa gratuito: sacarlo es la via mas rapida de perder los
    // mosaicos, y sin mosaicos no hay mapa. Este test existe porque el defecto no da ningun error:
    // `attributionControl: false` deja el mapa impecable y el sitio fuera de los terminos.
    //
    // LO QUE CAMBIO: el proveedor. Era CARTO —consumido sin clave de API y con la atribucion apagada,
    // que son las dos cosas que sus terminos prohiben— y ahora es OpenFreeMap, que es libre de verdad:
    // sin registro, sin claves, sin tope de vistas y con uso comercial permitido.
    //
    // LO QUE NO CAMBIO: la exigencia de mostrar el credito, y que la decision sea COMPARTIDA. Se
    // verifica contra el modulo comun, para que la proxima pantalla que necesite un mapa no pueda
    // elegir una fuente distinta por su cuenta — que es exactamente como el mapa de canchas nacio con
    // el basemap equivocado.
    assert.match(venueMap, /attributionControl: \{ compact: true, customAttribution: ATRIBUCION_MAPA \}/);
    assert.match(venueMap, /from "@\/lib\/map-base"/);
    assert.match(read("lib/map-base.ts"), /export const ATRIBUCION_MAPA = "OpenFreeMap/);
    assert.doesNotMatch(venueMap, /attributionControl: false/, "el credito del mapa volvio a apagarse");
  });
});

describe("directorio: la presentacion se dice una vez", () => {
  const screen = read("components/professors-screen.tsx");
  const css = read("app/globals.css");

  it("la lista de a quien le sirve aparece una sola vez, y completa", () => {
    // El usuario lo pidio mirando la pantalla, y tenia razon: arriba decia "Tu club, tu escuela o tu
    // profe" y abajo "Suma tu club, tu escuela o tus clases". Dos veces lo mismo, y encima con otro
    // nombre para el tercer item ("tu profe" / "tus clases") — que se lee como si una de las dos
    // estuviera mal, no como un refuerzo. NN/g: la redundancia no hace que el mensaje quede, hace que
    // la pagina pese, y el que lee no reconoce la repeticion como tal.
    assert.match(screen, /<strong>Tu club, tu escuela, tu profe o tu federación<\/strong>/);
    assert.doesNotMatch(screen, /Suma tu club, tu escuela o tus clases/, "la invitacion volvio a enumerar");
    assert.doesNotMatch(screen, /<strong>Tu club, tu escuela o tu profe<\/strong>/, "el titular viejo nombraba tres de cuatro");

    // Y LOS CUATRO TIPOS SE NOMBRAN UNA VEZ. La federacion era la unica que no aparecia en ninguno de
    // los dos titulares —solo en el parrafo del medio—, y es un tipo soportado: el que venia a anotar
    // una federacion no se encontraba en la pantalla.
    assert.match(screen, /profe o tu federación/);
  });

  it("el boton se ve chico pero mide lo que necesita un dedo", () => {
    // 44 es el minimo de Apple para el pulgar (Material pide 48; WCAG AA se conforma con 24). El
    // boton anterior tenia 40: mas alto del que necesita un dedo y menos del que necesita una mano,
    // que es lo peor de los dos. Lo que se le saca es el peso visual —el relleno dorado, la pildora
    // ancha—, no el area tocable: el area no puede bajar.
    assert.match(css, /\.professors-promo__cta \{[\s\S]{0,320}min-height: 44px;/);
    assert.match(css, /\.professors-promo__cta \{[\s\S]{0,320}background: none;/);
    // Y el bloque tiene que volver a ser un renglon: la caja de tres pisos medía 147 px de 656, o sea
    // que con el titular de arriba se llevaba el 71% de la pantalla antes de la primera ficha.
    assert.match(css, /\.professors-promo \{[\s\S]{0,320}padding: 9px 12px;/);
  });
});

describe("directorio: la lista y la paginacion", () => {
  const screen = read("components/professors-screen.tsx");
  const css = read("app/globals.css");

  it("la fila es una fila, no un poster", () => {
    // La tarjeta medía 420 px en un telefono de 656 px utiles: entraba UNA fila y media por pantalla,
    // con la foto a 338x254. El usuario lo reporto mirando el telefono y tiene razon: con cien fichas
    // eso es una pared. La fila nueva mide ~84 px, o sea ocho por pantalla.
    assert.match(screen, /function ProfessorRow\(/);
    assert.doesNotMatch(screen, /function ProfessorCard\(/, "la tarjeta vieja tiene que estar fuera");
    assert.doesNotMatch(screen, /professor-card/, "no puede quedar ninguna referencia a la tarjeta vieja");
    assert.doesNotMatch(css, /\.professor-card/, "el CSS de la tarjeta quedo muerto");

    // Las dos acciones de contacto, como burbujas: con texto eran dos botones a lo ancho.
    assert.match(screen, /className="professor-row__whatsapp"/);
    assert.match(screen, /className="professor-row__instagram"/);
    // Y la fila entera lleva a la ficha: es donde vive lo que antes obligaba a leer el poster entero.
    assert.match(screen, /className="professor-row__ficha" href=\{ficha\}/);
  });

  it("la lista se corta en paginas y se puede volver", () => {
    // Ocho filas por pantalla sigue siendo poco para cien fichas: sin paginacion no hay forma de
    // saber cuanto falta ni de volver a un tramo.
    assert.match(screen, /const POR_PAGINA = 10;/);
    assert.match(screen, /const totalPaginas = Math\.max\(1, Math\.ceil\(sinUnoMismo\.length \/ POR_PAGINA\)\)/);
    assert.match(screen, /sinUnoMismo\.slice\(\(paginaActual - 1\) \* POR_PAGINA, paginaActual \* POR_PAGINA\)/);
    assert.match(screen, /aria-label="Paginas del directorio"/);

    // Tres detalles que son los que hacen que la paginacion no rompa nada:
    //  - cambiar un filtro vuelve a la pagina 1 (quedarse en la 7 de algo con 2 hojas termina en una
    //    lista vacia que parece "no hay nadie");
    // Se afirman los filtros clave uno por uno, y no la lista entera: con la lista exacta, cada
    // filtro nuevo rompia esta prueba aunque todo estuviera bien. El del futbol adaptado es uno
    // mas de los que tienen que volver a la pagina 1.
    assert.match(screen, /\}, \[query, kindFilter, soloAdaptado, disciplineFilter, radioKm, orden\]\);/);
  });

  it("el futbol adaptado se marca en cualquier ficha, y se puede apagar", () => {
    // Pedido concreto: tiene que estar en el ALTA y en la FICHA PROPIA (la de cada uno, no la
    // de una cuenta en particular). Y tiene que poder APAGARSE: el que lo dio un anio y este
    // no, no puede quedar marcado para siempre por haberlo probado una vez.
    const screen = read("components/professors-screen.tsx");

    // En el alta: la casilla y lo que se guarda.
    assert.match(screen, /checked=\{adaptado\}/);
    assert.match(screen, /setAdaptado\(event\.target\.checked\)/);

    // En la ficha propia: el interruptor va y vuelve, y lo que se ve es lo GUARDADO.
    assert.match(screen, /async function cambiarAdaptado\(adaptado: boolean\)/);
    assert.match(screen, /cambiarAdaptado\(!professor\.adaptado\)/);
    assert.match(screen, /\.update\(\{ adaptado \}\)/);
    // La ficha propia tiene que traer el dato, o el interruptor miente.
    assert.match(screen, /kind,adaptado,disciplines/);

    // En la base: la columna con su valor por defecto, y la categoria con las cuatro opciones.
    const migracion = read("supabase/migrations/20260925090000_professors_institucion_y_adaptado.sql");
    assert.match(migracion, /add column if not exists adaptado boolean not null default false/);
    assert.match(migracion, /check \(kind in \('profe', 'institucion', 'escuela', 'federacion'\)\)/);

    // Y se ve: en la tarjeta del directorio y como filtro.
    assert.match(screen, /adaptiveBadge\(professor\.adaptado\)/);
    assert.match(screen, /soloAdaptado && !professor\.adaptado/);
    //  - si un filtro deja menos hojas, se cae a la ultima valida en vez de mostrar la nada;
    assert.match(screen, /const paginaActual = Math\.min\(pagina, totalPaginas\);/);
    //  - y la lista se corta mostrando los extremos: cuarenta paginas no pueden ser cuarenta botones.
    //    La cuenta ya no vive en este archivo: se comparte con el directorio de canchas, que necesitaba
    //    la misma regla. Que las DOS pantallas usen la misma se fija en `source-invariants.test.mjs`, y
    //    que la cuenta este bien se fija con numeros en `tests/logic/tournament-models.test.ts`.
    assert.match(screen, /import \{ paginasVisibles \} from "@\/lib\/pagination"/);
    assert.match(screen, /paginasVisibles\(paginaActual, totalPaginas\)/);
  });
});

describe("perfil del profesor: compartir", () => {
  const boton = read("components/share-profile-button.tsx");
  const ficha = read("app/p/[slug]/page.tsx");
  const screen = read("components/professors-screen.tsx");

  it("lo que se comparte es la ficha publica, no la pantalla donde esta el boton", () => {
    // ESTE TEST EXISTE POR UN RETROCESO REAL, no por gusto de cubrir lineas.
    //
    // El boton vivia solo en la pagina publica, y ahi `window.location.href` YA ERA la ficha: leer
    // la direccion del navegador daba lo correcto por casualidad. Cuando el boton tambien aparecio
    // adentro de la app, ese mismo `href` paso a ser `/app?...`, asi que lo que le llegaba al grupo
    // de WhatsApp era la tarjeta generica de Fulbito Arena: SIN FOTO, sin nombre y sin barrio. El
    // profe lo conto como "desaparecio mi foto", y era exactamente eso.
    //
    // La direccion ahora se arma con el slug y el dominio publico, asi que es la misma desde
    // cualquier pantalla y no arrastra parametros de sobra (`?tak=`, `?cb=`) a un grupo de gente.
    assert.match(boton, /import \{ siteUrl \} from "@\/lib\/site";/);
    /* La direccion se arma con `siteUrl` + la carpeta de la ficha + el slug. La carpeta es un
       parametro (`basePath`) porque ahora tambien existen las fichas de cancha en `/v/{slug}`: el
       test sigue exigiendo lo mismo de siempre —que NO se lea la direccion del navegador— y ademas
       que el valor por defecto siga siendo `/p`, que es lo que comparten profes, clubes, escuelas y
       federaciones. Si alguien cambia el default, las fichas de todos ellos apuntarian a otro lado. */
    assert.match(boton, /siteUrl\}\$\{basePath\}\/\$\{slug\}/);
    assert.match(boton, /basePath = "\/p"/);
    // Y las dos pantallas que lo usan pasan el slug. Si una se olvida, el problema vuelve entero.
    assert.match(ficha, /slug=\{profesor\.slug\}/);
    assert.match(screen, /slug=\{professor\.slug\}/);
  });
});

describe("perfil del profesor: darse de baja", () => {
  const screen = read("components/professors-screen.tsx");
  const panel = read("components/professor-profile-panel.tsx");
  const actions = read("components/professor-actions.ts");
  const migration = read("supabase/migrations/20260920160000_professor_profile.sql");
  const admin = read("components/admin-professors-panel.tsx");

  it("la puerta a lo propio reemplaza a la invitacion a anotarse", () => {
    // Si ya tiene perfil, ofrecerle el alta otra vez lo llevaba a tener dos perfiles.
    assert.match(screen, /const ownProfile = ownProfessors\[0\] \?\? null;/);
    assert.match(screen, /\{ownProfile \? renderOwnPanel\(ownProfile\) : null\}/);
    // El boton dice "Editar mi perfil" y no "Mi perfil": con el nombre viejo nadie entendia que
    // ahi adentro se edita —foto, datos y baja—, y era la unica puerta para hacerlo.
    assert.match(screen, /Editar mi perfil<ArrowRight size=\{15\} \/>/);
  });

  it("se puede dar de baja y volver, sin borrar nada", () => {
    assert.match(actions, /export async function setProfessorStatus\(professorId: string, status: "paused" \| "verified"\) \{/);
    assert.match(panel, /setProfessorStatus\(professor\.id, paused \? "verified" : "paused"\)/);
    assert.match(panel, /Darme de baja del directorio/);
    assert.match(panel, /Volver a publicar/);
    // El estado lo autoriza la base y no la pantalla: el dueno no puede ponerse cualquier cosa.
    assert.match(migration, /check \(status in \('pending_pro', 'verified', 'suspended', 'paused'\)\);/);
    assert.match(migration, /\(old\.status = 'verified' and new\.status = 'paused'\)\s*\n\s*or \(old\.status = 'paused' and new\.status = 'verified'\)/);
    assert.match(migration, /raise exception 'El estado del profesor lo define Fulbito\.';/);
  });

  it("la baja saca el perfil del directorio y del mapa", () => {
    // La lista publica solo muestra `verified`: por eso `paused` alcanza y no hace falta
    // borrar nada para desaparecer.
    assert.match(screen, /\.eq\("status", "verified"\)/);
  });

  it("se puede borrar el perfil, con la politica que hace falta", () => {
    // Sin politica de DELETE la pantalla ofrecia el boton y la base lo rechazaba: el profesor
    // quedaba atrapado en el directorio.
    assert.match(migration, /create policy "owners can delete own professors"[\s\S]{0,160}using \(owner_id = \(select auth\.uid\(\)\)\);/);
    assert.match(actions, /export async function deleteProfessor\(professor: \{ id: string; photo_url: string \| null \}\)/);
    // Los dos pasos: borrar no se deshace.
    assert.match(panel, /<DeleteConfirm[\s\S]{0,400}No se puede deshacer/);
  });

  it("el admin distingue la baja del profesor de una sancion", () => {
    // Caia en "En revision" y parecia que habia algo pendiente de aprobar.
    assert.match(admin, /if \(status === "paused"\) return "Dado de baja por el profe";/);
    assert.match(admin, /professor\.photo_url\s*\n\s*\? <img alt="" height=\{42\} src=\{professor\.photo_url\} width=\{42\} \/>/);
  });
});

describe("directorio: la barra de filtros, en preguntas", () => {
  const screen = read("components/professors-screen.tsx");
  const lib = read("lib/professors.ts");
  const css = read("app/globals.css");

  it("las cuatro puertas se muestran siempre, y ninguna apunta a un valor que ya no existe", () => {
    // ESTE TEST EXISTE POR UN BUG REAL, no por gusto de cubrir lineas.
    //
    // La fila de tipos se armaba cruzando una lista escrita a mano —`["profe", "club", "escuela",
    // "federacion"]`— contra lo que tuvieran las fichas. El dia que la base paso a guardar
    // `institucion` (la migracion que renombro "club"), el cruce dejo de encontrar nada: la lista
    // pedia `club`, las fichas decian `institucion`. Con tres fichas reales quedaba UN tipo
    // presente, la fila entera se caia por el `length > 1`, y en la pantalla del telefono —lo
    // reporto el usuario mirandola— no habia ninguna forma de filtrar por club, escuela ni
    // federacion. El bug no daba error: simplemente no dibujaba.
    assert.doesNotMatch(screen, /\["profe",\s*"club"/, "volvio la lista escrita a mano");
    assert.doesNotMatch(screen, /const presentes = new Set<string>\(\);/, "volvio el cruce por lo que hay publicado");

    // Ahora los tipos salen de un solo lugar, y el alias `club -> institucion` se aplica al contar.
    /* CINCO desde que existe la liga: federacion -> liga -> club es la cadena real. */
    assert.match(
      lib,
      /export const professorKindDoors = \["escuela", "federacion", "liga", "institucion", "profe"\] as const;/
    );
    assert.match(screen, /const tipo = normalizarTipo\(professor\.kind\);/);
    assert.match(screen, /professorKindDoors\.map\(\(kind\) => \{/);

    // Y se muestran las CUATRO aunque hoy no haya fichas de ese tipo: el filtro tambien es la
    // vidriera —que exista la puerta "Escuela" es lo que dice que en Fulbito hay escuelas— y el
    // estado vacio usa ese momento para pedir que se sume una.
    assert.doesNotMatch(screen, /kindChips\.length > 1/, "la fila de tipos volvio a esconderse");
    assert.doesNotMatch(screen, /kindChips/, "quedo la lista vieja, armada desde los datos");

    // El filtro compara con el tipo normalizado: una ficha vieja guardada como `club` entra en la
    // puerta "Club" igual que una `institucion`.
    assert.match(screen, /if \(kindFilter && normalizarTipo\(professor\.kind\) !== kindFilter\) return false;/);
  });

  it("cada fila dice que pregunta responde, y todas arrancan en la misma vertical", () => {
    // Antes cada filtro vivia en un renglon suelto de un ancho distinto: "Cerca mio" solo, "Solo
    // futbol adaptado" solo, los kilometros solos, las disciplinas solas. Se veia como una pila de
    // botones sin relacion entre si. Con el titulo chico arriba de cada grupo, el bloque se lee de
    // un vistazo y todas las filas alinean a la izquierda.
    assert.match(screen, /<span className="professors-filtro__titulo">Quien enseña<\/span>/);
    assert.match(screen, /<span className="professors-filtro__titulo">Disciplina<\/span>/);
    assert.match(screen, /<span className="professors-filtro__titulo">Distancia<\/span>/);
    assert.match(css, /\.professors-filtro \{ display: flex; flex-direction: column; gap: 7px; \}/);
    assert.match(css, /\.professors-filtro__titulo \{[\s\S]{0,220}text-transform: uppercase;/);
  });

  it("el futbol adaptado es un interruptor con su explicacion, no un chip suelto", () => {
    // Sigue siendo una MARCA y no una categoria —por eso no va mezclado con las puertas— pero dejo
    // de ser un chip solo en su renglon. Una fila propia puede decir QUE encuentra quien lo
    // prende (B1, B2 o talla baja), que es justo lo que necesita saber quien busca futbol para una
    // persona ciega; un chip de tres palabras no podia decirlo.
    // El unico chip del adaptado que queda es el del panel "Mi perfil", que si es un chip. El del
    // directorio ya no: era el que quedaba solo en su renglon.
    assert.doesNotMatch(
      screen,
      /professor-chip is-adaptado\$\{soloAdaptado/,
      "el adaptado del directorio volvio a ser un chip suelto"
    );
    assert.match(screen, /<label className=\{`professors-adaptado\$\{soloAdaptado \? " is-on" : ""\}`\}>/);
    assert.match(screen, /type="checkbox"/);
    assert.match(screen, /setSoloAdaptado\(event\.target\.checked\)/);
    // Y sigue apareciendo solo cuando hay alguna ficha que lo ofrece: un filtro que no puede
    // devolver nada no se muestra.
    assert.match(screen, /const hayAdaptado = useMemo\(\(\) => professors\.some\(\(professor\) => professor\.adaptado\), \[professors\]\);/);
    assert.match(screen, /\{hayAdaptado \? \(/);
    // La aclaracion sale de un solo lugar, para que la pantalla y la ficha digan lo mismo.
    assert.match(lib, /export const adaptiveToggleHint = "Fichas que ofrecen B1, B2 o talla baja";/);
  });

  it("el orden vive al lado de la frase que lo anuncia", () => {
    // Estaba al final de la fila de los kilometros, que desaparece sin ubicacion, y mostraba un
    // estado sin decir a que llevaba el toque. Ahora esta pegado a la frase que dice como esta
    // ordenada la lista, que es la unica informacion con la que se decide cambiarlo, y su etiqueta
    // accesible nombra el orden al que lleva.
    assert.match(screen, /className="professors-orden"/);
    assert.match(screen, /const etiquetaOrden =\n?\s*orden === "cercania" \? "Por cercania"/);
    assert.match(screen, /aria-label=\{`Ordenar por \$\{proximoOrden\.toLowerCase\(\)\}/);
    assert.match(css, /\.professors-orden \{[\s\S]{0,260}margin-left: auto;/);
    // La fila de los kilometros ya no lo lleva adentro.
    assert.doesNotMatch(screen, /\{km\} km<\/button>\s*\)\}\s*\{?\/\*[\s\S]{0,200}setOrden\(/);
  });

  it("la puerta y el interruptor vuelven a filtrar la lista", () => {
    // MEDIDO EN LA APP INSTALADA, no deducido: con el interruptor del futbol adaptado encendido
    // —la clase `is-on` puesta y el cuadradito tildado— la lista seguia mostrando las tres fichas,
    // incluidas las dos que no dan adaptado. El memo de resultados leia `kindFilter` y
    // `soloAdaptado` pero no los tenia en las dependencias, asi que devolvia la lista cacheada:
    // tocar una puerta o el interruptor no cambiaba nada. Un filtro que se enciende y no filtra es
    // peor que no tenerlo, porque la persona cree que ya acoto.
    // Los filtros viven ahora en `pasaLosFiltros`, una sola dependencia: sus `useCallback` deps son
    // los cuatro filtros, asi que no se puede agregar un filtro nuevo al cuerpo y olvidarse de
    // declararlo —que es exactamente el error que esta prueba nacio para atrapar.
    assert.match(screen, /const pasaLosFiltros = useCallback\(/);
    assert.match(screen, /\},\s*\[disciplineFilter, kindFilter, soloAdaptado, query\]\s*\);/);
    assert.match(screen, /const encontrados = professors\.filter\(pasaLosFiltros\);/);
    // Y el cuerpo los usa de verdad: si alguno deja de leerse, esta prueba sobra pero la de arriba
    // no protege nada.
    assert.match(screen, /if \(kindFilter && normalizarTipo\(professor\.kind\) !== kindFilter\) return false;/);
    assert.match(screen, /if \(soloAdaptado && !professor\.adaptado\) return false;/);
  });

  it("el mapa muestra lo mismo que la lista, no la lista entera", () => {
    // LO QUE SE VIO EN LA CAPTURA DE LA PORTADA: con el filtro del adaptado prendido, la lista
    // decia "1 profe" y arriba del mapa decia "3 PROFES EN EL MAPA". El mapa recibia
    // `profesEnZona ?? professors`, o sea la lista entera sin filtrar. Los dos numeros eran ciertos
    // por separado y juntos eran una mentira: el que mira no tiene como saber cual de los dos le
    // estan diciendo, y encima el mapa dibujaba pines de gente que acababa de filtrar.
    assert.match(screen, /<ProfessorsMap\s*professors=\{profesDelMapa\}/);
    assert.doesNotMatch(screen, /professors=\{profesEnZona \?\? professors\}/);
    assert.match(
      screen,
      /const profesDelMapa = useMemo\(\s*\(\) => \(profesEnZona \?\? professors\)\.filter\(pasaLosFiltros\),\s*\[profesEnZona, professors, pasaLosFiltros\]\s*\);/
    );
  });

  it("el orden que se muestra es el orden que se cumple", () => {
    // LO QUE SE VIO EN EL TELEFONO, leyendo la pantalla instalada: el chip decia "Por cercania"
    // mientras la frase de arriba decia "los mas nuevos primero", y la lista estaba por fecha. Sin
    // ubicacion no hay distancia que ordenar: el estado inicial simplemente no era cierto, y la
    // frase de la cuenta tenia una rama de mas para taparlo en vez de arreglarlo.
    assert.match(screen, /const \[orden, setOrden\] = useState<"cercania" \| "nuevos" \| "alfabetico">\("nuevos"\);/);

    // Dar la ubicacion ES pedir el orden por cercania; quitarla devuelve al unico orden cierto.
    assert.match(screen, /setOrigin\(\{ latitude: position\.coords\.latitude, longitude: position\.coords\.longitude \}\);[\s\S]{0,300}setOrden\("cercania"\);/);
    assert.match(screen, /setOrden\(\(actual\) => \(actual === "cercania" \? "nuevos" : actual\)\);/);
    assert.match(screen, /function limpiarFiltros\(\) \{[\s\S]{0,400}setOrden\("nuevos"\);/);

    // Y el toque lleva al orden siguiente NUNCA a "por cercania" sin ubicacion, que seria volver a
    // ofrecer algo que no puede cumplir.
    assert.match(screen, /const proximoOrden: typeof orden = !origin/);
    assert.match(screen, /onClick=\{\(\) => setOrden\(proximoOrden\)\}/);

    // Sin la rama que tapaba el estado mentiroso: la frase ya se sostiene sola.
    assert.doesNotMatch(screen, /: origin\s*\n\s*\? " · ordenados por cercania"/);
  });

  it("sin ubicacion no hay fila de distancia: era una fila de botones apagados", () => {
    // La fila estaba siempre, con los cinco kilometros deshabilitados esperando que alguien tocara
    // "Cerca mio". Es lo primero que empuja la lista hacia abajo, y no filtra nada.
    assert.doesNotMatch(screen, /disabled=\{!origin\}/, "volvio la fila de kilometros apagados");
    assert.match(screen, /\{origin \? \(\n\s*<div className="professors-filtro">\n\s*<div className="professors-filtro__cabecera">/);
  });

  it("hay una salida de todos los filtros, y suelta los cinco", () => {
    // El boton del estado vacio decia "Ver todos los profes" pero solo borraba el texto y la
    // disciplina: con una puerta puesta —"Escuela", y ninguna escuela publicada— tocarlo dejaba la
    // pantalla igual de vacia. Un boton que promete salir y no sale es peor que no tener el boton.
    assert.match(screen, /function limpiarFiltros\(\) \{[\s\S]{0,320}setSoloAdaptado\(false\);[\s\S]{0,120}setOrigin\(null\);[\s\S]{0,400}setOrden\("nuevos"\);\n  \}/);
    assert.match(screen, /onClick=\{limpiarFiltros\} type="button">\n\s*Limpiar\n/);
    assert.match(screen, /onClick=\{limpiarFiltros\} type="button">\n\s*Ver todo el directorio\n/);
    // Y el titulo del estado vacio distingue la puerta vacia de una busqueda sin resultado: antes
    // decia "Ningun resultado con esa busqueda" aunque nadie hubiera escrito nada.
    assert.match(screen, /titulo: `Todavia no hay \$\{\(professorKindPlural\[kindFilter\] \?\? kindFilter\)\.toLowerCase\(\)\} en el directorio`/);
  });

  it("la linea de datos se parte ENTRE datos, nunca adentro de uno", () => {
    // Lo que se veia mal en el telefono: con la marca del adaptado puesta, "Futbol adaptado" se
    // cortaba en dos renglones y "Villa Cornu" en otros dos, cada uno por su lado, y la fila
    // quedaba con la foto alineada contra una torre de texto. Cada dato es ahora una pieza que no
    // se puede partir, y lo unico que puede pasar es que el ultimo baje entero.
    assert.match(css, /\.professor-row__datos small \{\n {2}display: flex;\n {2}align-items: center;\n {2}flex-wrap: wrap;/);
    assert.match(css, /\.professor-row__lugar,\n\.professor-mini__lugar \{\n {2}display: inline-flex;[\s\S]{0,120}white-space: nowrap;/);
    assert.match(css, /\.professor-row__datos em \{[\s\S]{0,300}white-space: nowrap;/);
    assert.match(screen, /<span className="professor-row__lugar">/);
    assert.match(screen, /<span className="professor-mini__lugar">/);
  });
});

describe("admin: la ficha se revisa con la marca a la vista", () => {
  const admin = read("components/admin-professors-panel.tsx");
  const css = read("app/globals.css");

  it("el panel del admin muestra el tipo y el futbol adaptado", () => {
    // El admin es quien PUBLICA la ficha, y la marca del adaptado es lo que va a hacer que esa
    // ficha aparezca cuando alguien busque futbol para una persona ciega. Revisar sin verla es
    // publicar a ciegas la parte de la ficha que mas cuidado necesita.
    assert.match(admin, /adaptado\?: boolean \| null;/);
    assert.match(admin, /<div className="admin-professor-card__marcas">/);
    assert.match(admin, /<span className="admin-professor-card__tipo">\{professorKindLabel\(professor\.kind\)\}<\/span>/);
    assert.match(admin, /\{professor\.adaptado \? \(\n\s*<span className="admin-professor-card__adaptado">/);
    // El mismo dorado que la insignia del directorio: es la misma cosa en las dos pantallas.
    assert.match(css, /\.admin-professor-card__adaptado \{[\s\S]{0,260}color: #f1c75b;/);
  });

  it("se puede buscar por la marca, no solo verla", () => {
    // Sin esto, encontrar "las fichas que dan futbol adaptado" obligaba a recorrer la lista entera
    // a ojo — que es exactamente lo que la marca vino a resolver.
    assert.match(admin, /professor\.adaptado \? adaptiveLabel : "",/);
    assert.match(admin, /professorKindLabel\(professor\.kind\),/);
  });
});

describe("directorio: la fila de disciplinas es el catalogo, no lo que hay", () => {
  const screen = read("components/professors-screen.tsx");
  const lib = read("lib/professors.ts");
  const admin = read("components/admin-professors-panel.tsx");
  const planes = read("components/payment-plan-forms.tsx");

  it("se muestran las seis, siempre y en el mismo orden", () => {
    // Antes la fila se armaba SOLO con las disciplinas que ya tenian alguna ficha, ordenadas por
    // cuanta oferta habia. Con cuatro fichas eso dejaba dos chips, y el orden cambiaba solo con
    // cada alta: la fila no decia lo que Fulbito abarca, decia lo que ya hay.
    assert.doesNotMatch(screen, /disciplineChips/, "volvio la lista armada desde los datos");
    assert.doesNotMatch(screen, /disciplineChips\.length > 1/, "la fila volvio a esconderse sola");
    assert.match(screen, /\{disciplineOptions\.map\(\(option\) => \{/);
    assert.match(screen, /const cuantas = fichasPorDisciplina\.get\(option\) \?\? 0;/);

    // El catalogo y su orden viven en un solo lugar, y el mismo orden lo usa el alta.
    assert.match(lib, /const disciplineLabels: Record<string, string> = \{[\s\S]{0,700}infantil: "Infantil"\n\};/);
    assert.match(lib, /export const disciplineOptions = Object\.keys\(disciplineLabels\);/);

    // La fila aparece con al menos una ficha: en un directorio vacio seis chips no filtran nada.
    assert.match(screen, /\{professors\.length \? \(\n\s*<div className="professors-filtro">\n\s*<div className="professors-filtro__cabecera">/);
  });

  it("la cuenta va solo donde hay algo, para que el chip no prometa de mas", () => {
    // "Futbol 3" dice de antemano a que lleva el toque. Una disciplina sin fichas queda sin numero,
    // que se lee como "todavia no hay" sin necesidad de explicarlo — y sin el "0", que desanima
    // antes de que el estado vacio tenga la chance de contar que si se puede sumar.
    assert.match(screen, /\{cuantas \? <span className="professor-chip__n">\{cuantas\}<\/span> : null\}/);
    assert.match(screen, /const cuantas = fichasPorDisciplina\.get\(option\) \?\? 0;/);
  });

  it("la disciplina de chicos se llama Infantil, no Escuelita", () => {
    // Con las cuatro puertas a la vista, "Escuela" es una INSTITUCION (quien enseña) y "Escuelita"
    // era una DISCIPLINA (que se enseña). Dos chips casi iguales, en la misma pantalla, para dos
    // cosas distintas: el que mira no tiene como saber cual es cual. "Infantil" es como se llama
    // esta categoria en el futbol argentino, y hace juego con la otra disciplina de publico:
    // "Futbol femenino".
    assert.match(lib, /infantil: "Infantil"/);
    assert.doesNotMatch(lib, /infantil: "Escuelita"/, "volvio la disciplina que se confunde con la puerta");
    assert.match(screen, /<span className="professors-filtro__titulo">Quien enseña<\/span>/);
  });

  it("las seis palabras viven en un solo archivo", () => {
    // Estaban escritas de nuevo en el panel del admin y en el plan de profesor, y ya se habian
    // desincronizado: la disciplina de chicos decia "Escuelita" en esos dos lados y "Infantil" en
    // el directorio, asi que el admin revisaba una ficha con una palabra que el publico no ve en
    // ningun lado, y el profe elegia en el plan un nombre distinto al que despues se mostraba.
    assert.doesNotMatch(admin, /const disciplineLabels/, "el panel del admin volvio a tener su propia copia");
    assert.match(admin, /import \{ adaptiveLabel, disciplineLabel, professorKindLabel \} from "@\/lib\/professors";/);
    assert.match(admin, /<span key=\{discipline\}>\{disciplineLabel\(discipline\)\}<\/span>/);
    assert.doesNotMatch(planes, /label: "Escuelita"/, "el plan de profesor volvio a nombrar por su cuenta");
    assert.match(planes, /import \{ disciplineLabel \} from "@\/lib\/professors";/);
    assert.match(planes, /\{ value: "infantil", label: disciplineLabel\("infantil"\), detail: "Ninas y ninos" \}/);
  });

  it("un chip sin fichas explica por que esta ahi, en vez de dejar la pantalla muda", () => {
    // El chip del catalogo puede llevar a cero, y eso se decidio a proposito. Lo que no puede
    // pasar es que la respuesta sea "Ningun resultado con esos filtros": nadie busco nada, toco
    // una disciplina que existe en Fulbito y a la que todavia no se anoto nadie.
    assert.match(screen, /titulo: `Todavia no hay nadie que de \$\{disciplineLabel\(disciplineFilter\)\.toLowerCase\(\)\}`/);
    assert.match(screen, /disciplineFilter && !\(fichasPorDisciplina\.get\(disciplineFilter\) \?\? 0\)/);
  });
});

describe("una sola palabra para la misma cosa: Escuela", () => {
  const screen = read("components/professors-screen.tsx");
  const lib = read("lib/professors.ts");
  const og = read("lib/og-metadata.ts");
  const placa = read("app/p/[slug]/tarjeta-estado/route.tsx");
  const tarjeta = read("app/p/[slug]/opengraph-image.tsx");
  const generador = read("scripts/renderizar-og-profes.mjs");

  it("no queda 'escuelita' en nada que lea una persona", () => {
    // El chip de la categoria dice "Escuela" y la bajada del directorio decia "escuelitas": el que
    // lee la bajada y despues mira el filtro no tiene por que adivinar que son lo mismo. Se unifico
    // la palabra en TODA la superficie que se lee: la bajada del directorio, el panel del alta, el
    // mensaje de WhatsApp, la descripcion que viaja en el link y las tres tarjetas que se comparten.
    assert.doesNotMatch(screen, /Clubes con inferiores, escuelitas/);
    assert.doesNotMatch(screen, /das clases en un club o tenes una escuelita/);
    assert.doesNotMatch(lib, /return "la escuelita";/);
    assert.doesNotMatch(og, /arqueros y escuelita/);
    assert.doesNotMatch(placa, /arqueros y escuelita/);
    assert.doesNotMatch(tarjeta, /arqueros y escuelita/);
    assert.doesNotMatch(generador, /arqueros y escuelita/);

    // Y la lista de disciplinas de los carteles se actualizo con el nombre nuevo de la sexta.
    assert.match(og, /arqueros e infantil/);
    assert.match(placa, /arqueros e infantil/);
    assert.match(tarjeta, /arqueros e infantil/);
  });

  it("el mensaje de WhatsApp reconoce al club y dice 'la escuela'", () => {
    // DOS COSAS EN UNA: la palabra, y un bug de la misma familia que los anteriores. El mensaje
    // comparaba el tipo contra "club" a mano, sin el alias; cuando la base paso a guardar
    // `institucion`, TODOS los clubes empezaron a recibir el mensaje generico ("te escribo por las
    // clases") en vez de "te escribo por el club". Es exactamente el mensaje que el comentario de
    // arriba dice que hay que evitar, porque delata que el que escribe no miro nada.
    assert.match(lib, /const tipo = normalizarTipo\(kind\);/);
    assert.match(lib, /if \(tipo === "institucion"\) return "el club";/);
    assert.doesNotMatch(lib, /if \(tipo === "club"\) return/);
    assert.match(lib, /if \(tipo === "escuela"\) return "la escuela";/);
  });
});

/*
   LA CANCHA NO SE FILTRA EN LA PANTALLA DE PROFES (17/10/2026).

   Lo encontro el dueno, no nosotros: miro la barra inferior y dijo "ahora ahi aparece la ficha con
   el nombre cancha... no se porque tenemos en cancha y en profes tambien la cancha". Tenia razon.

   La causa la introdujo el mismo cambio que le dio identidad de organizador a la cancha: al sumar
   `kind = 'cancha'` a `professors`, tres consultas que NO miraban el tipo empezaron a devolverla.
   La peor era `loadOwn`, que trae las fichas del dueno: como `ownProfile` es simplemente la primera,
   el panel de Profes mostraba la cancha como "Mi perfil" y `yaEsProfe` daba verdadero — la cuenta
   creia tener perfil profesional por tener una cancha.

   La cancha tiene su pantalla (`/mis-canchas`), su ficha publica (`/v/[slug]`) y su directorio
   (la pestana Canchas). En Profes no va, y tampoco en el sitemap ni en `/p/[slug]`.
*/
describe("la ficha de una cancha no aparece como perfil de profe", () => {
  it("el panel de Profes no la trae entre las fichas propias", () => {
    const screen = read("components/professors-screen.tsx");
    assert.match(
      screen,
      /\.eq\("owner_id", userId\)[\s\S]{0,1400}?\.neq\("kind", "cancha"\)/,
      "loadOwn volvio a traer la ficha de la cancha: el panel de Profes la mostraria como 'Mi perfil'"
    );
  });

  it("el directorio publico tampoco la lista", () => {
    const screen = read("components/professors-screen.tsx");
    assert.match(
      screen,
      /\.eq\("status", "verified"\)\n\s*\/\*[^*]*\*\/\n\s*\.neq\("kind", "cancha"\)/,
      "el directorio publico volvio a listar canchas: tienen su propia pestana"
    );
  });

  it("y no tiene pagina de profe ni entrada en el sitemap", () => {
    assert.match(
      read("lib/professor-public.ts"),
      /\.eq\("status", "verified"\)[\s\S]{0,400}?\.neq\("kind", "cancha"\)/,
      "/p/[slug] volveria a servir la ficha de una cancha, con una segunda direccion publica"
    );
    assert.match(
      read("app/sitemap.ts"),
      /from\("professors"\)\.select\("slug"\)\.eq\("status", "verified"\)\.neq\("kind", "cancha"\)/,
      "el sitemap volveria a listar la ficha de la cancha, duplicando la de /v/[slug]"
    );
  });
});
