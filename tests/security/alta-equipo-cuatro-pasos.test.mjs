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
    for (const titulo of ["Tu equipo", "Equipo Pro", "Listo"]) {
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
describe("no queda ningun camino gratis", () => {
  it("se fue el boton, la decision y el tipo `Camino`", () => {
    assert.doesNotMatch(asistenteSin, /Seguir gratis/, "volvio el boton 'Seguir gratis'");
    assert.doesNotMatch(asistenteSin, /confirmarGratis|elegirGratis/, "volvieron las funciones del camino gratis");
    assert.doesNotMatch(asistenteSin, /type Camino/, "volvio el tipo `Camino` con su valor 'gratis'");
    assert.doesNotMatch(asistenteSin, /gratis/i, "quedo la palabra 'gratis' en el codigo (no puede ser una eleccion de plan)");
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
