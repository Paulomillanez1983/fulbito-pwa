import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8");

/**
 * Se le pregunta al CODIGO, no a los comentarios.
 *
 * Todo este trabajo explica en comentarios el defecto que arregla -el `window.location.reload()`, los
 * titulos duplicados, el precio repetido, los dos formularios- asi que mirar el texto crudo daria un falso
 * positivo: la prueba pasaria por el comentario que describe el problema aunque el codigo volviera a
 * tenerlo. Es la misma precaucion que ya usan `guardar-sin-recargar.test.mjs` y `wizard-aceptacion.test.mjs`.
 */
const sinComentarios = (texto) => texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const asistenteRuta = "components/equipo/alta-de-equipo-pasos.tsx";
const asistente = leer(asistenteRuta);
const asistenteSin = sinComentarios(asistente);
const arena = leer("components/arena-experience.tsx");
const arenaSin = sinComentarios(arena);
const globals = leer("app/globals.css");

/*
 * ---------------------------------------------------------------------------
 * EL DEFECTO QUE ESTA PRUEBA CUSTODIA
 * ---------------------------------------------------------------------------
 *
 * Palabras del dueno: "la pantalla equipo para crearlo debe ser en 4 pasos como cuando el usuario acepta
 * la invitacion". Hasta hoy, quien abria la pestaña "Equipo" sin equipo veia UNA pantalla larga con cuatro
 * defectos medidos: el titulo duplicado (dos cabeceras para la misma zona), el precio repetido, dos
 * formularios pidiendo lo mismo y DOS entradas que creaban un equipo. El asistente de cuatro pasos
 * (`components/equipo/alta-de-equipo-pasos.tsx`, copiado del molde de `invitacion/wizard-de-aceptacion.tsx`)
 * reemplaza ese bloque en `arena-experience.tsx`.
 */
