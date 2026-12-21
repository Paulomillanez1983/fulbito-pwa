import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8").replace(/\r\n/g, "\n");

/**
 * Se le pregunta al CODIGO, no a los comentarios.
 *
 * Todo este trabajo explica en comentarios el defecto que arregla -el `window.location.reload()`, los
 * titulos duplicados, el precio repetido, los dos formularios, el camino "gratis"- asi que mirar el texto
 * crudo daria un falso positivo: la prueba pasaria por el comentario que describe el problema aunque el
 * codigo volviera a tenerlo. Es la misma precaucion que ya usan `guardar-sin-recargar.test.mjs` y
 * `wizard-aceptacion.test.mjs`.
 */
const sinComentarios = (texto) => texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
/*
 * El TEXTO VISIBLE tampoco incluye las clases de CSS ni los `aria-label`: `club-editor-error` es una clase
 * COMPARTIDA de la app (`app/club-ui.css`) y no dice nada al usuario. Para mirar "lo que se lee" se sacan
 * los atributos de clase y etiqueta ademas de los comentarios.
 */
const visible = (texto) => sinComentarios(texto).replace(/(className|aria-label)\s*=\s*"[^"]*"/g, "");

const asistenteRuta = "components/equipo/alta-de-equipo-pasos.tsx";
const asistente = leer(asistenteRuta);
const asistenteSin = sinComentarios(asistente);
const asistenteVisible = visible(asistente);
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
 * defectos medidos: el titulo duplicado, el precio repetido, dos formularios pidiendo lo mismo y DOS
 * entradas que creaban un equipo. El asistente de cuatro pasos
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
    /*
     * LOS TITULOS NOMBRAN LO QUE LA PARADA HACE (16/10/2026). Antes eran "Tu equipo", "Tu equipo",
     * "Equipo Pro", "Listo": el mismo titulo dos veces, y la parada del precio anunciada como "Armá la
     * identidad". El dueno lo pidio asi: que se sepa desde el principio que el paso 3 se paga.
     */
    for (const titulo of ["Tu equipo", "El plan", "El pago", "Listo"]) {
      assert.ok(asistente.includes(`titulo: "${titulo}"`), `falta el paso "${titulo}"`);
    }
    /* La forma la fija el molde: "Paso N de 4" + barra, con las clases del alta de torneo. */
    assert.match(asistenteSin, /alta-pasos__cabecera/, "el asistente no usa la cabecera del molde");
    assert.match(asistenteSin, /alta-pasos__barra/, "el asistente no dibuja la barra de progreso");
    /*
     * Y LA HOJA DE RUTA. La barra dice CUANTO falta; esta lista dice QUE falta. Sin ella, "Paso 1 de 4"
     * recien se entiende cuando ya estas parado en el 3 y viste el precio.
     */
    assert.match(
      asistenteSin,
      /<ol className="alta-pasos__hoja-de-ruta">[\s\S]{0,400}PASOS\.map/,
      "sin la hoja de ruta el usuario no sabe que hay un pago hasta que llega al paso del pago"
    );
  });

  it("los dos metodos de pago son la marca como boton, con el nombre abajo", () => {
    /*
     * Pedido del dueno (16/10/2026): "que sea el logo de Mercado Pago el boton, y abajo diga 'Mercado
     * Pago'. El de transferencia sea un billete de color y abajo diga 'transferencia'. Y que el boton de
     * Mercado Pago se vea bien, porque en el amarillo no se ve muy bien."
     *
     * Lo del amarillo era literal: el logo es azul plano `#00B1EA` y estaba montado sobre el degradado
     * DORADO. La superficie correcta ya existia en la app -`.mercado-pago-submit`-, asi que no se inventa
     * una tercera paleta: se copia la que ya estaba.
     */
    /* El par de metodos se marca a proposito: `.invitacion-wizard__pago-alt` tambien lo usan los botones
       de continuar/cancelar y "ver los datos", que NO son marcas y no tienen que apilarse. */
    const invitacionSin = sinComentarios(leer("components/invitacion/wizard-de-aceptacion.tsx"));
    assert.ok(
      asistenteSin.includes("invitacion-wizard__pago-botones--metodos"),
      "el alta dejo de marcar el par de metodos"
    );
    assert.ok(
      invitacionSin.includes("invitacion-wizard__pago-botones--metodos"),
      "la invitacion dejo de marcar el par de metodos: los dos asistentes volverian a verse distintos"
    );
    /*
     * Y EL NOMBRE VA AFUERA (16/10/2026). Pedido del dueno, textual: "que el boton sea solo el logo de
     * Mercado Pago y el otro solo el billete, y fuera del boton diga 'Mercado Pago' y el otro
     * 'Transferencia', en pequeno".
     */
    assert.match(
      asistenteSin,
      /<button[\s\S]{0,420}<MercadoPagoBrandMark \/>[\s\S]{0,120}<\/button>\s*<small>Mercado Pago<\/small>/,
      "la leyenda de Mercado Pago volvio adentro del boton: el boton tiene que ser la marca, y el nombre ir afuera"
    );
    assert.match(
      asistenteSin,
      /<small>Transferencia<\/small>/,
      "la leyenda de Transferencia tiene que vivir afuera del boton"
    );
    assert.match(
      globals,
      /\.invitacion-wizard__pago-botones--metodos \.mp-brandmark > :not\(img\)\s*\{\s*display:\s*none;/,
      "la marca de Mercado Pago volvio a mostrar su leyenda adentro: el boton ya no es solo el logo"
    );
    assert.match(
      globals,
      /\.invitacion-wizard__pago-botones--metodos \.invitacion-wizard__metodo > button\.alta-pasos__seguir\s*\{[\s\S]{0,320}linear-gradient\(180deg, #ffffff, #effaff\)/,
      "Mercado Pago volvio a apoyar el logo azul sobre el dorado: es justo lo que no se veia bien"
    );
    /*
     * Y UN METODO POR VEZ. Palabras del dueno: "que si se presiona transferencia desaparezca lo de pago
     * por mercadopago, y que si el usuario vuelve atras desde transferencia vuelva donde esta tambien
     * mercadopago". Elegir es comprometerse con uno, y la puerta de vuelta tiene que existir.
     */
    assert.match(
      asistenteSin,
      /!consolaDePago \? \(/,
      "al elegir un metodo la pareja de botones tiene que esconderse: si no, se ven los dos metodos a la vez"
    );
    assert.match(
      asistenteSin,
      /Volver a los métodos de pago/,
      "sin la puerta de vuelta, quien abre la transferencia queda encerrado en ella"
    );
  });
});

/*
 * ---------------------------------------------------------------------------
 * LOS CUATRO DEFECTOS MEDIDOS: UNO POR UNO
 * ---------------------------------------------------------------------------
 *
 *   1. El TITULO, DOS VECES.
 *   2. El PRECIO, DOS VECES: en la tarjeta del plan y otra vez arriba del selector de metodo.
 *   3. DOS FORMULARIOS pidiendo lo mismo: Nombre/Sigla/Barrio en el alta y otra vez dentro de la tarjeta Pro.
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
    assert.doesNotMatch(arenaSin, /No hay equipo propio/, "volvio el estado vacio");
    assert.doesNotMatch(arenaSin, /Crea tu equipo/, "volvio el titulo duplicado de la pestaña Equipo");
  });

  it("escribe por la unica puerta que crea equipos, y guardar NO recarga la pantalla", () => {
    assert.match(asistenteSin, /fetch\("\/api\/teams"/, "el asistente no crea el equipo por la API que ya existe");
    assert.doesNotMatch(
      asistenteSin,
      /location\s*\.\s*reload/,
      "volvio la recarga de pantalla: al guardar se borra lo cargado y la pantalla vuelve al inicio"
    );
    /* El equipo se crea UNA sola vez: la guarda hace que volver un paso y seguir no cree dos equipos. */
    assert.match(asistenteSin, /if \(equipo\) return equipo;/, "sin la guarda, volver un paso y seguir crea dos equipos");
  });
});

