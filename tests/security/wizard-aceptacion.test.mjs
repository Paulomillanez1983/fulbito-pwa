import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8").replace(/\r\n/g, "\n");

/**
 * Se le pregunta al CODIGO, no a los comentarios.
 *
 * Todo este trabajo explica en comentarios el defecto que arregla -el `window.location.reload()`, el
 * "PASO PENDIENTE", el `player-invite-panel`- asi que mirar el texto crudo daria un falso positivo: la
 * prueba pasaria por el comentario que describe el problema aunque el codigo volviera a tenerlo. Es la
 * misma precaucion que ya usa `source-invariants.test.mjs` con el SQL (filtra las lineas `--`).
 */
const sinComentarios = (texto) => texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const wizard = leer("components/invitacion/wizard-de-aceptacion.tsx");
const wizardSin = sinComentarios(wizard);
const arena = leer("components/arena-experience.tsx");
const arenaSin = sinComentarios(arena);
const equipos = leer("components/equipo-borrar-y-editar.tsx");
const equiposSin = sinComentarios(equipos);
const acciones = leer("components/arena-actions.tsx");
const accionesSin = sinComentarios(acciones);
const clubAceptar = leer("components/club-invite-accept.tsx");
const clubAceptarSin = sinComentarios(clubAceptar);
const paginaClub = leer("app/c/[code]/page.tsx");
const globals = leer("app/globals.css");

/*
 * ---------------------------------------------------------------------------
 * ENTREGABLE 1
 * ---------------------------------------------------------------------------
 *
 * (a) La lista de equipos tiene que reflejar el borrado (y el guardado) sin que el usuario recargue a
 *     mano. El 08/10/2026, en el telefono, el equipo se borro en la base y la pantalla siguio
 *     mostrandolo: `window.location.reload()` lo contestaba la copia del service worker.
 * (b) "Crear equipo" tiene que estar disponible SIEMPRE, no solo cuando la cuenta no tiene ninguno.
 */
describe("borrar o editar un equipo: la pantalla refleja el cambio sin recargar a mano", () => {
  it("usa router.refresh() y no window.location.reload()", () => {
    assert.match(equiposSin, /router\.refresh\(\)/, "la baja no refresca los datos del servidor");
    assert.doesNotMatch(
      equiposSin,
      /location\.reload/,
      "volvio la recarga completa: en el telefono la contesta la copia del service worker y la lista miente"
    );
    assert.match(equiposSin, /useRouter/, "no importa el router de Next");
  });
});