describe("crear un equipo es un asistente de cuatro pasos", () => {
  it("el asistente existe y vive en su propio archivo (tope de peso de arena-experience)", () => {
    assert.ok(existsSync(join(root, asistenteRuta)), `falta ${asistenteRuta}`);
    assert.match(asistente, /export function AltaDeEquipoPasos/, "el asistente no se exporta como componente");
    assert.ok(
      statSync(join(root, "components/arena-experience.tsx")).size < 270000,
      "arena-experience.tsx paso el tope de 270.000 bytes: el asistente tiene que vivir aparte"
    );
  });

  it("son cuatro pasos, siempre montados y ocultos con `hidden`", () => {
    /* Los cuatro pasos NO se desmontan: si el navegador sacara del arbol los campos sin `value` de React,
       lo cargado se perderia. Se dibujan siempre y se muestra uno. */
    const pantallas = (asistenteSin.match(/className="alta-equipo-pasos__paso"/g) ?? []).length;
    assert.equal(pantallas, 4, `el asistente monta ${pantallas} pasos: tienen que ser CUATRO y estar todos montados`);
    for (const indice of [0, 1, 2, 3]) {
      assert.match(
        asistenteSin,
        new RegExp(`hidden=\\{paso !== ${indice}\\}`),
        `el paso ${indice} no se oculta con hidden: o se desmonta (y pierde lo cargado) o se ve siempre`
      );
    }
  });

  it("declara sus cuatro paradas, con la cabecera del molde de la invitacion", () => {
    assert.match(asistenteSin, /const PASOS = \[/, "el asistente no declara sus pasos");
    for (const titulo of ["Tu club", "Tu equipo", "Equipo Pro", "Listo"]) {
      assert.ok(asistente.includes(`titulo: "${titulo}"`), `falta el paso "${titulo}"`);
    }
    /* La forma la fija el molde: "Paso N de 4" + barra, con las clases del alta de torneo. */
    assert.match(asistenteSin, /alta-pasos__cabecera/, "el asistente no usa la cabecera del molde");
    assert.match(asistenteSin, /alta-pasos__barra/, "el asistente no dibuja la barra de progreso");
  });
});

/*
 * ---------------------------------------------------------------------------
 * LOS CUATRO DEFECTOS MEDIDOS: UNO POR UNO
 * ---------------------------------------------------------------------------
 *
 *   1. El TITULO, DOS VECES: "Crea tu equipo" (la cabecera de la pantalla) y "No hay equipo propio" (el
 *      estado vacio) decian lo mismo.
 *   2. El PRECIO, DOS VECES: en la tarjeta del plan y otra vez arriba del selector de metodo.
 *   3. DOS FORMULARIOS pidiendo lo mismo: Nombre/Sigla/Barrio en el alta gratis y otra vez dentro de la
 *      tarjeta Pro.
 *   4. DOS ENTRADAS que creaban un equipo.
 * Y de fondo: guardar RECARGABA la pantalla.
 */
describe("la pestaña Equipo ya no repite lo que decia dos veces", () => {
  it("monta el asistente y se fue el estado vacio con su titulo duplicado", () => {
    assert.match(arenaSin, /<AltaDeEquipoPasos/, "arena-experience no monta el asistente del alta de equipo");
    assert.match(
      arenaSin,
      /import \{ AltaDeEquipoPasos \} from "@\/components\/equipo\/alta-de-equipo-pasos";/,
      "falta el import del asistente"
    );
    assert.doesNotMatch(
      arenaSin,
      /No hay equipo propio/,
      "volvio el estado vacio: repetia el titulo de la cabecera de la pantalla"
    );
    assert.doesNotMatch(arenaSin, /Crea tu equipo/, "volvio el titulo duplicado de la pestaña Equipo");
  });

  it("escribe por la unica puerta que crea equipos, y guardar NO recarga la pantalla", () => {
    assert.match(asistenteSin, /fetch\("\/api\/teams"/, "el asistente no crea el equipo por la API que ya existe");
    assert.doesNotMatch(
      asistenteSin,
      /location\s*\.\s*reload/,
      "volvio la recarga de pantalla: al guardar se borra lo cargado y la pantalla vuelve al inicio"
    );
    /* El equipo se crea UNA sola vez: la guarda hace que volver un paso y seguir no cree dos clubes. */
    assert.match(asistenteSin, /if \(equipo\) return equipo;/, "sin la guarda, volver un paso y seguir crea dos clubes");
  });
});

/*
 * ---------------------------------------------------------------------------
 * LA REGLA DE CSS QUE APAGA LOS CUATRO PASOS APILADOS
 * ---------------------------------------------------------------------------
 *
 * El asistente monta los cuatro pasos y los oculta con `hidden`, pero `hidden` del navegador es una regla
 * de ORIGEN usuario: cualquier `display` de autor le gana SIN IMPORTAR la especificidad. Con el
 * `display: grid` de `.alta-equipo-pasos__paso`, los CUATRO pasos se dibujan apilados y vuelve la pantalla
 * larga -el mismo defecto que este trabajo viene a sacar-. La regla de autor explicita es lo unico que le
 * gana al `display` del contenedor, y va sin `!important` a proposito.
 */
describe("el CSS le gana al `display: grid`: el paso oculto NO se dibuja", () => {
  it("`.alta-equipo-pasos__paso[hidden]` apaga el paso que no se mira", () => {
    assert.match(
      globals,
      /\.alta-equipo-pasos__paso\[hidden\][\s\S]{0,40}\{\s*display:\s*none/,
      "falta `.alta-equipo-pasos__paso[hidden] { display: none }`: con `display: grid` del contenedor, los cuatro pasos se dibujan apilados"
    );
  });

  it("la raiz y el paso usan el molde del asistente de invitacion", () => {
    assert.match(
      globals,
      /\.alta-equipo-pasos \{\s*display: grid;\s*gap: 14px;\s*padding: 4px 0 24px;\s*\}/,
      "la raiz del asistente no copia el molde de `.invitacion-wizard`"
    );
    assert.match(
      globals,
      /\.alta-equipo-pasos__paso \{\s*display: grid;\s*gap: 12px;\s*\}/,
      "el paso no copia el molde de `.invitacion-wizard__paso`"
    );
  });

  it("el pie de NUESTRA raiz no queda pegado al ultimo campo", () => {
    /* `.alta-pasos__pie` es generico; el aire lo sumaba la raiz del wizard de invitacion, que no es la
       nuestra. Aca hace falta decirlo de nuevo. */
    assert.match(
      globals,
      /\.alta-equipo-pasos > \.alta-pasos__pie \{\s*padding:/,
      "falta el pie de esta raiz: queda pegado al ultimo campo"
    );
  });
});

/*
 * ---------------------------------------------------------------------------
 * UN SOLO COBRO, UN SOLO BOTON PRINCIPAL
 * ---------------------------------------------------------------------------
 *
 * El paso 3 NO reescribe el pago: monta `CreatorPaymentCard` con `soloElAlta` -el MISMO formulario de
 * Equipo Pro, sin la tarjeta que repite el precio- y con el equipo ya creado, asi que el cobro no vuelve a
 * pedir nombre, sigla ni barrio. Ese era el formulario duplicado. Y el precio sale SIEMPRE del plan
 * (`formatPaymentMoney`): nunca un numero escrito a mano, que es como aparecia dos veces.
 */
describe("el cobro es el que ya existe, y hay un solo boton principal por pantalla", () => {
  it("reutiliza el formulario de cobro con `soloElAlta` (no hay un segundo formulario)", () => {
    assert.match(asistenteSin, /CreatorPaymentCard/, "el paso de pago no monta el formulario de cobro que ya existe");
    assert.match(asistenteSin, /soloElAlta/, "el cobro no va en modo solo-alta: volveria la tarjeta que repite el precio");
    assert.match(asistenteSin, /equipoFijo|targetId/, "el cobro no recibe el equipo resuelto: volveria a pedir nombre, sigla y barrio");
    assert.doesNotMatch(asistenteSin, /<form/, "el asistente define su propio formulario de cobro: el formulario duplicado");
  });

  it("el precio sale del plan, nunca escrito a mano", () => {
    assert.match(asistenteSin, /formatPaymentMoney\(/, "el precio no sale de la unica fuente");
    assert.match(asistenteSin, /etiquetaDePrimerMes\(/, "la etiqueta de la promo no sale de la unica fuente");
    assert.doesNotMatch(asistenteSin, /17999|17\.999/, "hay un precio escrito a mano: tiene que salir de `formatPaymentMoney`");
  });

  it("un solo boton principal: el asistente declara `principal` y usa `alta-pasos__seguir`", () => {
    assert.match(asistenteSin, /const principal = /, "el asistente no resuelve su boton principal");
    assert.match(asistenteSin, /alta-pasos__seguir/, "el boton principal no usa el boton dorado de la app");
    /* Y cuando no se puede seguir, el motivo se escribe al lado: NUNCA un boton gris. */
    assert.match(asistenteSin, /alta-equipo-pasos__bloqueo/, "no hay donde escribir el motivo cuando el paso no se puede cerrar");
    assert.doesNotMatch(
      asistenteSin,
      /alta-pasos__seguir[^>]*disabled/,
      "volvio el boton principal gris/deshabilitado: si no se puede seguir, se explica junto al boton"
    );
  });
});

/*
 * ---------------------------------------------------------------------------
 * NADIE QUEDA ENCERRADO CUANDO EL PRECIO NO SE PUDO LEER
 * ---------------------------------------------------------------------------
 *
 * EL CASO REAL: los ajustes de precio no se pudieron cargar de la base, asi que `planEquipoPro` llega en
 * `null`. Quien elegia Equipo Pro creaba el club -`elegirPro` lo crea ANTES de pedir la plata- y aterrizaba
 * en el paso de pago, que monta el cobro solo si el plan existe: le quedaba una linea pasiva y NINGUN boton.
 * Volver un paso tampoco ayudaba, porque el paso 2 ya estaba decidido.
 *
 * La salida tiene que ser el camino que no depende de ningun precio. Y tiene que corregir el CAMINO, no solo
 * el paso: el cierre habla distinto segun el camino, y con `pro` diria "tu pago quedo en camino" de un pago
 * que nunca se inicio.
 */
describe("el precio que no se pudo leer no encierra a nadie", () => {
  it("ofrece seguir sin costo cuando el paso de pago no tiene plan", () => {
    assert.match(
      asistenteSin,
      /camino === "pro" && !planEquipoPro/,
      "sin esta salida, quien eligio Pro sin precio queda en el paso de pago sin ningun boton"
    );
    assert.match(
      asistenteSin,
      /etiqueta: "Seguir gratis"/,
      "la salida tiene que ofrecerse con su nombre, no quedar como un boton sin etiqueta"
    );
    /* Y se corrige el camino: el cierre del camino gratis dice la verdad. */
    assert.match(
      asistenteSin,
      /onClick: \(\) => \{\s*setCamino\("gratis"\)/,
      "hay que corregir el CAMINO: con `pro` el cierre diria que el pago quedo en camino, y nunca se inicio"
    );
  });
});