/*
 * ---------------------------------------------------------------------------
 * LA REGLA DE CSS QUE APAGA LOS CUATRO PASOS APILADOS
 * ---------------------------------------------------------------------------
 *
 * El asistente monta los cuatro pasos y los oculta con `hidden`, pero `hidden` del navegador es una regla
 * de ORIGEN usuario: cualquier `display` de autor le gana. Con el `display: grid` de `.alta-equipo-pasos__paso`,
 * los CUATRO pasos se dibujan apilados. La regla de autor explicita es lo unico que le gana al `display`.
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
    assert.match(
      globals,
      /\.alta-equipo-pasos > \.alta-pasos__pie \{\s*padding:/,
      "falta el pie de esta raiz: queda pegado al ultimo campo"
    );
  });
});

/*
 * ---------------------------------------------------------------------------
 * EL PASO 3 DIBUJA SUS DOS BOTONES (13/10/2026)
 * ---------------------------------------------------------------------------
 *
 * ESTE ERA EL DEFECTO QUE EL DUENO VIO EN SU TELEFONO: el paso 3 NO TENIA NINGUN BOTON. La causa raiz: el
 * asistente avisaba `fulbito:open-payment-plan` SIN `metodo`, asi que el formulario dejaba `metodoFijo` en
 * `null`; y como el equipo viaja resuelto (`equipoFijo`), el selector de metodo se ESCONDE
 * (`payment-plan-forms.tsx:453`) y con el se iba el unico boton. La pantalla quedaba MUDA.
 *
 * El molde correcto es el de la invitacion (`wizard-de-aceptacion.tsx:1578-1584`): DOS botones en el cuerpo.
 *   - "Mercado Pago" arranca el pago DIRECTO (`iniciarCheckoutEquipoPro`), sin montar la consola.
 *   - "Transferencia" monta la consola compartida CON el metodo, que es lo que hace aparecer el boton de enviar.
 */
