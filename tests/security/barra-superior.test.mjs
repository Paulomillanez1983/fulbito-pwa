import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

/**
 * Lee un archivo del repo, SIEMPRE con fin de linea LF.
 *
 * git deja el working copy en CRLF en Windows, y una expresion regular que busca el final de una
 * sentencia (`;\n`) no encuentra nada en un archivo con `;\r\n`. Con la normalizacion el veredicto
 * es el mismo en Windows y en Linux.
 */
function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  LA BARRA DE ARRIBA, EN UNA SOLA FILA

  La barra es un grid de TRES columnas -marca, accesos y la campanita del admin- y la campanita
  tiene `grid-column: 3` escrito a mano. Se probo meter el acceso a Tiendas como un cuarto hijo y
  la barra se abrio en DOS filas: medido con la hoja real a 384 px de ancho, paso de 72 a 122 px de
  alto y la marca y los accesos quedaron superpuestos 130 px. La causa no era el ancho, era la
  cantidad de columnas, y por eso esconder el nombre de la app no arreglaba nada.

  Estas pruebas fijan la forma que si entra: el acceso va DENTRO del grupo, los controles miden
  todos lo mismo en la barra angosta, y el nombre de la app se va solo donde no entra.
*/
describe("la barra de arriba entra en un telefono", () => {
  const css = read("app/globals.css");
  const nav = read("components/game-navigation.tsx");
  const arena = read("components/arena-experience.tsx");
  const menu = read("components/user-menu.tsx");
  const boton = read("components/topbar-store-access.tsx");

  it("el grid de la barra tiene tres columnas, y sigue teniendo tres hijos", () => {
    assert.match(css, /grid-template-columns: minmax\(0, 1fr\) auto auto !important;/);
    assert.match(
      css,
      /\.game-topbar \.admin-realtime--topbar \{\s*\n\s*position: relative !important;[\s\S]{0,400}grid-column: 3 !important;/
    );
    // La barra tiene UN hueco para los accesos. Si alguien le agrega el hueco de `actions` que se
    // probo y se revirtio, el grid vuelve a abrir una segunda fila.
    assert.match(nav, /userMenu: ReactNode;/);
    assert.doesNotMatch(nav, /actions\?: ReactNode;/);
  });

  it("el acceso a Tiendas es un hijo del grupo, no un cuarto hijo del grid", () => {
    assert.match(menu, /<TopbarStoreAccess/);
    assert.match(nav, /<header className="game-topbar">[\s\S]{0,400}\{userMenu\}[\s\S]{0,200}\{adminNotifications\}[\s\S]{0,40}<\/header>/);
  });

  it("en la barra angosta la marca queda como logo y linea de estado", () => {
    // El wordmark pide 98,3 px y a 390 de ancho su columna se queda en 72: se partia en dos lineas.
    assert.match(
      css,
      /@media \(max-width: 430px\) \{\s*\n\s*\.game-topbar \.game-brand strong \{\s*\n\s*display: none !important;/
    );
    // El estado NO se esconde con el nombre: dice si lo que se ve son datos reales o de muestra.
    assert.doesNotMatch(
      css,
      /@media \(max-width: 430px\) \{\s*\n\s*\.game-topbar \.game-brand small \{\s*\n\s*display: none/
    );
  });

  it("los accesos miden todos lo mismo, y el avatar sigue siendo un circulo", () => {
    assert.match(css, /flex: 0 0 40px !important;\s*\n\s*width: 40px !important;/);
    // El avatar queda afuera de la regla del radio: `border-radius: 50%` con `corner-shape:
    // squircle` deja de ser un circulo y pasa a ser una superelipse.
    assert.doesNotMatch(css, /\.game-topbar \.top-user-avatar,\s*\n\s*\.game-topbar \.admin-realtime--topbar \.admin-realtime__button \{\s*\n\s*border-radius/);
  });

  it("el acceso se marca cuando se esta adentro de Tiendas", () => {
    // Tiendas no tiene pestaña propia: la barra de abajo sigue resaltando Inicio, y sin esta marca
    // parecia que la app se habia perdido.
    assert.match(boton, /aria-current=\{storesActive \? "page" : undefined\}/);
    assert.match(arena, /storesActive=\{active === "stores"\}/);
    assert.match(css, /\.game-topbar__acceso\[aria-current="page"\] \{/);
  });

  it("el boton viejo de 'Mi tienda' ya no esta", () => {
    assert.doesNotMatch(css, /\.top-my-store-button \{/);
    assert.doesNotMatch(menu, /MyStoreButton/);
    assert.doesNotMatch(nav, /MyStoreButton/);
  });

  it("el globo de avisos se corta en 99+, y el numero real no se pierde", () => {
    /*
      Pedido del dueño, 08/10/2026: "que notificaciones este preparada para cuando tenga mas de 100
      notificaciones".

      El globo esta anclado con `right: -4px` ARRIBA de la campana, asi que crece hacia la izquierda:
      con tres cifras se estira sobre la campana y el control vecino. Con "99+" nunca pasa de tres
      caracteres, y el numero exacto sigue viajando en el `aria-label`, porque recortar lo que se ve
      no puede recortar lo que se dice.
    */
    assert.match(menu, /totalNotificationCount > 99 \? "99\+" : String\(totalNotificationCount\)/, "el numero visible tiene que cortarse en 99+");
    const bloqueGlobo = menu.slice(menu.indexOf("aria-label={"), menu.indexOf("aria-label={") + 400);
    assert.match(bloqueGlobo, /Más de 99 avisos sin leer/, "el aria-label tiene que decir la cantidad real cuando se corta el visible");
    /* Y la hoja le tiene que dar lugar a los tres caracteres. */
    assert.match(css, /\.game-topbar \.top-notification-button > span \{[\s\S]{0,220}font-variant-numeric: tabular-nums/, "el globo tiene que numerar con ancho fijo para no bailar entre cifras");
    assert.match(css, /\.game-topbar \.top-notification-button > span \{[\s\S]{0,160}min-width: 2[0-9]px/, "el globo necesita ancho minimo para tres caracteres");
  });

  it("la pildora de estado dice la verdad: verde si esta en vivo, ambar si son datos de ejemplo", () => {
    /*
      El defecto: el `small` de la marca era verde SIEMPRE por hoja de estilo, asi que decir "Demo"
      se veia igual de sano que decir "Online". El color contradecia el texto -un aviso de estado que
      siempre dice "todo bien" no avisa nada-.

      Y el dueño pregunto si esa palabra cumple una funcion. Si: `sourceLabel` vale "Online" cuando los
      datos salen de Supabase y "Demo" cuando son de ejemplo. Si cumple, asi que no se saca: se arregla.
    */
    assert.match(nav, /const enVivo = sourceLabel === "Online";/, "el estado tiene que leerse del origen de los datos, no suponerse");
    assert.match(nav, /<small className=\{enVivo \? "is-online" : "is-demo"\}>/, "el estado tiene que llegar al CSS como clase");
    assert.match(css, /\.game-brand small\.is-online \{[\s\S]{0,200}color: var\(--green/, "el estado en vivo va en verde");
    assert.match(css, /\.game-brand small\.is-demo \{[\s\S]{0,200}color: var\(--gold/, "el estado de ejemplo va en ambar, no en verde");
    /* Y el punto de estado toma el color de la pildora, sin repetir el valor. */
    assert.match(css, /\.game-brand small\.is-online::before,[\s\S]{0,120}\.game-brand small\.is-demo::before \{[\s\S]{0,240}background: currentColor;/, "el punto tiene que heredar el color del estado");
    /* No se toca `display`: la palabra se muestra y se esconde por bloques de ancho, y una regla de
       acá que lo fijara ganaria por orden y la mostraria donde el diseño la esconde. */
    const bloquePildora = css.slice(css.indexOf(".game-brand small.is-online,"), css.indexOf(".game-brand small.is-demo {"));
    assert.doesNotMatch(bloquePildora, /display:/, "la pildora no puede fijar su display: eso reviviria la palabra donde el diseño la esconde");
  });

  it("el globo y el punto de la campana nunca se pisan: uno u otro, no los dos", () => {
    /*
      DEFECTO MEDIDO EN EL TELEFONO, 08/10/2026. Palabras del dueño: "notificaciones no se ve bien
      porque tiene como un punto que no deja que se vea bien el num".

      Las cuentas, con `getBoundingClientRect`: el punto mide 8x8 y cae en 266..274; el globo del
      numero mide 19x19 y va de 263 a 282. EL PUNTO QUEDA ENTERO ADENTRO DEL GLOBO y, como va despues
      en el marcado, se pinta encima y le come parte de la cifra.

      La causa es que los dos indicadores viven en la MISMA esquina: el globo se apoya sobre la esquina
      de arriba a la derecha de la campana para leerse como parte del icono, y el punto estaba clavado
      a 4 px de esa misma esquina. No es un problema de tamaño: es que hay dos señales donde entra una.

      Se fija la regla de las guias: una insignia muestra punto O numero, nunca los dos, y el numero
      tiene prioridad porque dice mas. El punto -"hay algo mas que pide atencion: un comprobante, un
      vencimiento"- aparece cuando el globo no esta.
    */
    assert.match(menu, /const mostrarPunto = hayOtraAtencion && totalNotificationCount === 0;/, "el punto tiene que quedar para cuando NO hay numero");
    assert.match(menu, /\{mostrarPunto \? <i aria-hidden="true" className="top-notification-dot" \/> : null\}/, "el punto se tiene que dibujar con la condicion nueva");
    assert.doesNotMatch(menu, /\{hayOtraAtencion \? <i aria-hidden="true" className="top-notification-dot"/, "el punto no puede volver a dibujarse junto al numero");
  });

  it("los iconos de los accesos son mas grandes, mas firmes y con su propio resplandor", () => {
    /*
      Pedido del dueño, 08/10/2026: "busca un upgrade de innovacion de iconos: tienda, soporte,
      notificaciones, etc". Medido: el control mide 40x40 y el icono se dibujaba a 17 px, el 42%.

      Se fija el tamaño nuevo, el trazo mas grueso y el resplandor, y se fija TAMBIEN que los
      resplandores de color que ya existian sobrevivan: una regla propia sobre `box-shadow` en estos
      controles los borraria -`:hover` pesa lo mismo que una clase-, y "prolijidad" no puede costar
      informacion.
    */
    const bloqueIconos = css.slice(css.indexOf(".game-topbar .game-topbar__acceso svg,"));
    assert.match(bloqueIconos, /width: 20px;/, "el icono tiene que pasar de 17 a 20 px");
    assert.match(bloqueIconos, /stroke-width: 2\.1;/, "el trazo tiene que engrosarse: a 17 px con trazo fino se ve empastado");
    assert.match(bloqueIconos, /filter: drop-shadow\(0 0 4px currentColor\);/, "el resplandor tiene que salir del color de cada control, sin colores nuevos que mantener");
    /* Los tres resplandores de color que ya estaban, con la luz nueva sumada. */
    assert.match(bloqueIconos, /\.game-topbar \.game-topbar__acceso:hover,[\s\S]{0,200}0 0 24px rgba\(255, 107, 181, \.22\)/, "se perdio el resplandor magenta de Tiendas");
    assert.match(bloqueIconos, /\.game-topbar \.top-support-button:hover,[\s\S]{0,200}0 0 24px rgba\(52, 201, 255, \.2\)/, "se perdio el resplandor celeste de Soporte");
    assert.match(bloqueIconos, /\.game-topbar \.top-notification-button\.is-approved \{[\s\S]{0,200}0 0 26px rgba\(66, 230, 140, \.2\)/, "se perdio el resplandor verde del comprobante aprobado");
    /* Y se apagan para quien pidio quietud: estas reglas viven DESPUES del bloque general. */
    assert.match(bloqueIconos, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]{0,900}\.game-topbar \.top-notification-button,[\s\S]{0,400}transform: none !important;/, "los controles nuevos tienen que apagarse con movimiento reducido");
  });

  it("el logo de la marca crece adentro de su moneda, sin mover la barra", () => {
    /*
      El dueño pregunto si el logo esta bien o hay que agrandarlo. Medido en el telefono: la moneda
      mide 54x54 y el dibujo quedaba en 44 px, porque se llevaba 4 px de relleno y 1 de borde por lado.
      La caja NO crece -mide lo que el alto de la barra permite, y agrandarla correria los cinco
      accesos-, asi que se le saca relleno y el dibujo pasa a 48 px.
    */
    const bloqueLogo = css.slice(css.indexOf(".game-topbar .game-brand img {"), css.indexOf(".game-brand small.is-online,"));
    assert.match(bloqueLogo, /padding: 2px;/, "el relleno de la moneda tiene que bajar para que el dibujo crezca");
    assert.doesNotMatch(bloqueLogo, /width:\s*\d/, "la caja del logo no puede cambiar de ancho: correria los accesos de la barra");
    assert.doesNotMatch(bloqueLogo, /height:\s*\d/, "la caja del logo no puede cambiar de alto: empujaria el alto de la barra");
  });
});
