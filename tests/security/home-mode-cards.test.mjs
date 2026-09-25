import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

describe("tarjetas grandes de inicio", () => {
  const grid = read("components/mode-card-grid.tsx");
  const css = read("app/globals.css");

  it("define las cinco tarjetas en un solo lugar", () => {
    for (const key of ["friendly", "tournament", "venues", "professors", "stores"]) {
      assert.match(grid, new RegExp(`${key}: \\{ name:`), `falta la tarjeta ${key}`);
    }
    assert.equal((grid.match(/^\s{2}\w+: \{ name:/gm) || []).length, 5);
  });

  it("mantiene los textos de la maqueta", () => {
    assert.match(grid, /name: "Amistoso", hint: "Jugá ya"/);
    assert.match(grid, /name: "Torneos", hint: "Competí"/);
    assert.match(grid, /name: "Canchas", hint: "Publicitá tu complejo"/);
    assert.match(grid, /name: "Profes y Escuelas", hint: "Escuelas y DTs"/);
    // La quinta cambio de nombre con el modelo: ya no hay promociones ni cupones, es la
    // vitrina de lo que venden los usuarios con el link a su tienda. El nombre es corto
    // a pedido de Fulbito.
    assert.match(grid, /name: "Tiendas"/);
  });

  it("dibuja el icono, el nombre y el subtitulo de cada tarjeta", () => {
    assert.match(grid, /className="hero-mode-card__icon"/);
    assert.match(grid, /className="hero-mode-card__name"/);
    assert.match(grid, /className="hero-mode-card__hint"/);
    // Los cinco son dibujos propios: mezclar el set generico con dibujos sueltos
    // hacia que unos se vieran finos y otros gruesos, y que el silbato pareciera
    // una lupa y el de descuentos un cartel de prohibido.
    for (const icon of ["IconSoccerBall", "IconTrophyCup", "IconPinPitch", "IconWhistle", "IconStorefront"]) {
      assert.match(grid, new RegExp(`<${icon} `), `falta el icono ${icon}`);
    }
    const icons = read("components/mode-card-icons.tsx");
    for (const icon of ["IconSoccerBall", "IconTrophyCup", "IconPinPitch", "IconWhistle", "IconStorefront"]) {
      assert.match(icons, new RegExp(`export function ${icon}`), `no esta dibujado ${icon}`);
    }
    // Amistoso es una pelota de futbol, no dos manos con un circulo arriba: el
    // circulito se leia como una cabeza y el conjunto parecia una persona.
    assert.doesNotMatch(icons, /IconHandshakeBall/);
    assert.match(icons, /costuras hacia el borde/);
    // Un solo grosor de trazo para todo el set.
    assert.match(icons, /strokeWidth: 1\.8/);
    assert.doesNotMatch(grid, /from "lucide-react"[\s\S]{0,80}\b(Handshake|Trophy|BadgePercent|GraduationCap|MapPin)\b/);
  });

  it("el icono llena el halo en vez de quedar chico adentro", () => {
    // Medido: con 40px dentro del circulo de 64px el icono ocupaba 63% y quedaba
    // un aire de 12px por lado, que es lo que hacia ver las tarjetas pobres al
    // lado de la maqueta. La proporcion de la maqueta es 75%.
    assert.match(grid, /const iconSize = 48;/);
    assert.match(css, /\.hero-mode-card__icon \{[\s\S]{0,240}width: 64px;/);
    const icon = Number(grid.match(/const iconSize = (\d+);/)[1]);
    const container = Number(css.match(/\.hero-mode-card__icon \{[\s\S]{0,240}width: (\d+)px;/)[1]);
    assert.ok(icon / container >= 0.72, `el icono ocupa solo ${Math.round((icon / container) * 100)}% del circulo`);
    // La tarjeta ancha tiene el circulo mas chico, asi que su icono tambien.
    assert.match(grid, /const wideIconSize = 40;/);
    assert.match(grid, /const size = wide \? wideIconSize : iconSize;/);
  });

  it("manda la tarjeta de tiendas a la seccion, ya no es un cartel de proximamente", () => {
    // Antes no existia la seccion y la tarjeta se dibujaba deshabilitada. Ahora
    // lleva al directorio de comercios, asi que tiene que navegar y mostrar la
    // flecha como las otras cuatro.
    assert.doesNotMatch(grid, /stores: \{[^}]*soon: true/);
    assert.match(grid, /stores: \{ name: "Tiendas", hint: "Comprá y vendé"/);
    assert.match(grid, /stores: \{[^}]*wide: true \}/);
  });

  it("el modo deshabilitado sigue existiendo para una tarjeta sin destino", () => {
    // La grilla tiene que poder dibujar un bloque que no navega: sin esto, una
    // tarjeta sin href quedaria como un enlace roto.
    assert.match(grid, /if \(definition\.soon \|\| \(!entry\.href && !entry\.onClick\)\)/);
    assert.match(grid, /aria-disabled="true"/);
    assert.match(grid, /\{definition\.soon \? null : <ChevronRight/);
  });

  it("la tarjeta que cierra la grilla ocupa las dos columnas", () => {
    assert.match(grid, /stores: \{[^}]*wide: true/);
    assert.match(css, /\.hero-mode-card\.is-wide \{[^}]*grid-column: 1 \/ -1;/);
  });

  it("cada tarjeta tiene su tono, tomado de una sola variable", () => {
    // Un solo token por tarjeta: borde, halo, fondo e icono salen de ahi, asi no
    // hay que repetir cuatro veces los mismos colores.
    for (const tone of ["teal", "gold", "green", "purple", "magenta"]) {
      assert.match(css, new RegExp(`\\.hero-mode-card\\.is-${tone} \\{ --tone-rgb:`));
    }
    assert.match(css, /--tone-rgb: 255, 255, 255;/);
    assert.match(css, /rgba\(var\(--tone-rgb\), \.34\)/);
  });

  it("da respuesta al toque, como el resto de la app", () => {
    assert.match(css, /\.hero-mode-card:active \{ transform: scale\(\.985\); \}/);
  });

  it("define los estilos en las DOS hojas, no en una sola", () => {
    // La home carga SOLO app/critical.css y /app carga globals.css. Los estilos de
    // estas tarjetas tienen que estar en las dos: si quedan solo en globals.css,
    // la pantalla de inicio muestra el HTML sin estilo, sin fondo y sin grilla.
    // Este bug ya paso una vez y ningun test lo vio, porque todos miraban
    // globals.css.
    for (const file of ["app/critical.css", "app/globals.css"]) {
      const sheet = read(file);
      assert.match(sheet, /\.hero-mode-cards \{/, `${file} no define la grilla`);
      assert.match(sheet, /\.hero-mode-card \{/, `${file} no define la tarjeta`);
      assert.match(sheet, /\.hero-mode-card__icon \{/, `${file} no define el icono`);
      assert.match(sheet, /\.hero-mode-card\.is-wide \{/, `${file} no define la tarjeta ancha`);
      assert.match(sheet, /\.boot-loading__ring \{/, `${file} no define el anillo de carga`);
      assert.match(sheet, /@keyframes boot-ring-spin/, `${file} no define la animacion`);
      // El halo del icono, sin circulo dibujado, tambien tiene que estar en las dos.
      assert.match(sheet, /filter: drop-shadow\(0 0 10px rgba\(var\(--tone-rgb\)/, `${file} no define el halo del icono`);
      // Y el bloque del futbol adaptado, que tambien es de la PORTADA. Volvio a pasar lo mismo que
      // el comentario de arriba cuenta: se agrego el bloque con sus estilos solo en globals.css y
      // la portada lo mostro como texto pelado —sin panel, sin dorado, los datos como una lista con
      // vinetas y los dos botones como dos enlaces subrayados—. Esta vez lo delato una captura.
      assert.match(sheet, /\.landing-inclusion \{/, `${file} no define el bloque de inclusion`);
      assert.match(sheet, /\.landing-inclusion h2 em \{/, `${file} no define el destacado en dorado`);
      assert.match(sheet, /\.landing-inclusion__datos li \{/, `${file} no define los recuadros de datos`);
      assert.match(sheet, /\.landing-inclusion__cta \{/, `${file} no define el boton principal`);
      assert.match(sheet, /\.hero-inclusion-link \{/, `${file} no define el enlace del hero`);
    }
  });

  it("no agrega bloques de celular al final del archivo", () => {
    // Regla del proyecto: el ultimo bloque `@media (max-width: 760px)` del CSS
    // es el que blinda la barra de pestañas. Si este cambio agregara uno despues,
    // la barra volveria a romperse en pantallas con muchas pestañas.
    const blocks = [...css.matchAll(/@media \(max-width: 760px\)/g)];
    assert.ok(blocks.length > 0);
    const lastBlock = css.slice(blocks[blocks.length - 1].index);
    assert.doesNotMatch(lastBlock, /hero-mode-card/);
    assert.match(lastBlock, /game-tabbar/);
  });
});

describe("indicador de carga del arranque", () => {
  const indicator = read("components/boot-loading-indicator.tsx");
  const css = read("app/globals.css");

  it("gira y late, que es lo que evita que parezca colgado", () => {
    // La pantalla que dibuja Android al abrir es estatica: si la app no aporta
    // movimiento, un arranque lento se lee como que se trabo.
    assert.match(css, /animation: boot-ring-spin \.9s linear infinite;/);
    assert.match(css, /animation: boot-dot-pulse 1\.1s ease-in-out infinite;/);
    assert.match(css, /@keyframes boot-ring-spin/);
    assert.match(css, /@keyframes boot-dot-pulse/);
  });

  it("se anuncia como estado para lectores de pantalla", () => {
    assert.match(indicator, /role="status"/);
    assert.match(indicator, /aria-live="polite"/);
  });

  it("respeta a quien pidio menos movimiento", () => {
    assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]{0,240}boot-loading__ring \{ animation: none;/);
  });

  it("solo aparece cuando la app realmente esta cargando", () => {
    const boot = read("components/home-boot-shell.tsx");
    const loader = read("components/arena-experience-loader.tsx");

    // La home se dibuja al instante: un cartel de "cargando" ahi no informa nada
    // y encima empuja las tarjetas fuera de lugar en el celular.
    assert.doesNotMatch(boot, /BootLoadingIndicator/);

    // Queda solo en la pantalla que si espera algo: la restauracion de sesion.
    assert.equal((loader.match(/<BootLoadingIndicator/g) || []).length, 1);
    assert.match(loader, /<BootLoadingIndicator label="Cargando app" \/>/);
    assert.doesNotMatch(loader, /Preparando la cancha/);
    assert.doesNotMatch(loader, /LoaderCircle/);
  });
});

describe("el encabezado del inicio entra en el celular", () => {
  const shell = read("components/home-boot-shell.tsx");
  const loader = read("components/arena-experience-loader.tsx");

  it("usa el titulo corto de la maqueta, no el largo", () => {
    // El titulo de cuatro lineas era lo que empujaba el contenido fuera de la
    // tarjeta y hacia que el texto de arriba quedara tapado por el header.
    assert.match(shell, /Tu liga por <em>fechas<\/em>/);
    assert.match(loader, /Tu liga por <em>fechas<\/em>/);
    assert.doesNotMatch(shell, /entra en modo juego/i);
    assert.doesNotMatch(loader, /entra en modo juego/i);
  });

  it("destaca la palabra en dorado", () => {
    assert.match(shell, /<em>fechas<\/em>/);
    for (const file of ["app/critical.css", "app/globals.css"]) {
      assert.match(read(file), /\.console-hero-panel--2026 h1 em \{[\s\S]{0,60}color: #ffd76d;/, `${file} no pinta el destacado`);
    }
  });

  it("el titulo entra en una linea, como la maqueta", () => {
    // En la maqueta el titulo es UNA linea. Con un limite de ancho en `ch` se
    // partia en dos y empujaba el contenido hacia abajo, que es lo que hacia que
    // se recortara la parte de arriba del panel.
    const critical = read("app/critical.css");
    const mobile = critical.slice(critical.lastIndexOf(".console-hero-panel--2026 h1 {"));
    assert.match(mobile, /max-width: none;/);
    // Un solo tamaño para todos los anchos. El de antes escalaba con la pantalla y
    // a 626px daba 61px, que son tres lineas y empujan todo hacia arriba. Se mira
    // solo la regla, no el archivo entero, porque los comentarios nombran el valor
    // viejo a proposito.
    assert.ok(critical.includes("font-size: clamp(1.6rem, 4.4vw, 3rem)"), "falta el tamaño de una linea");
    assert.ok(
      !critical.includes("font-size: clamp(2.15rem, 9.8vw, 5rem)"),
      "sigue el tamaño que escalaba con la pantalla"
    );
  });
});

describe("la portada cuenta el futbol adaptado", () => {
  const shell = read("components/home-boot-shell.tsx");
  const inclusion = read("components/landing-inclusion.tsx");
  const screen = read("components/professors-screen.tsx");
  const css = read("app/globals.css");

  it("lo nombra ANTES de entrar, y lleva a la seccion que lo cuenta", () => {
    // Quien lo necesita —una familia, un jugador— tiene que enterarse de que existe sin entrar:
    // el directorio hay que abrir, y el que no sabe que existe no lo abre.
    assert.match(shell, /className="hero-inclusion-link" href="#futbol-adaptado"/);
    assert.match(shell, /También hay fútbol adaptado/);
    assert.match(inclusion, /id="futbol-adaptado"/);
  });

  it("va FUERA del panel del hero, que recorta todo lo que crece adentro", () => {
    // El panel del hero tiene `overflow: hidden`. Un bloque nuevo adentro se recorta en el
    // telefono, que es donde se mira la portada.
    assert.match(css, /\.arena-boot-shell \.console-hero-panel--2026 \{[\s\S]{0,80}overflow: hidden;/);
    assert.match(
      shell,
      /<InstallAppButton variant="hero" \/>\s*<\/section>\s*\{\/\*[\s\S]{0,400}<LandingInclusion configured=\{configured\} \/>/
    );
  });

  it("los datos son los del deporte real, no promesas de marketing", () => {
    // B1 y B2 son las categorias del futbol para personas ciegas: B1 ciegos (con los ojos tapados
    // para emparejar) y B2 baja vision. Los Murcielagos es el seleccionado argentino, la FADeC la
    // federacion que rige el deporte, y la Copa Tango se juega todos los años en Buenos Aires.
    // El futbol talla baja tambien tiene su liga y su seleccion.
    assert.match(inclusion, /Los Murciélagos/);
    assert.match(inclusion, /FADeC/);
    assert.match(inclusion, /Copa Tango/);
    assert.match(inclusion, /\{ etiqueta: "B1", detalle: "ciegos, ojos tapados para emparejar" \}/);
    assert.match(inclusion, /\{ etiqueta: "B2", detalle: "baja vision, el arquero puede ver" \}/);
    assert.match(inclusion, /\{ etiqueta: "Talla baja", detalle: "su propia liga y seleccion" \}/);
    // Y lo que NO dice tambien es una decision: no promete alumnos ni ingresos, y no trata a quien
    // lo necesita como un caso.
    assert.doesNotMatch(inclusion, /alumnos|ingresos|factur|ganá|garantiz/i);
  });

  it("el que busca llega al directorio con el filtro YA prendido", () => {
    // El paso donde se pierde es el del interruptor: el que llega desde la portada viene por esto
    // y nada mas, y no tiene por que saber que hay que ir a prenderlo.
    assert.match(inclusion, /href="\/app\?start=professors&tab=professors&adaptado=1"/);
    assert.match(
      screen,
      /const ENTRADA_POR_ADAPTADO =\s*typeof window !== "undefined" &&\s*new URLSearchParams\(window\.location\.search\)\.get\("adaptado"\) === "1";/
    );
    // Se lee al cargar el modulo, no al montar: la app limpia la direccion al arrancar.
    assert.match(screen, /const \[soloAdaptado, setSoloAdaptado\] = useState\(ENTRADA_POR_ADAPTADO\);/);
    assert.doesNotMatch(screen, /const \[soloAdaptado, setSoloAdaptado\] = useState\(false\);/);
  });

  it("el que da las clases va al alta, y se le dice que NO hacemos", () => {
    assert.match(inclusion, /googleEntryHref\("player", "\/app\?start=professors&tab=professors", configured\)/);
    assert.match(inclusion, /Publicar es gratis y no cobramos comisión por clase\./);
    assert.match(inclusion, /no certificamos títulos/);
  });
});