describe("el paso 3 dibuja sus dos botones y arranca el pago", () => {
  it("dibuja los dos metodos en el cuerpo (Mercado Pago y Transferencia)", () => {
    assert.match(asistenteSin, /invitacion-wizard__pago-botones/, "el paso 3 no dibuja los dos botones del molde");
    assert.match(asistenteSin, /<MercadoPagoBrandMark/, "falta el boton de Mercado Pago del paso 3");
    assert.match(asistenteSin, /Transferencia/, "falta el boton de Transferencia del paso 3");
    /* Los dos botones viven EN EL PASO 3 (dentro de su seccion de cobro). */
    assert.match(asistenteSin, /alta-equipo-pasos__cobro/, "los botones no estan en la seccion de cobro del paso 3");
  });

  it("Mercado Pago arranca DIRECTO por `iniciarCheckoutEquipoPro` (no por el formulario)", () => {
    assert.match(asistenteSin, /iniciarCheckoutEquipoPro\(/, "Mercado Pago no arranca el pago directo");
    /* Mientras arranca, la pantalla lo dice y bloquea el doble toque; si falla, el motivo no queda mudo. */
    assert.match(asistenteSin, /abriendoPago/, "no hay estado de espera: el doble toque no queda bloqueado");
    assert.match(asistenteVisible, /Te estamos llevando a Mercado Pago/, "no se avisa que el pago esta arrancando");
    assert.match(asistenteSin, /setBloqueo\(/, "un pago que falla tiene que escribir su motivo");
  });

  it("si Mercado Pago no esta disponible, no queda un boton muerto", () => {
    assert.match(asistenteSin, /canUseMercadoPagoCheckout\(/, "no se consulta si Mercado Pago esta disponible");
    assert.match(asistenteSin, /mercadoPagoDisponible/, "el paso no guarda el resultado de disponibilidad");
  });

  it("la Transferencia emite el evento CON `metodo` (lo que faltaba para que aparezca el boton de enviar)", () => {
    assert.match(
      asistenteSin,
      /metodo: "transferencia"/,
      "el evento del paso de transferencia no lleva `metodo`: el boton de enviar no aparece (pantalla sin accion)"
    );
    assert.match(asistenteSin, /fulbito:open-payment-plan/, "no se abre el formulario de pago que ya existe");
  });
});

/*
 * ---------------------------------------------------------------------------
 * EQUIPO PRO NO SE CREA ANTES DE PAGAR (13/10/2026)
 * ---------------------------------------------------------------------------
 *
 * Palabras del dueno: "si el usuario no paga, vuelve a la aplicacion y el equipo esta creado, y no deberia
 * estar creado". El defecto era `elegirPro()`: llamaba a `crearEquipo()` (`POST /api/teams`) ANTES de
 * arrancar el checkout, asi que quien abria Mercado Pago y lo abandonaba volvia con un equipo creado, como si
 * fuera gratis.
 *
 * Ahora el equipo viaja en el `fulfillmentDraft` de la preferencia y lo materializa el SERVIDOR recien al
 * aprobarse el pago (`materializeDraftTarget`, en `lib/payment-fulfillment.ts`), colgando el derecho de
 * Equipo Pro (`account_entitlements` con `target_type = 'team'`) en la MISMA aprobacion.
 */
describe("Equipo Pro no se crea antes de pagar", () => {
  it("elegir Pro NO crea el equipo: solo avanza al paso de pago", () => {
    const elegirPro = asistenteSin.match(/function elegirPro\(\)[\s\S]*?\n  \}/)?.[0] ?? "";
    assert.ok(elegirPro, "no se pudo leer `elegirPro` en el asistente");
    assert.doesNotMatch(
      elegirPro,
      /crearEquipo|fetch\("\/api\/teams"/,
      "elegir Pro volvio a crear el equipo ANTES de pagar: quien abandona Mercado Pago queda con un equipo creado"
    );
  });

  it("el checkout de Mercado Pago viaja con el borrador y SIN equipo creado", () => {
    assert.match(
      asistenteSin,
      /iniciarCheckoutEquipoPro\(\{[\s\S]{0,400}targetId: null/,
      "el checkout vuelve a viajar con el equipo resuelto: hay que arrancarlo SIN `targetId`"
    );
    assert.match(
      asistenteSin,
      /fulfillmentDraft: \{[\s\S]{0,200}kind: "team"/,
      "el checkout no lleva el borrador del equipo: el servidor no tendria que materializar"
    );
  });

  it("al volver sin pagar, la pestaña Equipo ofrece continuar o cancelar el pago", () => {
    /* El aviso se REUSA: la MISMA pieza del asistente de invitacion resuelve el pago pendiente. */
    assert.match(
      arenaSin,
      /pagoPendiente=\{pagoPendienteEquipoPro\(data\.paymentRequests/,
      "la pestaña Equipo no resuelve el pago pendiente: quien vuelve sin pagar no tiene como continuarlo"
    );
    assert.match(asistenteSin, /continuarPagoPendiente/, "no hay forma de continuar el pago pendiente");
    assert.match(asistenteSin, /cancelarPagoPendiente/, "no hay forma de cancelar el pago pendiente");
    assert.match(asistenteVisible, /Continuar el pago/, "falta el boton 'Continuar el pago'");
    assert.match(asistenteVisible, /Cancelar el pago/, "falta el boton 'Cancelar el pago'");
    /* Continuar reabre el MISMO checkout; cancelar usa la ruta de cancelacion que ya existe. */
    assert.match(asistenteSin, /abrirCheckoutDePago/, "continuar el pago no reabre el checkout existente");
    assert.match(
      asistenteSin,
      /cancelRememberedMercadoPagoCheckout/,
      "cancelar el pago no llama a la ruta de cancelacion que ya existe"
    );
  });
});

/*
 * ---------------------------------------------------------------------------
 * EL COBRO ES EL COMPARTIDO, Y HAY UN SOLO BOTON PRINCIPAL POR PANTALLA
 * ---------------------------------------------------------------------------
 *
 * El paso 3 NO reescribe el pago: para la transferencia monta la MISMA consola de pago que la invitacion
 * (`PaymentConsole`, con `planCodes=["team_pro"]`), y el formulario compartido sigue en modo "solo alta"
 * (`soloElAlta`). El precio sale SIEMPRE del plan (`formatPaymentMoney`): nunca un numero escrito a mano.
 */
describe("el cobro es el que ya existe, y hay un solo boton principal por pantalla", () => {
  it("reutiliza la consola de pago compartida (no un segundo formulario de cobro)", () => {
    assert.match(asistenteSin, /PaymentConsole/, "el paso de pago no monta la consola de pago compartida");
    assert.match(asistenteSin, /planCodes=\{\["team_pro"\]\}/, "la consola no queda acotada a Equipo Pro");
    assert.match(asistenteSin, /id="alta-equipo-pro-pago"/, "falta el ancla hacia la consola de transferencia");
    assert.match(asistenteSin, /targetId/, "el cobro no recibe el equipo resuelto: volveria a pedir nombre, sigla y barrio");
    assert.doesNotMatch(asistenteSin, /<form/, "el asistente define su propio formulario de cobro: el formulario duplicado");
    /* `soloElAlta` sigue siendo el modo de alta del formulario compartido: se conserva el mecanismo. */
    assert.match(
      leer("components/payment-plan-forms.tsx"),
      /soloElAlta/,
      "se perdio `soloElAlta` en el formulario compartido: volveria la tarjeta que repite el precio"
    );
  });

  it("el precio sale del plan, nunca escrito a mano", () => {
    assert.match(asistenteSin, /formatPaymentMoney\(/, "el precio no sale de la unica fuente");
    assert.match(asistenteSin, /etiquetaDePrimerMes\(/, "la etiqueta de la promo no sale de la unica fuente");
    assert.doesNotMatch(asistenteSin, /17999|17\.999/, "hay un precio escrito a mano: tiene que salir de `formatPaymentMoney`");
  });

  it("un solo boton principal: el asistente declara `principal` y usa `alta-pasos__seguir`", () => {
    assert.match(asistenteSin, /const principal = /, "el asistente no resuelve su boton principal");
    assert.match(asistenteSin, /alta-pasos__seguir/, "el boton principal no usa el boton dorado de la app");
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
 * NO HAY CAMINO "GRATIS": EL CLUB ES GRATIS, EL EQUIPO PAGA (13/10/2026)
 * ---------------------------------------------------------------------------
 *
 * El dueno fue explicito: "el equipo pro [...] son los unicos que nos dan el ingreso economico". El equipo
 * se crea y despues activa Equipo Pro: el equipo existe sin Pro y NO puede competir hasta activarlo
 * (HTTP 402 `team_pro_required`). Por eso NO existe un camino "gratis" como ELECCION de plan.
 */
describe("el alta se puede terminar sin pagar (21/12/2026)", () => {
  it("el paso del plan ofrece una salida sin pagar, con boton propio y secundario", () => {
    assert.match(asistenteSin, /Crear mi equipo sin pagar/, "no hay forma de crear el equipo sin pagar");
    assert.match(asistenteSin, /continuarSinPro\(\)/, "el boton no usa la funcion que crea el equipo sin Pro");
    assert.match(asistenteSin, /className="alta-equipo-pasos__sinpro-boton"/, "la salida sin pagar perdio su boton propio");
  });

  it("el boton principal sigue siendo activar Equipo Pro", () => {
    assert.match(asistenteSin, /Activar Equipo Pro/, "se perdio el boton principal de pago");
  });
});

/*
 * ---------------------------------------------------------------------------
 * EL PASO 3 SIN PRECIO NO DEJA A NADIE ENCERRADO
 * ---------------------------------------------------------------------------
 *
 * Cuando `planEquipoPro` llega en `null` -los ajustes de precio no se pudieron leer- el paso de pago no puede
 * montar los dos metodos. La salida honesta es "Continuar" hacia el cierre, diciendo con todas las letras que
 * el equipo quedo creado SIN Equipo Pro y no puede competir hasta activarlo.
 */
describe("el precio que no se pudo leer no encierra a nadie", () => {
  it("ofrece Continuar cuando el paso de pago no tiene plan", () => {
    assert.match(
      asistenteSin,
      /paso === 2 && !planEquipoPro/,
      "sin esta salida, quien eligio Pro sin precio queda en el paso de pago sin ningun boton"
    );
    assert.match(
      asistenteSin,
      /etiqueta: "Continuar"/,
      "la salida tiene que ofrecerse con su nombre, no quedar como un boton sin etiqueta"
    );
  });

  it("dice que el equipo quedo creado sin Equipo Pro y no puede competir", () => {
    assert.match(asistenteVisible, /no puede competir hasta activarlo/, "no se dice que el equipo no puede competir sin Pro");
    assert.doesNotMatch(asistenteVisible, /nada que pagar/i, "la salida honesta no puede hablar de 'nada que pagar'");
  });
});

/*
 * ---------------------------------------------------------------------------
 * "CLUB" NO ES UN EQUIPO (13/10/2026)
 * ---------------------------------------------------------------------------
 *
 * El club es la INSTITUCION (`professors.kind='institucion'`); un equipo es `teams`. Este asistente crea un
 * EQUIPO, asi que sus textos visibles dicen "equipo". La palabra "club" no puede quedar en ningun texto que
 * se lea (si puede quedar en comentarios que explican historia, o en la clase de CSS `club-editor-error`).
 */
describe("el asistente dice 'equipo', no 'club'", () => {
  it("no queda la palabra club en el texto visible", () => {
    const restos = asistenteVisible.split("\n").filter((linea) => /club/i.test(linea));
    assert.deepEqual(restos, [], `quedaron textos visibles con "club": ${restos.join(" | ")}`);
  });
});

/*
 * ---------------------------------------------------------------------------
 * EL PASO 3 NO VUELVE A DECIR EL PRECIO
 * ---------------------------------------------------------------------------
 *
 * EL DEFECTO, MEDIDO (13/10/2026): el camino de Transferencia monta la consola de pago al pie del paso 3.
 * Esa consola trae, ARRIBA, su encabezado ("Activa identidad premium") y la tarjeta de marca del plan CON EL
 * PRECIO — que el paso 2 ya dijo. La invitacion ya tenia este arreglo, pero estaba atado a su propio
 * contenedor (`.invitacion-wizard__pago`), asi que el alta de equipo lo esquivaba por clase, sin querer:
 * la pantalla no compartia el selector, no estaba exento por decision.
 *
 * El paso 3 monta la consola en `.alta-equipo-pasos__pago`, y esa clase tiene que apagar las DOS piezas.
 * Si esta prueba se cae, el precio vuelve a aparecer dos veces: el defecto que este asistente vino a sacar.
 */
describe("el paso 3 no repite el precio que el paso 2 ya dijo", () => {
  it("la consola del alta apaga el encabezado y la tarjeta del plan", () => {
    assert.match(
      asistenteSin,
      /className="alta-equipo-pasos__pago"/,
      "el paso 3 no monta la consola en su propio contenedor: sin el, no hay selector que apague el precio"
    );
    assert.match(
      globals,
      /\.alta-equipo-pasos__pago \.payment-console__head/,
      "falta apagar el encabezado de la consola: vuelve \"Activa identidad premium\" sobre una decision ya tomada"
    );
    assert.match(
      globals,
      /\.alta-equipo-pasos__pago \.payment-plan-card__summary/,
      "falta apagar la tarjeta del plan: el precio vuelve a aparecer, dos veces en la misma pantalla"
    );
    /* Y el contenedor necesita el aire del `scrollIntoView`, igual que el de la invitacion. */
    assert.match(
      globals,
      /\.alta-equipo-pasos__pago \{[^}]*margin-top:/,
      "el contenedor de la consola no tiene margen: el paso 3 hace scroll hacia ahi y queda pegado arriba"
    );
    /* El arreglo de la invitacion NO se puede haber perdido al ampliar la regla. */
    assert.match(
      globals,
      /\.invitacion-wizard__pago \.payment-console__head/,
      "se perdio el apagado de la invitacion al ampliar la regla"
    );
  });
});

/*
 * ---------------------------------------------------------------------------
 * CON UN PAGO EN CURSO NO SE CREA NADA: NI EL PASO 1 (13/10/2026)
 * ---------------------------------------------------------------------------
 *
 * Palabras del dueno, sobre una captura: "no deberia aparecer la parte de creacion del equipo si hay un
 * pago en curso". Quien vuelve de Mercado Pago sin pagar -o dejo el comprobante de transferencia- no tiene
 * equipo: lo que tiene es un pago abierto. El asistente NO puede mostrarle el paso 1 ("¿Como se llama tu
 * equipo?", con sus campos y su "Seguir") al lado del aviso de pago pendiente: son dos verdades opuestas en
 * la misma pantalla. El asistente devuelve ANTES, y solo el bloque del pago, con sus dos salidas.
 */
describe("con un pago en curso, el asistente no muestra ningun paso del alta", () => {
  it("devuelve SOLO el bloque del pago pendiente, antes de los pasos", () => {
    /* La guarda vive ANTES del `return` que monta los cuatro pasos. */
    const guarda = asistenteSin.match(/if \(pendienteVisible && pagoPendiente\)[\s\S]*?\n  \}/)?.[0] ?? "";
    assert.ok(guarda, "falta la guarda: con un pago en curso el asistente no se abstiene de mostrar los pasos");
    assert.match(guarda, /alta-equipo-pasos__pendiente/, "la guarda no devuelve el bloque del pago pendiente");
    /* Ni cabecera "Paso N de 4", ni los campos (nombre/sigla/barrio), ni el pie con su boton principal. */
    assert.doesNotMatch(
      guarda,
      /alta-equipo-pasos__paso|alta-pasos__cabecera|principal/,
      "con un pago en curso no se puede montar ningun paso, ni su cabecera, ni el boton principal"
    );
    /* Y las DOS salidas del pedido del dueno siguen ahi, con su confirmacion. */
    assert.match(guarda, /Continuar el pago/, "falta 'Continuar el pago' en el bloque del pago pendiente");
    assert.match(guarda, /Cancelar el pago/, "falta 'Cancelar el pago' en el bloque del pago pendiente");
    assert.match(guarda, /Sí, cancelar el pago/, "falta la confirmacion '¿Cancelar el pago pendiente?'");
    /* "Volver" de la confirmacion vuelve a los dos botones, no al formulario: no toca el `paso`. */
    assert.doesNotMatch(guarda, /setPaso\(/, "el 'Volver' de la confirmacion no puede llevar al formulario del alta");
  });

  it("el aviso del pago pendiente NO se repite adentro de los pasos", () => {
    /* Una sola fuente: el aviso vive en la guarda, no otra vez entre los pasos. */
    const repeticiones = (asistenteSin.match(/alta-equipo-pasos__pendiente/g) ?? []).length;
    assert.equal(repeticiones, 1, `el bloque del pago pendiente se dibuja ${repeticiones} veces: tiene que ser UNA`);
  });
});

/*
 * ---------------------------------------------------------------------------
 * MERCADO PAGO SIGUE SIN CREAR EL EQUIPO ANTES DE PAGAR (13/10/2026)
 * ---------------------------------------------------------------------------
 *
 * Es el camino que el dueno reporto: quien abre el checkout y lo abandona NO puede volver con un equipo
 * creado. Se fija que su handler no cree el equipo por `POST /api/teams`: viaja en el borrador y lo
 * materializa el servidor recien al aprobarse el pago.
 */
describe("el camino de Mercado Pago sigue sin crear el equipo antes de pagar", () => {
  it("`pagarConMercadoPago` no llama a `crearEquipo` ni a `POST /api/teams`", () => {
    const mp = asistenteSin.match(/function pagarConMercadoPago\(\)[\s\S]*?\n  \}/)?.[0] ?? "";
    assert.ok(mp, "no se pudo leer `pagarConMercadoPago` en el asistente");
    assert.doesNotMatch(
      mp,
      /crearEquipo|fetch\("\/api\/teams"/,
      "el checkout de Mercado Pago volvio a crear el equipo antes de pagar: quien abandona queda con un equipo creado"
    );
    assert.match(mp, /targetId: null/, "el checkout de Mercado Pago no viaja sin `targetId`");
  });
});

/*
 * ---------------------------------------------------------------------------
 * LA APROBACION MANUAL TAMBIEN MATERIALIZA EL BORRADOR (13/10/2026)
 * ---------------------------------------------------------------------------
 *
 * La asimetria que habia que sacar: `materializeDraftTarget` solo materializaba borradores de Mercado Pago,
 * asi que la Transferencia -que aprueba el admin a mano en `api/admin/payment-requests/review`- necesitaba
 * el equipo YA creado para colgar el derecho de Equipo Pro. Ahora la materializacion mira el BORRADOR, no
 * el proveedor: dentro de la MISMA aprobacion (`fulfillApprovedPayment`) el equipo nace al aprobarse el
 * pago en cualquiera de los dos canales. Sin borrador -los pagos ya aprobados, las acreditaciones a mano de
 * `api/admin/grants`, los otros planes- no cambia nada: sale por donde siempre.
 */
describe("la aprobacion manual materializa el borrador, como Mercado Pago", () => {
  it("la materializacion dejo de estar atada al proveedor Mercado Pago", () => {
    const sin = sinComentarios(leer("lib/payment-fulfillment.ts"));
    assert.match(sin, /async function materializeDraftTarget/, "no existe la materializacion del borrador");
    assert.doesNotMatch(
      sin,
      /if \(existing\.payment_provider !== "mercadopago"\) return existing;/,
      "la materializacion sigue atada a Mercado Pago: la Transferencia no podria diferir el equipo hasta el pago"
    );
    assert.match(
      sin,
      /if \(existing\.payment_provider !== "mercadopago" && !draft\) return existing;/,
      "la guarda no deja materializar el borrador de la transferencia, o no deja intactos los pagos sin borrador"
    );
     /* La idempotencia sigue siendo la misma del camino pago: el equipo se busca por `slug` antes de crear otro. */
     assert.match(
       sin,
       /\.from\("teams"\)[\s\S]{0,120}\.eq\("slug", slug\)/,
       "se perdio la idempotencia por slug: un reintento de la aprobacion podria crear dos equipos"
     );
   });
 });

/*
 * ---------------------------------------------------------------------------
 * EL PASO 3 DE TRANSFERENCIA TIENE UN SOLO ESTADO (13/10/2026)
 * ---------------------------------------------------------------------------
 *
 * Palabras del dueno, sobre su telefono: "cuando pongo 'pagar con transferencia' y envio el documento de
 * la transferencia, se abren no se que tipo de verificaciones. Hay algo raro ahi". La pantalla mostraba
 * TRES estados contradictorios a la vez:
 *
 *   1. el chip "Fulbito revisa el comprobante" (la tarjeta del plan, `payment-plan-card-shell.tsx`);
 *   2. la tarjeta "SOLICITUD EN REVISION" con "Preparar nuevo intento" (`CheckoutPendingReset`), y
 *   3. el formulario de transferencia ("Nota: alias desde donde pagaste" y su boton de enviar), invitando
 *      a mandar OTRO comprobante.
 *
 * La causa: esas dos primeras piezas se encienden con CUALQUIER solicitud pendiente del usuario -incluida
 * una de OTRO intento anterior-, y la tercera convivia con ellas. El paso 3 del alta tiene que tener UN
 * solo estado, y estos tests lo fijan. El acotado es del alta: ver el describe de la invitacion, abajo.
 */
describe("el paso 3 de transferencia tiene un solo estado", () => {
  it("monta UNA sola consola y cada bloque lleva su condicion completa", () => {
    const consolas = (asistenteSin.match(/<PaymentConsole/g) ?? []).length;
    assert.equal(consolas, 1, `el paso 3 monta ${consolas} consolas de pago: tiene que ser UNA`);
    /* El aviso, solo con el comprobante enviado EN esta pantalla; el formulario, solo sin ese envio. */
    assert.match(asistenteSin, /consolaDePago && pagoDeEsteIntento \?/, "falta la guarda del aviso de 'en revision'");
    assert.match(asistenteSin, /consolaDePago && !pagoDeEsteIntento \?/, "falta la guarda del formulario de transferencia");
  });

  it("el aviso de 'en revision' NO convive con el formulario que invita a enviar otro", () => {
    const inicioAviso = asistenteSin.indexOf("consolaDePago && pagoDeEsteIntento ?");
    const inicioFormulario = asistenteSin.indexOf("consolaDePago && !pagoDeEsteIntento ?");
    assert.ok(inicioAviso > -1 && inicioFormulario > inicioAviso, "no se pudieron ubicar los dos estados del paso 3");
    const aviso = asistenteSin.slice(inicioAviso, inicioFormulario);
    /* Ni la consola -con su ProofField, su boton de enviar y su CheckoutPendingReset-, ni el boton de otro contexto. */
    assert.doesNotMatch(
      aviso,
      /<PaymentConsole|ProofField|CheckoutPendingReset|Preparar nuevo intento/,
      "el aviso de 'en revision' trae el formulario o el boton de otro contexto: vuelven los estados contradictorios"
    );
    /* La salida que SI corresponde: los datos de la transferencia, a pedido. */
    assert.match(aviso, /InlinePaymentAccount/, "el aviso no ofrece ver los datos de la transferencia");
    assert.match(aviso, /Ver los datos de la transferencia/, "falta el boton para ver los datos de la transferencia");
  });

  it("el aviso de 'en revision' sale del envio de ESTA pantalla, no de un pago previo", () => {
    /* El estado nace del evento que publica la consola al enviar, no de `data.paymentRequests`. */
    assert.match(asistenteSin, /pagoDeEsteIntento/, "no hay estado para el comprobante enviado en esta pantalla");
    assert.match(asistenteSin, /fulbito:payment-request-created/, "el asistente no escucha el envio del comprobante");
    /* Y los textos de las otras piezas NO se reintroducen en el alta: son de otro contexto, o redundantes. */
    assert.doesNotMatch(asistenteVisible, /Preparar nuevo intento/, "volvio 'Preparar nuevo intento' al alta");
    assert.doesNotMatch(asistenteVisible, /Fulbito revisa el comprobante/, "volvio el chip de la tarjeta al alta");
    assert.doesNotMatch(asistenteVisible, /pago pendiente para este plan/, "volvio la linea de 'ya tenes un pago pendiente'");
  });

  it("la consola de transferencia no ve los pendientes de OTRO intento", () => {
    /* El acotado: se le entrega una copia de `data` sin pendientes, para que `CheckoutPendingReset` y el
       chip de la tarjeta no se enciendan solos en la pantalla recien abierta. Ver `datosDeLaConsola`. */
    assert.match(asistenteSin, /datosDeLaConsola/, "no existe el acotado de los pendientes previos");
    assert.match(asistenteSin, /isRequestPending/, "el acotado no filtra por solicitud pendiente");
    assert.match(asistenteSin, /<PaymentConsole data=\{datosDeLaConsola\}/, "la consola no usa el `data` acotado");
    assert.doesNotMatch(
      asistenteSin,
      /<PaymentConsole data=\{data\}/,
      "la consola del alta sigue leyendo `data` crudo: un pago de otro intento la vuelve a encender"
    );
  });
});

/*
 * ---------------------------------------------------------------------------
 * LA INVITACION CONSERVA SU 'PREPARAR NUEVO INTENTO' (13/10/2026)
 * ---------------------------------------------------------------------------
 *
 * El acotado de arriba es SOLO del alta. La invitacion (`arena-experience.tsx`, seccion
 * `#invitacion-pro-pago`) monta la MISMA consola y SI necesita la salida para un pago manual que quedo en
 * revision: `CheckoutPendingReset` con su "Preparar nuevo intento". Por eso la pieza compartida no se toco
 * y la invitacion sigue pasando `data` tal cual.
 */
describe("la invitacion conserva su pago manual en revision", () => {
  it("`CheckoutPendingReset` sigue ofreciendo 'Preparar nuevo intento'", () => {
    const utils = leer("components/payment-plan-form-utils.tsx");
    assert.match(utils, /export function CheckoutPendingReset/, "se perdio la pieza compartida del pago pendiente");
    assert.match(utils, /pending_review/, "la pieza compartida dejo de mirar el pago manual en revision");
    assert.match(utils, /Preparar nuevo intento/, "se perdio la salida de la invitacion para un pago en revision");
    assert.match(utils, /Ya recibimos esta solicitud/, "se perdio el aviso de 'ya recibimos' de la pieza compartida");
  });

  it("la consola compartida sigue montando la pieza del pago pendiente", () => {
    const forms = leer("components/payment-plan-forms.tsx");
    assert.match(
      forms,
      /<CheckoutPendingReset request=\{existingRequest\} onCancelled=\{onCancelled\} \/>/,
      "la consola compartida dejo de montar la pieza del pago pendiente: la invitacion perderia su 'Preparar nuevo intento'"
    );
  });

  it("la invitacion monta el cobro con `data` tal cual, sin el acotado del alta", () => {
    /*
     * DESDE EL 16/10/2026 LA INVITACION MONTA EL ASISTENTE EN MODO `soloPago`, y no la consola pelada: el
     * dueno pidio que el metodo de pago del Equipo Pro sea el mismo en todas las pantallas. Lo que este
     * custodio cuida NO cambio: que la invitacion le pase `data` TAL CUAL -y no el acotado `datosDeLaConsola`
     * que el asistente arma para su propia consola-, porque aca el plan y el equipo los resuelve la pantalla.
     */
    assert.match(
      arenaSin,
      /id="invitacion-pro-pago"[\s\S]{0,1200}soloPago/,
      "la invitacion dejo de montar el cobro compartido, o perdio el modo `soloPago`"
    );
    assert.match(
      arenaSin,
      /equipoExistente=\{proParaEquipo\}/,
      "la invitacion no le dice al cobro sobre que equipo se esta pagando"
    );
    assert.doesNotMatch(arenaSin, /datosDeLaConsola/, "el acotado del alta se colo en la invitacion");
  });
});
