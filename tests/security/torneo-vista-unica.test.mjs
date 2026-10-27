import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  La pantalla de torneos se mudo de `arena-experience.tsx` a `components/torneo/league-board.tsx`.
  Mudar una vista es la forma mas facil de perder cosas sin que nada falle: el codigo compila, la
  pantalla se ve, y lo que ya estaba simplemente no esta mas.

  Al mudarla se perdieron dos cosas, las dos repuestas despues: el podio compacto (`StandingCompact`)
  y -en las copas por grupos- el podio de la vista "Clasificacion". Estas pruebas fijan lo que tiene
  que seguir estando, para que la proxima mudanza no lo deje afuera de nuevo.
*/
describe("la vista unica de torneos", () => {
  const board = read("components/torneo/league-board.tsx");
  const css = read("app/app/torneo-menu.css");
  const experience = read("components/arena-experience.tsx");
  const pagina = read("app/app/page.tsx");
  const loader = read("components/arena-experience-loader.tsx");

  it("el podio compacto se ve en toda clasificacion, no solo en las ligas", () => {
    // La condicion original, en `arena-experience.tsx`, era
    // `isLeagueTournament || leagueView === "classification"`, y las dos ramas mostraban el podio.
    assert.match(board, /<PodioCompacto equipos=\{ranking\} onAbrirEquipo=\{onAbrirEquipo\} \/>/);
    assert.doesNotMatch(
      board,
      /torneoEsLiga \? <PodioCompacto/,
      "el podio quedo condicionado a las ligas: en la vista Clasificacion de una copa desaparece"
    );
    // Las clases son las originales, que siguen definidas en globals.css: se ve como se veia.
    assert.match(board, /className="standings-compact league-podium"/);
    assert.match(board, /className="standings-row"/);
  });

  it("la copa por grupos conserva sus dos vistas", () => {
    assert.match(board, /aria-label="Vista de la competicion"/);
    const pestanias = board.slice(board.indexOf('className="tm-pestanias"'));
    const labels = [...pestanias.matchAll(/>\s*(Clasificacion|Eliminatorias)\s*</g)].map((match) => match[1]).slice(0, 2);
    assert.deepEqual(labels, ["Clasificacion", "Eliminatorias"]);
  });

  it("la columna de puntos no se va de la pantalla del telefono", () => {
    // Con las nueve columnas siempre visibles, PUNTOS -la que la mayoria mira- quedaba fuera de la
    // pantalla hasta deslizar. Las secundarias se apagan segun el ancho real del contenedor.
    for (const columna of ["G", "E", "P", "GF", "GC"]) {
      assert.match(
        board,
        new RegExp(`tm-col-sec[^>]*>\\s*${columna}\\s*<`),
        `la columna ${columna} no esta marcada para apagarse en pantalla angosta`
      );
    }
    const query = css.slice(css.indexOf("@container menu-torneo (max-width: 620px)"));
    assert.match(query.slice(0, 200), /\.tm-col-sec/);
    assert.match(query.slice(0, 200), /display:\s*none/);
    // Y la de puntos se marca aparte para que no se apague nunca.
    assert.match(board, /tm-puntos/);
    assert.match(css, /\.tm-puntos/);
  });

  it("se entra al menu de torneos desde la pestaña de la barra de abajo", () => {
    /*
      La pestaña "Torneos" mostraba el torneo activo y nada mas, y el menu estaba a dos toques,
      escondido en Inicio.

      Va como ENLACE con su direccion, no como un cambio de pestaña a mano: eso ultimo dejaba el
      panel cortado cuando se abria despues de cambiar de pestaña.
    */
    /*
      TIENE QUE SER UN `<a>` Y NO UN `<Link>` DE NEXT. Esto es el arreglo del 07/10/2026.

      El dueño reporto que este boton "no funciona". La causa: el panel del menu de torneos se abre desde
      `useState(initialFocus === "torneos")` en `arena-experience.tsx`, un inicializador que corre UNA sola
      vez, cuando la pantalla se monta. Un `<Link>` navega en el cliente sin recargar, asi que la direccion
      cambiaba, el prop `initialFocus` llegaba nuevo... y el estado, ya inicializado, lo ignoraba: el panel
      no se abria nunca. Con un `<a>` el navegador pide la direccion de nuevo, la pantalla se monta otra vez
      y el panel entra como dibujo inicial, que es como fue pensado desde `6afacf1`.

      Lo que esta guarda cuida sigue siendo lo mismo: que el boton exista, que este arriba del contenido y
      que apunte a la direccion correcta. Solo cambio la etiqueta que lo dibuja.
    */
    assert.match(board, /<a className="tm-menu-torneos" href="\/app\?tab=home&foco=torneos">/);
    // Arriba del titulo: es la salida hacia los demas torneos.
    const cuerpo = board.slice(board.indexOf('<div className="tm-torneo">'));
    assert.ok(cuerpo.indexOf("tm-menu-torneos") < cuerpo.indexOf("{cabecera}"));
    assert.match(css, /\.tm-menu-torneos \{/);
    // Y sigue sin formularios, que fue un pedido explicito.
    assert.doesNotMatch(board, /<form[\s>]/);
  });

  it("el foco se abre desde la direccion, no desde un cambio de pestaña", () => {
    // "Abrir el menu despues de cambiar de pestaña dejaba el panel cortado", asi que el foco viaja
    // en la direccion y la pantalla lo lee antes de dibujar.
    assert.match(pagina, /const initialFocus = firstParam\(params\?\.foco\);/);
    assert.match(pagina, /initialFocus \|\|/);
    assert.match(pagina, /initialFocus=\{initialFocus\}/);
    assert.match(loader, /initialFocus\?: string;/);
    assert.match(experience, /const \[tournamentFocus, setTournamentFocus\] = useState\(initialFocus === "torneos"\);/);
  });

  it("la tabla no hereda el ancho minimo de las tablas del panel", () => {
    /*
      `globals.css` tiene una regla generica `table { width: 100%; min-width: 760px }`, que existe
      para las tablas anchas del panel de administracion.

      Sin neutralizarla, la tabla de posiciones mide 760px adentro de un telefono de 360: se ve el
      puesto y el equipo, y PUNTOS queda fuera de la pantalla hasta deslizar de costado. Medido con
      las dos hojas reales: 760px de contenido contra 334px visibles; con `min-width: 0`, 334px
      contra 334px en todos los anchos de telefono.

      Es justo el tipo de choque que no se ve leyendo el componente: las dos reglas son correctas
      por separado.
    */
    assert.match(read("app/globals.css"), /table\s*\{[^}]*min-width:\s*760px/);
    const bloque = css.slice(css.indexOf(".tm-tabla {"), css.indexOf(".tm-tabla {") + 1600);
    assert.notEqual(bloque.indexOf("min-width: 0"), -1, "la tabla de posiciones no neutraliza el min-width global");
  });

  it("la vista de torneos no usa formularios", () => {
    // Fue un pedido explicito: mejorar la parte de torneos sin caer en formularios.
    assert.doesNotMatch(board, /<form[\s>]/);
    assert.doesNotMatch(board, /<(?:input|textarea|select)[\s>]/);
  });

  it("la pantalla se dibuja desde una sola pieza", () => {
    // Una sola copia de la vista: si vuelve a aparecer adentro de `arena-experience.tsx`, hay dos
    // tablas que se pueden desincronizar.
    assert.match(experience, /import \{ LeagueBoard \} from "@\/components\/torneo\/league-board";/);
    assert.doesNotMatch(experience, /function StandingCompact\(/);
    assert.doesNotMatch(experience, /function ClassificationTables\(/);
    assert.doesNotMatch(experience, /function LeagueRoundPanel\(/);
    assert.doesNotMatch(experience, /function CompetitionTabs\(/);
  });
});

/*
  Movimiento e innovacion del menu de torneos.

  Todo lo que sigue suma: ninguna de estas cosas reemplaza algo que ya funcionaba, y todas estan
  detras de una comprobacion -`@supports`, `prefers-reduced-motion`, o la existencia de la API-
  asi que en un navegador que no las tenga la pantalla se ve igual que antes.
*/
describe("el movimiento del menu de torneos", () => {
  const puente = read("lib/view-transition.ts");
  const experience = read("components/arena-experience.tsx");
  const board = read("components/torneo/league-board.tsx");
  const css = read("app/app/torneo-menu.css");

  it("envuelve el cambio de estado con flushSync", () => {
    // Sin `flushSync` React agrupa el cambio, el navegador saca la foto nueva ANTES de que el DOM
    // cambie y la transicion queda vacia. Es el error clasico de esta API.
    assert.match(puente, /flushSync\(cambio\)/);
  });

  it("nunca pierde el cambio por culpa de la animacion", () => {
    // Donde no hay API, o donde el sistema pide menos movimiento, el cambio se aplica igual.
    assert.match(puente, /prefers-reduced-motion: reduce/);
    assert.match(puente, /matchMedia/);
    // Los dos caminos sin animacion: la API no esta (o el sistema pide menos movimiento), y la
    // transicion fallo al arrancar.
    assert.match(puente, /if \(!puedeTransicionar\(\)\) \{\s*cambio\(\);/);
    assert.match(puente, /catch \{\s*cambio\(\);/);
  });

  it("el cambio de pestana es el que se anima", () => {
    assert.match(experience, /latidoAlTocar\(\)/);
    assert.match(experience, /conTransicionDeVista\(\(\) => \{\s*activeRef\.current = next;\s*setActive\(next\);/);
  });

  it("cambiar de fecha y de vista tambien se anima", () => {
    assert.match(board, /conTransicionDeVista\(\(\) => setClaveElegida\(fecha\.key\)\)/);
    assert.match(board, /conTransicionDeVista\(\(\) => onCambiarVista\("classification"\)\)/);
    assert.match(board, /conTransicionDeVista\(\(\) => onCambiarVista\("bracket"\)\)/);
  });

  it("la transicion de vista solo mueve la opacidad", () => {
    // La barra de abajo es fija y entra en la misma foto que el contenido: si la transicion
    // moviera o escalara, la barra se correria con el contenido.
    const bloque = css.slice(css.indexOf("::view-transition-old(root)") - 400);
    const animaciones = bloque.slice(0, 600);
    assert.match(animaciones, /@media \(prefers-reduced-motion: no-preference\)/);
    assert.match(animaciones, /::view-transition-old\(root\)/);
    assert.match(animaciones, /::view-transition-new\(root\)/);
    const fotogramas = css.slice(css.indexOf("@keyframes tm-vista-sale"), css.indexOf("@keyframes tm-vista-entra") + 120);
    assert.doesNotMatch(fotogramas, /transform:/, "la transicion de vista no tiene que mover ni escalar");
  });

  it("las mejoras nuevas estan detras de su comprobacion", () => {
    // Ninguna de estas reemplaza algo: donde no esten, la pantalla se ve como antes.
    assert.match(css, /@supports \(scroll-marker-group: after\)[\s\S]{0,900}::scroll-marker/);
    assert.match(css, /@supports \(content-visibility: auto\)[\s\S]{0,200}content-visibility: auto/);
    assert.match(css, /@supports \(text-box-trim: trim-both\)[\s\S]{0,200}text-box-trim: trim-both/);
    assert.match(css, /interpolate-size: allow-keywords/);
    // Y la tira de fechas sigue siendo la misma tira deslizable de antes.
    assert.match(css, /\.tm-fechas__tira \{[\s\S]{0,200}overflow-x: auto/);
  });

  it("la migracion no toco la barra de abajo ni su orden", () => {
    // La barra vive en `arena-experience.tsx` y en `game-navigation.tsx`, y este trabajo no
    // cambio ninguna de las dos: seis pestañas, en el orden de la maqueta.
    const tabsBlock = experience.slice(experience.indexOf("const tabs:"));
    const labels = [...tabsBlock.matchAll(/label: "(\w+)"/g)].map((match) => match[1]).slice(0, 6);
    assert.deepEqual(labels, ["Inicio", "Partidos", "Torneos", "Equipo", "Canchas", "Profes"]);
    assert.doesNotMatch(css, /\.game-tabbar/, "el CSS del menu de torneos no tiene que tocar la barra de abajo");
  });
});