describe("crear otro equipo esta disponible siempre, no solo en el estado vacio", () => {
  it("la consola sabe dibujar SOLO el alta de equipo", () => {
    assert.match(accionesSin, /soloAltaDeEquipo/, "arena-actions no tiene el modo de solo-alta");
    assert.match(
      accionesSin,
      /\(showTeam \|\| soloAltaDeEquipo\)/,
      "el formulario de alta no se muestra en el modo de solo-alta"
    );
  });

  it("la pantalla Equipo lo ofrece aunque ya haya equipos", () => {
    /* El alta disponible siempre ya no es un formulario propio: es EL MISMO asistente del estado vacio,
       montado tambien en el bloque del plantel (16/10/2026). Lo que esta prueba cuida sigue siendo lo
       mismo -que el alta este aunque la cuenta ya tenga equipos-, y ahora ademas custodia que no haya
       una segunda implementacion. */
    assert.match(arenaSin, /<AltaDeEquipoPasos/, "la pantalla Equipo no monta el alta disponible siempre");
    assert.match(arenaSin, /Crear equipo Pro/, "no hay acceso a crear otro equipo con equipos ya cargados");
  });

  it("el pie del asistente no flota dentro del plegable", () => {
    /*
     * Medido en el telefono el 16/10/2026, montado en el bloque del plantel: el pie `sticky` quedaba
     * anclado a 493 px de un viewport de 693 -`main.game-screen` scrollea, mide 81..599, y su
     * `padding-bottom` de 106 corre el tope del anclaje-, ENCIMA de los campos: `shortName` termina en
     * 448 y `neighborhood` empieza en 478, con el pie ocupando 441..493. El campo del barrio asomaba por
     * debajo de los botones.
     */
    assert.match(
      globals,
      /details > \.alta-equipo-pasos > \.alta-pasos__pie\s*\{\s*position:\s*static;/,
      "el pie del asistente volvio a flotar dentro del plegable: queda encima de los campos que hay que llenar"
    );
  });
});

/*
 * ---------------------------------------------------------------------------
 * ENTREGABLE 2: EL WIZARD
 * ---------------------------------------------------------------------------
 *
 * Los cuatro pasos, el mismo formato del alta de torneo: cabecera con los puntos, un paso por pantalla
 * y los pasos SIEMPRE montados. Las dos invitaciones usan la misma pieza.
 */
describe("el wizard de aceptacion: cuatro pasos, sin preseleccion y con la banda de anos", () => {
  it("son cuatro pasos, en el orden acordado", () => {
    /*
     * EL ORDEN SE INVIERTE EL 09/10/2026, Y SIGUEN SIENDO CUATRO PASOS.
     *
     * El 08/10/2026 este test fijo el orden con el pago PRIMERO. El 09/10/2026 el dueno miro el telefono y
     * lo rechazo: "tienes que decir 'activa el equipo Pro' y despues de nuevo 'para activar...'". El pedido
     * se repetía dos veces y esa era la queja principal.
     *
     * El orden nuevo pone PRIMERO el equipo y DESPUES Equipo Pro. No es solo estetica: el derecho de Equipo
     * Pro vive en `account_entitlements` con `target_type = 'team'` y `target_id = <equipo>`. Si el pedido
     * va antes de elegir el equipo, el `target_id` todavia no existe y el pago queda atado a nada. Con el
     * equipo elegido primero, el pago nace atado a ESE `team_id`.
     *
     *   1. "La invitacion"   -> la placa, ahora como afiche (logo real + gancho).
     *   2. "Tu equipo"       -> elegir o crear el equipo (con FOTO). NO se habla de Equipo Pro.
     *   3. "Equipo Pro"      -> el precio y lo que desbloquea, UNA sola vez, con el equipo ya elegido.
     *   4. "Anotado"         -> el cierre, con la invitacion al plantel.
     *
     * La GARANTIA no se debilita: siguen siendo CUATRO pasos, con estos titulos, Y EN ESTE ORDEN (se compara
     * el indice de cada uno, no solo su presencia). Lo que cambio es la lista, que es lo que el pedido mueve.
     */
    assert.match(wizard, /const PASOS = \[/, "el wizard no declara sus pasos");
    const titulosEsperados = ["La invitacion", "Tu equipo", "Equipo Pro", "Anotado"];
    for (const titulo of titulosEsperados) {
      assert.ok(wizard.includes(`titulo: "${titulo}"`), `falta el paso "${titulo}"`);
    }
    const indices = titulosEsperados.map((titulo) => wizard.indexOf(`titulo: "${titulo}"`));
    const ordenados = [...indices].sort((izquierda, derecha) => izquierda - derecha);
    assert.deepEqual(
      indices,
      ordenados,
      "los cuatro pasos no estan en el orden acordado: el equipo va antes de Equipo Pro y el cierre al final"
    );
  });

  it("no preselecciona el equipo: obliga a mirar lo que se inscribe", () => {
    assert.match(
      wizardSin,
      /const \[equipoId, setEquipoId\] = useState\(""\)/,
      "el equipo arranca preseleccionado: asi se inscribe el equipo equivocado sin darse cuenta"
    );
  });

  it("los pasos no se desmontan: se ocultan, no se sacan del arbol", () => {
    assert.match(wizardSin, /hidden=\{paso !== 0\}/);
    assert.match(wizardSin, /hidden=\{paso !== 3\}/);
  });

  it("la banda de anos se pide cuando la invitacion la exige", () => {
    assert.match(wizardSin, /bandaRequerida/, "el alta no sabe si la invitacion es por categoria");
    assert.match(
      wizard,
      /TeamCategoryPicker/,
      "el alta no reusa el selector de categoria compartido (club + banda de anos)"
    );
    /* La comprobacion tiene que usar la MISMA funcion que la ruta, o la pantalla y la base discrepan. */
    assert.match(
      wizardSin,
      /compitenEnLaMismaCategoria\(/,
      "el wizard no comprueba el cruce de bandas con la regla de la ruta"
    );
    assert.match(wizardSin, /birthYearFrom/, "el wizard no lee la banda del equipo");
  });

  it("invitar jugadores no bloquea la aceptacion", () => {
    assert.match(wizardSin, /buildPositionInviteHref\(/, "el paso 3 no arma el link de WhatsApp");
    /*
     * LA REGLA ES LA MISMA; EL MATCHER DEJA DE ATARSE A LA TILDE (08/10/2026).
     *
     * Lo que se exige no cambio: el paso 3 tiene que ofrecer dejar la invitacion de jugadores para despues
     * -el orgullo del modelo es que invitar al plantel NO traba la aceptacion-. Lo unico que cambio es que
     * la etiqueta ahora se escribe como se escribe en la app ("Los invito despues", con acento), porque el
     * boton dejo de ser un secundario suelto y es el UNICO boton principal de esa pantalla.
     *
     * El matcher acepta la forma con y sin tilde, igual que el de `club-invita-equipos.test.mjs`: la
     * garantia sigue siendo la misma frase y la misma promesa, y deja de romperse por una letra.
     */
    assert.match(
      wizardSin,
      /los invito despu[e\u00e9]s/i,
      "el paso 3 no ofrece dejarlo para despues: si no, invitar jugadores pareceria obligatorio"
    );
  });

  it("escribe por las puertas que ya existen, no por unas nuevas", () => {
    assert.match(wizardSin, /fetch\("\/api\/tournament-teams"/, "no inscribe por la ruta de torneo");
    assert.match(wizardSin, /fetch\("\/api\/clubes\/sumar-equipo"/, "no suma por la ruta de club");
    assert.match(wizardSin, /fetch\("\/api\/teams"/, "no crea el equipo por la API que ya existe");
  });
});

describe("las dos invitaciones usan el mismo wizard", () => {
  it("la de club delega en el wizard", () => {
    assert.match(clubAceptarSin, /WizardDeAceptacion/, "la invitacion de club no usa el wizard");
    assert.doesNotMatch(clubAceptarSin, /<select/, "la invitacion de club volvio al desplegable propio");
  });

  it("la de club le pasa la banda que ofrece", () => {
    assert.match(paginaClub, /banda=\{[^}]*bandaDelClub[^}]*\}/, "la pagina no le pasa la banda al wizard");
  });

  it("la de torneo se mudo: el panel embebido se fue y el wizard se monta", () => {
    assert.match(arenaSin, /WizardDeAceptacion/, "arena-experience no conoce el wizard");
    assert.match(arenaSin, /<WizardDeAceptacion/, "arena-experience no monta el wizard");
    assert.doesNotMatch(
      arenaSin,
      /Inscribi \{selectedTeam\.name\} en esta copa/,
      "volvio el bloque embebido 'PASO PENDIENTE'"
    );
  });
});

describe("el wizard no engorda la pantalla que esta contra el tope", () => {
  it("arena-experience sigue por debajo de 270.000", () => {
    assert.ok(
      statSync(join(root, "components/arena-experience.tsx")).size < 270000,
      "arena-experience.tsx paso el tope de 270.000 bytes"
    );
  });
});


/*
 * ---------------------------------------------------------------------------
 * ENTREGABLE 3: EL BLOQUEO DE EQUIPO PRO, RESUELTO SIN CALLEJON (08/10/2026)
 * ---------------------------------------------------------------------------
 *
 * La regla "competir exige Equipo Pro vigente" es DELIBERADA (`/api/tournament-teams/route.ts:104-139`,
 * custodiada por `no-free-teams.test.mjs`): NO se toca. Lo que estaba roto era la EXPERIENCIA: un
 * invitado nuevo creaba su equipo y se topaba con el cartel "Todos los equipos son Equipo Pro". Estas
 * pruebas exigen que el wizard CONOZCA el estado Pro y ofrezca activarlo en un toque, en vez de
 * mostrar el bloqueo, y que la copia que prometia "el equipo gratis puede inscribirse" ya no exista.
 */
describe("el bloqueo de Equipo Pro: el wizard ofrece el camino en un toque, no un cartel", () => {
  it("el wizard sabe si el equipo elegido tiene Equipo Pro", () => {
    assert.match(wizardSin, /proActivo/, "el wizard no recibe el estado de Equipo Pro del equipo");
    assert.match(wizardSin, /necesitaPro/, "el wizard no decide el camino de Pro con lo que sabe");
    assert.match(
      wizardSin,
      /proActivo: false/,
      "el equipo recien creado no se marca sin Equipo Pro: el invitado nuevo volveria a chocar con el bloqueo"
    );
  });

  it("el paso 3 decide por EQUIPO y no por cuenta: con Pro en otro equipo, TIENE que ofrecer pagar", () => {
    /*
     * LO REPORTO EL DUENO CON EL FLUJO EN LA MANO (14/10/2026), y el defecto no era un texto: era el
     * equipo afuera, sin salida.
     *
     * `proEnCuenta` es de la CUENTA: `proEnLaCuenta` devuelve true con un `team_pro` de CUALQUIER equipo,
     * porque no mira el `target_id`. La ruta que inscribe SI lo mira (`/api/tournament-teams`, que exige
     * `target_id` del equipo elegido). Entonces, con Pro en otro equipo de la misma cuenta: la pantalla
     * decia "Equipo Pro ya figura activado en tu cuenta" y "Ya esta pago en tu cuenta: segui y te anoto el
     * equipo", escondia los DOS botones de pago y el pie ofrecia "Anotarme"; al tocarlo, la ruta respondia
     * 402. El invitado no podia pagar —el boton no existia— ni sabia por que lo rechazaban.
     *
     * Se custodia que el paso 3 decida con el dato del EQUIPO y que no vuelva a decidir con el de la cuenta.
     */
    assert.match(
      wizardSin,
      /const equipoConPro = Boolean\(elegido\?\.proActivo\)/,
      "el paso 3 no tiene el dato de Equipo Pro del EQUIPO: volveria a decidir con el de la cuenta"
    );
    /*
     * LA FORMA DEL ASSERT CAMBIO EL 26/10/2026, Y EL FONDO NO.
     *
     * El paso 3 ahora decide con DOS datos: el equipo tiene Pro (`equipoConPro`) y hay algo que cobrar
     * (`cobrable`, ver `importePro`). La garantia es la misma y es mas estricta: con Pro en el equipo el pie
     * sigue ofreciendo "Anotarme", y con importe cero tambien -porque el cuerpo ya no dibuja los botones de
     * pago, y un paso sin botones en el cuerpo ni en el pie es un callejon sin salida-.
     *
     * Los botones de pago, en cambio, ahora piden las DOS cosas: el equipo sin Pro Y un importe mayor a cero.
     * Sigue prohibido que los esconda el dato de la CUENTA (`proEnCuenta`), que es el defecto del 402.
     */
    assert.match(
      wizardSin,
      /if \(equipoConPro \|\| !cobrable\) \{\s*return \{ etiqueta: "Anotarme"/,
      "el pie del paso 3 no decide con el equipo (o no cubre el importe cero): con Pro en otro equipo ofrece 'Anotarme' y la ruta devuelve 402"
    );
    assert.match(
      wizardSin,
      /\{!equipoConPro && cobrable \? \(/,
      "los botones de pago se esconden con el dato de la cuenta: el equipo sin Pro queda sin forma de pagar"
    );
    assert.match(
      wizardSin,
      /const cobrable = importePro === null \|\| importePro > 0/,
      "el paso 3 no distingue importe cero de importe con precio, o esconde el cobro cuando el plan no se pudo resolver"
    );
    assert.doesNotMatch(
      wizardSin,
      /if \(proEnCuenta\) \{\s*return \{ etiqueta: "Anotarme"/,
      "volvio el pie que decide con la cuenta: el equipo sin Pro queda afuera sin ninguna salida"
    );
    assert.match(
      wizardSin,
      /conPro=\{esTorneo\}/,
      "el alta de equipo nuevo no ofrece Pro: nace sin poder competir y el paso 3 lo da por pago"
    );
  });

  it("la placa dice que hace falta Equipo Pro, y no promete que entrar sea gratis", () => {
    /*
     * SEGUNDA CORRECCION DEL DUENO (14/10/2026): "cuando el usuario entra en la invitacion, dice 'ingresa
     * gratis' y NO ES GRATIS, porque todos los equipos pagan. No es la inscripcion, porque la inscripcion
     * la maneja el que crea el torneo. Nosotros lo unico que cobramos es crear el equipo".
     *
     * Y LAS DOS VERSIONES ANTERIORES ESTABAN MAL: "Sin cuota" a secas se lee como "entrar no cuesta nada";
     * y "Sin cuota de inscripcion" es cierto sobre la cuota del organizador pero, al ser el cartel mas
     * grande de la pantalla, el invitado lo lee igual. Ademas habla de plata que no es nuestra.
     *
     * Lo que se custodia: que el cartel diga el REQUISITO (Equipo Pro, que es lo que cobramos) y que NO
     * vuelva ninguna promesa de gratis. Se prohibe la palabra entera para que no reaparezca con otro
     * envoltorio: el error no fue el texto, fue la idea.
     */
    /*
     * EL CARTEL SE SACO POR PEDIDO DEL DUENO (14/10/2026): en el telefono quedaba como una pastilla
     * suelta en medio del afiche. Lo que se custodia ahora es que **la rama siga existiendo VACIA**:
     * `yaTienePro ? null : (...)` no dibuja nada para quien ya tiene Pro, pero la condicion sigue ahi.
     * Si alguien la borrara, esa cuenta caeria en el bloque de entrada CON PRECIO y veria un cartel de
     * pago por algo que ya tiene. Ese es el error que esta prueba impide.
     */
    assert.match(
      wizardSin,
      /\) : yaTienePro \? null : \(/,
      "se borro la rama vacia de 'ya tiene Pro': quien ya pago volveria a ver el cartel de pago"
    );
    assert.doesNotMatch(
      wizardSin,
      /invitacion-placa__gancho is-bonificado/,
      "el cartel suelto 'Para jugar: Equipo Pro' volvio al afiche"
    );
    /*
     * Y LA FRASE NO VUELVE EN NINGUNA OTRA PARTE DEL AFICHE: el dueno la saco DOS veces, la segunda con
     * un "noooo" cuando le avise que seguia arriba del precio. La tarjeta de precio se queda -es la que
     * dice cuanto sale-, pero el rotulo no. Se prohibe la frase entera para que no reaparezca con otro
     * envoltorio: el pedido fue que no este, no que cambie de lugar.
     */
    assert.doesNotMatch(
      wizardSin,
      /Para jugar: Equipo Pro/,
      "la frase 'Para jugar: Equipo Pro' volvio al afiche, y el dueno la saco dos veces"
    );
    /*
     * SE MIRA EL CARTEL, NO EL ARCHIVO. `SIN_CUOTA` sigue existiendo y esta bien que exista: es un VALOR
     * CENTINELA que marca "esta copa no tiene cuota de inscripcion" para comparar (`invitacion.cuota !==
     * SIN_CUOTA`) y para que el alta lo use como dato. Lo que no puede es volver al texto que ve el
     * invitado, y por eso la prohibicion apunta al contenido del gancho y no a la palabra en todo el
     * archivo. Prohibirla en todo el archivo obligaria a borrar un dato que el codigo necesita.
     */
    assert.doesNotMatch(
      wizardSin,
      /invitacion-placa__gancho[^>]*>[^<]*(Sin cuota|gratis)/i,
      "el gancho de la placa volvio a prometer que entrar es gratis, y todos los equipos pagan"
    );
  });

  it("la invitacion no cuenta pasos que no existen", () => {
    /*
     * MEDIDO EN EL TELEFONO, con una invitacion real (14/10/2026): el flujo fue 1 -> 2 -> 4 y termino
     * diciendo "Paso 4 de 4" habiendo pasado por DOS pantallas, porque cuando el equipo ya tiene Equipo Pro
     * el paso del pago no existe. Una barra que promete de mas es peor que no tener barra: el usuario cree
     * que le falta trabajo que no hay.
     *
     * LA BARRA NO DESAPARECE DEL PROYECTO: el asistente de alta de equipo tiene cuatro pasos de verdad y la
     * sigue dibujando, y `alta-equipo-cuatro-pasos.test.mjs` la custodia en ESE archivo. Lo que se custodia
     * aca es que la invitacion no la use, y que no vuelva el contador.
     */
    assert.doesNotMatch(
      wizardSin,
      /alta-pasos__barra/,
      "la invitacion volvio a dibujar la barra de progreso: promete pasos que no existen"
    );
    assert.doesNotMatch(
      wizardSin,
      /Paso \{paso \+ 1\}/,
      "volvio el contador 'Paso N de M' a la invitacion"
    );
    assert.match(
      wizardSin,
      /<strong>\{preguntaDePaso\(paso\)\}<\/strong>/,
      "se saco el contador pero tambien la pregunta: el usuario ya no sabe que le estan preguntando"
    );
  });

  it("ofrece activar Equipo Pro en un toque, en vez de bloquear", () => {
    assert.match(wizardSin, /onActivarPro/, "el wizard no tiene el camino de un toque hacia Equipo Pro");
    assert.match(wizardSin, /Equipo Pro/, "el wizard no explica que competir pide Equipo Pro");
    assert.doesNotMatch(
      wizardSin,
      /Todos los equipos son Equipo Pro/,
      "el wizard muestra el cartel de bloqueo crudo: tiene que ofrecer activarlo, no frenar al invitado"
    );
  });

  it("intercepta el 402 de la ruta por si los beneficios estaban viejos", () => {
    assert.match(wizardSin, /team_pro_required/, "el 402 de la ruta no se intercepta: llegaria un error crudo");
  });

  it("la pantalla grande monta el pago de team_pro debajo del wizard", () => {
    assert.match(
      arenaSin,
      /equiposElegibles\(ownedTeams,\s*torneo\?\.id \?\? null,\s*data\.tournamentTeams,\s*data\.entitlements\)/,
      "arena-experience no le pasa los beneficios al wizard: el wizard no puede saber quien tiene Pro"
    );
    assert.match(arenaSin, /proParaEquipo/, "arena-experience no abre el pago cuando el wizard lo pide");
    assert.match(arenaSin, /invitacion-pro-pago/, "no hay punto de destino para bajar la vista hasta el pago");
  });

  it("la copia que prometia inscribir gratis ya no esta", () => {
    /*
     * LA COPIA SE MUDO DE ARCHIVO (15/10/2026), Y LA GARANTIA ES LA MISMA.
     *
     * La frase vive ahora en `components/payment-console-head.ts`. Se extrajo de `payment-console.tsx` porque
     * ese archivo esta contra su tope de peso de 20.000 bytes: estaba a 60 del limite y la decision nueva -que
     * el encabezado hable del equipo que el usuario esta mirando- no entraba. La copia se sigue escribiendo
     * UNA sola vez, asi que la prueba mira donde la copia se escribe; lo que custodia no cambio.
     */
    const paymentConsole = leer("components/payment-console.tsx");
    const encabezado = leer("components/payment-console-head.ts");
    for (const [nombre, fuente] of [["la consola", paymentConsole], ["el encabezado", encabezado]]) {
      assert.doesNotMatch(
        fuente,
        /puede inscribirse con nombre, sigla y plantel/,
        `volvio la promesa falsa a ${nombre}: decia que el equipo gratis puede inscribirse, y la ruta exige Equipo Pro`
      );
    }
    assert.match(encabezado, /son de Equipo Pro/, "la copia no dice que competir y las imagenes son de Equipo Pro");
  });
});

/*
 * ---------------------------------------------------------------------------
 * ENTREGABLE 4: LA UI DEJA DE PARECER UN FORMULARIO (08/10/2026)
 * ---------------------------------------------------------------------------
 *
 * "La interfaz del paso a paso honestamente no me gusta porque es muy formulario." Lo que se pide es
 * que la invitacion sea la protagonista (la placa, con el escudo que ya usa la app), las decisiones
 * tactiles y la jerga de la app. Estas pruebas fijan esas piezas para que no se pierdan en un refactor.
 */
describe("la aceptacion se ve como Fulbito, no como una planilla", () => {
  it("usa el escudo de la app (crearEscudoSvg) y las tarjetas con escudo", () => {
    assert.match(wizardSin, /crearEscudoSvg/, "la placa no reusa el dibujante de escudo de la app");
    assert.match(wizardSin, /team-crest/, "las tarjetas de equipo no muestran el escudo");
    assert.match(wizardSin, /PlacaDeInvitacion/, "no hay placa protagonista");
  });

  it("habla en jerga de la app, no de formulario", () => {
    assert.match(wizard, /Con qu\u00e9 equipo jug\u00e1s/, "no pregunta 'Con que equipo jugas'");
    assert.match(wizard, /Qui\u00e9nes juegan/, "no pregunta 'Quienes juegan'");
    assert.match(wizard, /Listo, quedaste anotado/, "el resultado no dice 'Listo, quedaste anotado'");
  });
});

/*
 * ---------------------------------------------------------------------------
 * EL 4/10: LA CAUSA RAIZ ERA UN `hidden` QUE NO OCULTABA NADA
 * ---------------------------------------------------------------------------
 *
 * El dueno miro la pantalla y dijo "con mucho texto que el usuario tiene que estar leyendo un monton, no se
 * entiende nada". No era texto de mas: eran LOS CUATRO PASOS A LA VEZ. El wizard los monta todos -lo pide la
 * suite de arriba, y esta bien: los campos sin `value` de React pierden lo escrito si se desmontan- y los
 * muestra de a uno con `hidden`. Pero `hidden` del navegador es una regla de ORIGEN usuario, y cualquier
 * `display` de autor le gana SIN IMPORTAR la especificidad. Y el archivo tiene, mas arriba:
 *
 *     .invitacion-wizard__paso { display: grid; }
 *
 * Con eso, los cuatro pasos quedaban visibles apilados: la placa del paso 1 arriba de la cabecera del paso 2,
 * el resumen del paso 4 con "Sin elegir" y "Todavia ninguno" en la misma pantalla donde todavia se elige, las
 * tres acciones juntas y el boton principal al final del scroll, debajo de la barra de pestañas.
 *
 * Esta prueba custodia el arreglo y el presupuesto del rediseno, para que no vuelvan ni el apilado ni el
 * muro de texto.
 */
describe("la aceptacion se ve de a UNA pantalla, no las cuatro apiladas", () => {
  it("el CSS le gana al `display: grid` del contenedor: el paso oculto NO se dibuja", () => {
    /*
     * Se exige la regla de autor explicita. Sin ella el `hidden` del markup es decorativo y vuelve el
     * apilado que el dueno rechazo, con la placa repetida y el resumen vacio a la vista.
     */
    assert.match(
      globals,
      /\.invitacion-wizard__paso\[hidden\][\s\S]{0,40}\{\s*display:\s*none/,
      "falta `.invitacion-wizard__paso[hidden] { display: none }`: con `display: grid` del contenedor, los cuatro pasos se dibujan apilados"
    );
  });

  it("el wizard sigue montando los cuatro pasos (no se desmontan) y los oculta con `hidden`", () => {
    for (const indice of [0, 1, 2, 3]) {
      assert.match(
        wizardSin,
        new RegExp(`hidden=\\{paso !== ${indice}\\}`),
        `el paso ${indice} no se oculta con hidden: o se desmonta (y pierde lo cargado) o se ve siempre`
      );
    }
  });

  it("el cartel de la invitacion aparece UNA sola vez, en el paso 1", () => {
    const usos = (wizardSin.match(/<PlacaDeInvitacion/g) ?? []).length;
    assert.equal(
      usos,
      1,
      "la placa se dibuja mas de una vez: era el cartel entero (con sus seis chips) repetido en cada paso"
    );
    /* Y en los pasos 2 a 4 la invitacion se recuerda en UNA linea. */
    assert.match(wizardSin, /<RecordatorioDeInvitacion/, "la invitacion desaparece del todo en los pasos 2 a 4");
  });

  it("no hay botones deshabilitados: el motivo va en la linea del boton", () => {
    assert.doesNotMatch(
      wizardSin,
      /alta-pasos__seguir[^>]*disabled|disabled[^>]*alta-pasos__seguir/,
      "volvio el boton principal gris/deshabilitado: si no se puede seguir, se explica junto al boton"
    );
    assert.match(
      wizardSin,
      /invitacion-wizard__bloqueo/,
      "no hay donde escribir el motivo cuando el paso no se puede cerrar"
    );
  });

  it("se fue el texto condicional del camino normal y el resumen con campos vacios", () => {
    assert.doesNotMatch(wizardSin, /Volv[eé] al paso anterior/, "volvio el mensaje filtrado en el camino normal");
    assert.doesNotMatch(
      wizardSin,
      /"Sin elegir"|Todav[ií]a ninguno/,
      "volvio el resumen con campos vacios: no se resume lo que todavia no se eligio"
    );
  });

  it("el estado vacio invita con UN boton grande, no diagnostica", () => {
    assert.match(wizardSin, /invitacion-wizard__vacio/, "volvio el estado vacio sin una accion grande");
    assert.doesNotMatch(
      wizardSin,
      /no hace falta salir ni volver a abrir el link/,
      "volvio el parrafo que se lee como error en el estado vacio"
    );
  });
});
/*
 * ---------------------------------------------------------------------------
 * QUINTA VUELTA (09/10/2026): EQUIPO PRO UNA SOLA VEZ, UN SOLO BOTON Y LA FOTO
 * ---------------------------------------------------------------------------
 *
 * El dueño miro el flujo en el telefono y lo rechazo. Lo que estas pruebas fijan es exactamente lo que
 * pidio, y cada una cuida una regla nueva que el rediseno NO puede volver a perder:
 *
 *   1. Equipo Pro pedido UNA vez: el equipo se elige ANTES y el paso del equipo no menciona Pro.
 *   2. Un solo boton principal: con el alta de equipo abierta, el pie no dibuja el suyo.
 *   3. Cero texto condicional: el boton no cambia de etiqueta segun lo elegido.
 *   4. El boton nunca queda muerto: se fue el "Elegi un equipo para inscribir.".
 *   5. El logo real del torneo cuando existe, con el escudo generado de reemplazo.
 *   6. El precio legible como descuento (tachado + etiqueta + final, en bloque).
 *   7. La foto del equipo en el alta, por el camino de subida que ya existe.
 */
describe("quinta vuelta: Equipo Pro una sola vez, un solo boton y la foto del equipo", () => {
  it("el equipo se elige ANTES de Equipo Pro, y Pro vive SOLO en el paso 2", () => {
    const indiceEquipo = wizard.indexOf(`titulo: "Tu equipo"`);
    const indicePro = wizard.indexOf(`titulo: "Equipo Pro"`);
    assert.ok(
      indiceEquipo > -1 && indicePro > -1 && indiceEquipo < indicePro,
      "Equipo Pro volvio a pedirse antes de elegir el equipo"
    );
    /* La pantalla de Pro tiene que vivir en el paso 2 (indice 2 de base cero): una sola pantalla. */
    assert.match(
      wizardSin,
      /hidden=\{paso !== 2\}[\s\S]{0,1400}invitacion-wizard__pro/,
      "la pantalla de Equipo Pro no vive en el paso 2: se pediria en mas de un lugar"
    );
  });

  it("el paso del equipo NO menciona Equipo Pro: se pide UNA sola vez", () => {
    const pasoEquipo = wizardSin.slice(
      wizardSin.indexOf("hidden={paso !== 1}"),
      wizardSin.indexOf("hidden={paso !== 2}")
    );
    assert.ok(pasoEquipo.length > 0, "no se pudo aislar el paso del equipo");
    assert.doesNotMatch(pasoEquipo, /Equipo Pro/, "el paso del equipo volvio a mencionar Equipo Pro: se pide dos veces");
  });

  it("un solo boton principal por pantalla: con el alta abierta, el pie se calla", () => {
    assert.match(
      wizardSin,
      /if \(creando \|\| sinEquipos \|\| !elegido\) return null;/,
      "el pie dibuja un segundo boton dorado (con el alta abierta o sin equipo elegido): dos botones principales en la misma pantalla"
    );
  });

  it("cero texto condicional: no existe el boton que cambia de etiqueta", () => {
    assert.doesNotMatch(wizardSin, /tituloFinal/, "volvio el boton cuyo texto depende de lo elegido");
    assert.doesNotMatch(wizardSin, /Inscribir mi equipo/, "volvio el texto condicional 'Inscribir mi equipo'");
    assert.match(wizardSin, /etiqueta: "Continuar"/, "el paso del equipo no tiene su boton 'Continuar'");
    /*
     * DOS BOTONES DE PAGO, NO UNO QUE ROTA (09/10/2026).
     *
     * La regla no cambio de fondo -nada de una etiqueta que dependa de lo elegido en el camino normal-;
     * cambio la forma de cumplirla. El boton unico del paso de Equipo Pro ("Activar y anotarme") se fue:
     * en su lugar hay DOS botones con etiqueta FIJA -"Mercado Pago" (el principal, dorado) y
     * "Transferencia" (el secundario, visible)-, y cada uno llama a `irAPagar` con SU metodo. Lo unico
     * condicional que queda es el "Anotarme" del caso en que la cuenta YA pago Equipo Pro, donde no hay
     * nada que elegir. La garantia se REFUERZA: antes se exigia una forma de escribir; ahora se exige que
      * existan los dos caminos con su etiqueta, y que cada uno dispare el suyo.
      *
      * Y LA MARCA ES LA DE MERCADO PAGO (10/10/2026). El dueno pidio que el boton lleve el logo original
      * "para que los usuarios sepan que es Mercado Pago". La regla no se afloja: antes se exigia el texto
      * suelto dentro del boton; ahora se exige que el boton principal monte `MercadoPagoBrandMark`, que es
      * el componente del logo oficial (`/brands/mercado-pago.svg`) que ya usa el resto de la app.
      */
    assert.match(
      wizardSin,
      /etiqueta: "Anotarme"/,
      "el paso de Equipo Pro no tiene su boton 'Anotarme' para la cuenta que ya pago Equipo Pro"
    );
    assert.doesNotMatch(wizardSin, /Activar y anotarme/, "volvio el boton unico del paso de Equipo Pro");
    assert.match(
      wizardSin,
      /irAPagar\("mercadopago"\)[\s\S]{0,240}?MercadoPagoBrandMark/,
      "el boton de Mercado Pago no lleva la marca oficial de Mercado Pago"
    );
    /* El nombre de la opcion vive AFUERA del boton desde el 16/10/2026: el boton es solo el billete. */
    assert.match(
      wizardSin,
      /<\/button>\s*<small>Transferencia<\/small>/,
      "el paso de Equipo Pro no ofrece la opcion 'Transferencia'"
    );
    assert.match(wizardSin, /irAPagar\("mercadopago"\)/, "el boton 'Mercado Pago' no lleva directo al checkout");
    assert.match(wizardSin, /irAPagar\("transferencia"\)/, "el boton 'Transferencia' no abre los datos de transferencia");
  });

  it("el boton principal nunca queda muerto: se fue el 'Elegi un equipo' del boton", () => {
    assert.doesNotMatch(wizardSin, /Eleg[i\u00ed] un equipo para inscribir/, "volvio el boton trampa que no hacia nada");
  });

  it("muestra el logo real del torneo cuando existe, con el escudo generado de reemplazo", () => {
    assert.match(wizardSin, /logo\?: string \| null/, "el tipo de la invitacion no lleva el logo del torneo");
    assert.match(wizardSin, /logo: torneo\.hero_url/, "el traductor no lee la portada del torneo (hero_url)");
    assert.match(wizardSin, /invitacion-placa__logo/, "la placa no dibuja el logo en grande");
    assert.match(wizardSin, /crearEscudoSvg/, "no hay reemplazo generado cuando el torneo no tiene logo cargado");
  });

  it("el precio se lee como descuento: tachado + etiqueta + final, en bloque", () => {
    assert.match(wizardSin, /invitacion-wizard__precio-antes/);
    assert.match(wizardSin, /invitacion-wizard__precio-final/);
    assert.match(wizardSin, /<del>\{precioProAntes\}<\/del>/);
    assert.match(wizardSin, /etiquetaDePrimerMes\(promoPrimerMes\)/);
    assert.match(wizardSin, /<strong>\{precioPro\}<\/strong>/);
  });

  it("el beneficio no usa el nombre del torneo como si fuera una funcion", () => {
    assert.doesNotMatch(
      wizardSin,
      /Competir en \{invitacion\.titulo\}/,
      "el beneficio sigue diciendo 'Competir en <nombre del torneo>'"
    );
    assert.match(wizardSin, /Competir en cualquier copa/);
  });

  it("la tarjeta del equipo NO repite la sigla a la derecha", () => {
    assert.doesNotMatch(wizardSin, /\{equipo\.sigla \? <em>/, "volvio la sigla suelta a la derecha de la tarjeta");
  });

  it("el alta de equipo pide FOTO, por el camino de subida que ya existe", () => {
    assert.match(wizardSin, /uploadPhoto\(/, "el alta no sube la foto por el camino compartido de la app");
    assert.match(wizardSin, /bucket: "team-badges"/, "la foto del equipo no va al bucket de escudos");
    assert.match(wizardSin, /preset: "team_badge"/, "la foto no usa el preset de escudo");
    assert.match(wizardSin, /invitacion-alta__foto-input/, "no hay campo de foto visible en el alta");
  });
});

/*
 * ---------------------------------------------------------------------------
 * SEPTIMA VUELTA (09/10/2026): DOS BOTONES DE PAGO, SIN PANTALLA INTERMEDIA
 * ---------------------------------------------------------------------------
 *
 * El dueño lo pidio textual: "Esa es la parte que te digo que esta mal: 'Activar y anotarme'. Tendre que
 * tener dos botones: Mercado Pago y Transferencia. Mercado Pago directamente lleva a hacer el pago en
 * Mercado Pago, y Transferencia te da los datos a transferir."
 *
 * Hasta hoy el paso de Equipo Pro tenia UN boton que abria una pantalla intermedia con las dos tarjetas y
 * el titulo "¿Como queres pagar?". Lo que estas pruebas fijan es el flujo nuevo, y el limite de lo que NO
 * se puede romper:
 *
 *   1. El wizard no vuelve a mostrar el selector de metodo ni la pantalla "¿Como queres pagar?".
 *   2. El cobro de la invitacion (`equipoFijo`) recibe el metodo y NO dibuja el selector.
 *   3. Mercado Pago se inicia en UN toque (el formulario se envia solo, una sola vez).
 *   4. El selector SIGUE existiendo para los otros flujos: la consola de pago, Torneo Pro, Sponsor,
 *      Cancha Pro y Profesor Pro no se rompieron.
 */
describe("dos botones de pago en el paso de Equipo Pro, sin la pantalla intermedia", () => {
  const forms = leer("components/payment-plan-forms.tsx");
  const formsSin = sinComentarios(forms);

  it("el wizard no tiene el selector de metodo ni la pantalla intermedia", () => {
    assert.doesNotMatch(wizardSin, /PaymentMethodChoice/, "volvio el selector de metodo al wizard de aceptacion");
    assert.doesNotMatch(wizardSin, /quer[e\u00e9]s pagar/i, "volvio la pantalla intermedia '¿Como queres pagar?'");
  });

  it("el cobro de la invitacion recibe el metodo y NO dibuja el selector", () => {
    assert.match(formsSin, /metodoFijo/, "el cobro de la invitacion no recibe el metodo elegido en el wizard");
    assert.match(
      formsSin,
      /equipoFijo \? null : \(/,
      "el selector de metodo se sigue dibujando en el camino de la invitacion"
    );
  });

  it("Mercado Pago arranca solo, en un toque", () => {
    assert.match(formsSin, /requestSubmit\(\)/, "el boton 'Mercado Pago' no inicia el checkout en un solo toque");
    assert.match(formsSin, /autoCheckoutRef\.current/, "no hay guardia de arranque unico para el checkout");
  });

  it("el selector de metodo se conserva para los otros flujos", () => {
    const usos = (formsSin.match(/<PaymentMethodChoice/g) ?? []).length;
    assert.ok(usos >= 4, `los otros flujos perdieron el selector de metodo (usos: ${usos})`);
  });
});

/*
 * ---------------------------------------------------------------------------
 * LA PROMO DE PRIMER MES, UNA VEZ POR CUENTA (10/10/2026)
 * ---------------------------------------------------------------------------
 *
 * El defecto, con las palabras del dueno: "Verifica por que la primera vez que lo hice si funciono y
 * despues cree otro equipo y no funciono. Fijate la experiencia del usuario."
 *
 * La promo de primer mes de Equipo Pro es UNA VEZ POR CUENTA. El servidor la poda con
 * `planesQueLaCuentaYaUso` sobre los beneficios y los pagos aprobados de la cuenta, y la consola de pago ya
 * lo hacia igual. El wizard, en cambio, recibia la promo siempre que existiera, sin mirar la cuenta:
 * mostraba el 50% en el segundo equipo, mandaba un importe que no coincidia con el del servidor y el alta
 * del pago rebotaba. El usuario quedaba sin poder pagar NADA, ni con descuento ni sin el.
 *
 * Estas pruebas fijan el arreglo: el wizard se poda con la MISMA funcion que el resto -no con una segunda
 * forma de calcularlo- y el paso de Equipo Pro explica, en UNA linea, por que el precio es liso.
 */
describe("la promo de primer mes no se le vuelve a ofrecer a una cuenta que ya la uso", () => {
  it("el plan de Equipo Pro se poda con el mismo calculo que la consola y el servidor", () => {
    assert.match(
      arenaSin,
      /planesYaUsados = useMemo\([\s\S]{0,140}planesQueLaCuentaYaUso\(data\.entitlements, data\.paymentRequests\)/,
      "arena-experience no calcula los planes ya usados con la funcion compartida `planesQueLaCuentaYaUso`"
    );
    assert.match(
      arenaSin,
      /mergePaymentPlans\(data\.billingPlans, data\.billingPromotions, \{ planesYaUsados \}\)/,
      "el plan de Equipo Pro no se poda con los planes ya usados: el wizard vuelve a ofrecer el 50% de una promo ya usada"
    );
  });

  it("el paso de Equipo Pro sabe explicar por que el precio es liso", () => {
    assert.match(wizardSin, /primerMesYaUsado/, "el wizard no recibe si la cuenta ya uso el descuento de primer mes");
    assert.match(
      wizardSin,
      /Ya usaste el descuento del primer mes: va el precio normal\./,
      "falta la linea que explica, en el lenguaje de la app, por que el precio es liso"
    );
  });

  it("sin descuento no queda un renglon vacio: el tachado y la etiqueta no se dibujan", () => {
    assert.match(
      wizardSin,
      /\{precioProAntes \|\| promoPrimerMes \? \(/,
      "el bloque del precio se dibuja igual sin descuento: quedaria un `<p>` vacio como resto de algo"
    );
  });
});
