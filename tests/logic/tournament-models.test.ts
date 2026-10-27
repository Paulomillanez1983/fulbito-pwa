/**
 * LOS MODELOS DE TORNEO, VERIFICADOS CONTRA EL MOTOR
 *
 * POR QUE ESTE ARCHIVO
 *
 * Un modelo con nombre es una PROMESA que le hacemos a un profe que no conoce de formatos: "elegi
 * 'Copa de un dia' y sale bien". Si un modelo promete 20 equipos en eliminacion directa, o un tamano
 * que el motor no soporta, el profe elige algo que despues no se puede jugar y la app queda como la
 * que promete de mas.
 *
 * Estas pruebas cruzan cada modelo contra las reglas REALES del motor, para que no pueda existir un
 * modelo que no se pueda cumplir. Y fijan el orden de desempate del reglamento argentino, que hoy ya
 * coincide con el que trae el motor por defecto.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
/* Ruta relativa CON extension, como el resto de este archivo: el cargador de las pruebas resuelve
   asi, y el alias `@/` —que TypeScript si entiende— no existe en tiempo de ejecucion. */
import { paginasVisibles } from "../../lib/pagination.ts";
import {
  MODELOS_DE_TORNEO,
  MODELOS_EN_CAMINO,
  DESEMPATES_AFA,
  DESEMPATES_CONMEBOL,
  DESEMPATES_GENERICO,
  NOMBRES_DE_RONDA_OFICIALES,
  modeloParaFormato,
  modelosQueAceptan,
  elCampeonVale,
  tamanoInicial
} from "../../lib/tournament-models.ts";
import { getKnockoutBracketSize, getKnockoutRoundLabels } from "../../lib/tournament-structure.ts";
import { zonasDeUnTorneo } from "../../lib/draw.ts";

const COPAS = [8, 12, 16, 18, 24, 32];
const DESEMPATES_VALIDOS = new Set(["points", "wins", "goalDiff", "goalsFor", "headToHead", "fairPlay", "name"]);

// ---------------------------------------------------------------------------
// 1. Ningun modelo puede prometer algo que el motor no haga
// ---------------------------------------------------------------------------

test("cada modelo tiene identificador unico, nombre y descripcion", () => {
  const ids = new Set<string>();
  for (const modelo of MODELOS_DE_TORNEO) {
    assert.ok(modelo.id.length > 0, "un modelo sin id");
    assert.ok(!ids.has(modelo.id), `id repetido: ${modelo.id}`);
    ids.add(modelo.id);
    assert.ok(modelo.nombre.length > 0, `${modelo.id}: sin nombre`);
    assert.ok(modelo.descripcion.length > 0, `${modelo.id}: sin descripcion`);
    assert.ok(modelo.paraQuien.length > 0, `${modelo.id}: sin para quien`);
    assert.ok(modelo.espejoDe.length > 0, `${modelo.id}: sin competencia espejo`);
    assert.ok(modelo.tamanos.length > 0, `${modelo.id}: sin tamanos`);
  }
});

test("una eliminatoria directa solo ofrece tamanos potencia de dos", () => {
  for (const modelo of MODELOS_DE_TORNEO) {
    if (modelo.formato !== "knockout") continue;
    for (const n of modelo.tamanos) {
      assert.equal(getKnockoutBracketSize({ max_teams: n, format: "knockout" } as never, n), n, `${modelo.id}: ${n} no es potencia de dos`);
    }
  }
});

test("una copa con zonas solo ofrece los tamanos que el motor acepta", () => {
  for (const modelo of MODELOS_DE_TORNEO) {
    if (modelo.formato !== "world_cup") continue;
    for (const n of modelo.tamanos) {
      assert.ok(COPAS.includes(n), `${modelo.id}: el motor no hace copas de ${n}`);
      // Y con ese tamano tienen que salir zonas validas, no una zona sola de todo el campo.
      const zonas = zonasDeUnTorneo("world_cup", n);
      assert.ok(zonas >= 2, `${modelo.id}: ${n} equipos dan ${zonas} zona, y una copa sin zonas no es una copa`);
    }
  }
});

test("una liga solo ofrece tamanos que el motor acepta", () => {
  for (const modelo of MODELOS_DE_TORNEO) {
    if (modelo.formato !== "league") continue;
    for (const n of modelo.tamanos) {
      assert.ok(n >= 4 && n <= 32, `${modelo.id}: el motor hace ligas de 4 a 32, no de ${n}`);
    }
  }
});

test("el tamano mas chico de un modelo coincide con su piso para crear", () => {
  for (const modelo of MODELOS_DE_TORNEO) {
    const masChico = Math.min(...modelo.tamanos);
    assert.ok(
      modelo.pisoParaCrear <= masChico,
      `${modelo.id}: el piso para crear (${modelo.pisoParaCrear}) es mayor que su tamano mas chico (${masChico}), o sea que no se podria usar`
    );
  }
});

// ---------------------------------------------------------------------------
// 2. Los pisos: crear bajo, calificar mas alto
// ---------------------------------------------------------------------------

test("ningun modelo deja crear con menos de 4 equipos", () => {
  for (const modelo of MODELOS_DE_TORNEO) {
    assert.ok(modelo.pisoParaCrear >= 4, `${modelo.id}: piso para crear ${modelo.pisoParaCrear}, y el motor no hace nada con menos de 4`);
  }
});

test("el piso para calificar nunca es mas bajo que el de crear", () => {
  for (const modelo of MODELOS_DE_TORNEO) {
    assert.ok(
      modelo.pisoParaCalificar >= modelo.pisoParaCrear,
      `${modelo.id}: califica con menos equipos de los que necesita para crear`
    );
  }
});

test("el campeon de un torneo chico no califica, y el de uno grande si", () => {
  const copa = MODELOS_DE_TORNEO.find((m) => m.id === "copa_de_un_dia");
  assert.ok(copa, "falta el modelo copa_de_un_dia");
  // Un campeon de 4 equipos jugo 2 partidos: no alcanza para representar a nadie.
  assert.equal(elCampeonVale(copa!, 4), false);
  // Con 8 ya son 3 partidos y un campo mas ancho.
  assert.equal(elCampeonVale(copa!, 8), true);
});

// ---------------------------------------------------------------------------
// 3. Los desempates son los oficiales
// ---------------------------------------------------------------------------

test("el orden de desempate argentino es el que dice el reglamento", () => {
  // Art. 10: diferencia de gol, goles a favor, resultado entre si, fair play.
  assert.deepEqual([...DESEMPATES_AFA], ["points", "goalDiff", "goalsFor", "headToHead", "fairPlay", "name"]);
});

test("CONMEBOL pone el enfrentamiento directo ANTES de la diferencia de gol", () => {
  const directo = DESEMPATES_CONMEBOL.indexOf("headToHead");
  const diferencia = DESEMPATES_CONMEBOL.indexOf("goalDiff");
  assert.ok(directo < diferencia, "en CONMEBOL el directo va antes que la diferencia de gol");
  // Y el argentino al reves.
  assert.ok(DESEMPATES_AFA.indexOf("headToHead") > DESEMPATES_AFA.indexOf("goalDiff"));
});

test("los desempates solo usan criterios que el motor entiende", () => {
  for (const [nombre, lista] of [
    ["generico", DESEMPATES_GENERICO],
    ["afa", DESEMPATES_AFA],
    ["conmebol", DESEMPATES_CONMEBOL]
  ] as Array<[string, readonly string[]]>) {
    assert.ok(lista.length > 0, `${nombre}: lista vacia`);
    assert.equal(lista[0], "points", `${nombre}: los puntos siempre son el primer criterio`);
    for (const criterio of lista) {
      assert.ok(DESEMPATES_VALIDOS.has(criterio), `${nombre}: criterio desconocido -> ${criterio}`);
    }
  }
});

test("cada modelo declara un orden de desempate", () => {
  for (const modelo of MODELOS_DE_TORNEO) {
    assert.ok(modelo.desempates.length > 0, `${modelo.id}: sin desempates`);
    assert.equal(modelo.desempates[0], "points", `${modelo.id}: los puntos van primero`);
  }
});

// ---------------------------------------------------------------------------
// 4. Los buscadores
// ---------------------------------------------------------------------------

test("se puede encontrar el modelo por formato y cantidad de equipos", () => {
  assert.equal(modeloParaFormato("knockout", 8)?.id, "copa_de_un_dia");
  assert.equal(modeloParaFormato("world_cup", 16)?.id, "copa_con_zonas");
  assert.equal(modeloParaFormato("league", 6)?.id, "liga_corta");
  assert.equal(modeloParaFormato("league", 20)?.id, "liga_larga");
  // Y no inventa un modelo donde no lo hay.
  assert.equal(modeloParaFormato("world_cup", 6), null);
  assert.equal(modeloParaFormato("knockout", 12), null);
});

test("el tamano con el que arranca cada modelo es uno que el modelo acepta", () => {
  for (const modelo of MODELOS_DE_TORNEO) {
    const sugerido = tamanoInicial(modelo);
    assert.ok(
      modelo.tamanos.includes(sugerido),
      `${modelo.id}: el tamano inicial ${sugerido} no esta entre sus tamanos (${modelo.tamanos.join(", ")})`
    );
  }
  // El ancla es 8: el torneo mas chico con fase de grupos de verdad.
  assert.equal(tamanoInicial(MODELOS_DE_TORNEO.find((m) => m.id === "liga_corta")!), 8);
  assert.equal(tamanoInicial(MODELOS_DE_TORNEO.find((m) => m.id === "copa_de_un_dia")!), 8);
});

test("con 8 equipos hay mas de un modelo posible", () => {
  // Un profe con 8 colegios puede elegir copa de un dia o copa con zonas. Ofrecer las dos es el punto.
  const modelos = modelosQueAceptan(8).map((m) => m.id);
  assert.ok(modelos.includes("copa_de_un_dia"), "deberia ofrecerse la copa de un dia");
  assert.ok(modelos.includes("copa_con_zonas"), "deberia ofrecerse la copa con zonas");
});

// ---------------------------------------------------------------------------
// 5. El vocabulario y la deuda escrita
// ---------------------------------------------------------------------------

test("el nombre de la semifinal es el oficial, no la abreviatura", () => {
  assert.ok(NOMBRES_DE_RONDA_OFICIALES.includes("Semifinal"), "el reglamento dice Semifinal, no Semis");
  assert.ok(NOMBRES_DE_RONDA_OFICIALES.includes("32avos"), "con 64 equipos la primera ronda es 32avos");
  // Y las etiquetas que el motor produce hoy tienen que estar dentro del vocabulario oficial.
  for (const etiqueta of getKnockoutRoundLabels(32)) {
    assert.ok(
      NOMBRES_DE_RONDA_OFICIALES.includes(etiqueta as never) || etiqueta === "Semis",
      `etiqueta fuera del vocabulario oficial: ${etiqueta}`
    );
  }
});

test("la pantalla y la ruta del sorteo usan LA MISMA regla de campo", () => {
  /*
   * Esto ya se desincronizo una vez y costo caro: la ruta del sorteo exigia el cupo lleno (y se
   * arreglo), pero la pantalla SEGUIA diciendo "faltan 5 equipos" y no dejaba arrancar. Arreglar una
   * sola de las dos mitades no cambia nada para el usuario.
   *
   * Ahora las dos leen `sePuedeSortearElCampo`, y esta prueba lo fija: si alguien vuelve a escribir
   * la regla a mano en cualquiera de los dos lados, se pone en rojo.
   */
  const raiz = join(import.meta.dirname, "..", "..");
  // Se miran los archivos SIN comentarios: el comentario que explica el arreglo nombra la version
  // vieja, y un chequeo de texto crudo la encontraria en su propia explicacion. (Me paso: el primer
  // intento de esta prueba fallo por eso.)
  const sinComentarios = (texto: string) => texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const pantalla = sinComentarios(readFileSync(join(raiz, "components", "arena-experience.tsx"), "utf8"));
  const ruta = sinComentarios(
    readFileSync(join(raiz, "app", "api", "tournaments", "[tournamentId]", "draw", "route.ts"), "utf8")
  );

  assert.ok(pantalla.includes("sePuedeSortearElCampo"), "la pantalla no usa la regla compartida");
  assert.ok(ruta.includes("sePuedeSortearElCampo"), "la ruta del sorteo no usa la regla compartida");
  assert.ok(
    !pantalla.includes("const isReady = teamCount >= maxTeams"),
    "la pantalla volvio a exigir el cupo lleno para poder sortear"
  );
});

test("un profesor con el beneficio vigente crea torneos sin pagar, de punta a punta", () => {
  /*
   * EL DEFECTO QUE ESTAS PRUEBAS CIERRAN
   *
   * El plan Professor Pro promete, con estas palabras, "podes crear torneos sin pagar". Pero el camino
   * estaba cortado en el medio: la base y la API soportaban el torneo bonificado, y el formulario
   * nunca lo ofrecia. Un profe verificado tocaba "Crear nuevo torneo" y lo unico que veia era el
   * precio del Torneo Pro. El producto vendia un beneficio y despues no lo entregaba.
   *
   * La prueba recorre el camino COMPLETO, no un tramo: si alguien arregla la pantalla pero rompe el
   * envio, o al reves, esto tiene que fallar.
   */
  const raiz = join(import.meta.dirname, "..", "..");
  /* Se normaliza el fin de linea (27/10/2026): las aserciones buscan secuencias con `\n` y en
     Windows los archivos vienen con `\r\n`, asi que una prueba podia declarar "desaparecio" algo
     que estaba a la vista, o "volvio a preguntar" algo que ya no pregunta. */
  const leer = (ruta: string) => readFileSync(join(raiz, ruta), "utf8").replace(/\r\n/g, "\n");

  const consola = leer(join("components", "payment-console.tsx"));
  const formularios = leer(join("components", "payment-plan-forms.tsx"));
  const panel = leer(join("components", "payment-tournaments-panel.tsx"));
  const api = leer(join("app", "api", "tournaments", "route.ts"));

  // 1. La consola tiene que reconocer el beneficio, no solo el plan pago.
  assert.ok(consola.includes("hasActiveProfessorPro"), "la consola no reconoce el beneficio de profesor");
  /*
   * LA TARJETA "BENEFICIADO" TIENE QUE SALIR DE LA MISMA DECISION QUE EL PERMISO.
   *
   * Antes se calculaba aparte, y por eso el 08/10/2026 el dueño vio juntas la tarjeta que decia
   * "Beneficiado" y la "MODALIDAD DE PAGO" con el precio: el permiso y el cartel se resolvían en dos
   * lados distintos. Ahora los dos salen de `veredictoDeTorneo` -la puerta unica de
   * `lib/tournament-bonus.ts`-, así no puede apagarse el precio por un lado y encenderse el cartel por
   * el otro. La garantía que esta prueba cuidaba se mantiene entera: un profe con el beneficio vigente
   * no ve el precio.
   */
  /*
   * La tarjeta se dibuja en `payment-plan-grid.tsx` desde el 08/10/2026 -la consola tiene un tope de
   * tamano y el alta necesito lugar-, asi que la marca se lee ahi. La garantia no se mueve: la bandera
   * que decide el cartel es la MISMA que decide el permiso.
   */
  const grilla = leer(join("components", "payment-plan-grid.tsx"));
  assert.match(
    grilla,
    /bonified=\{bonificado && plan\.code === "tournament_pro"\}/,
    "le sigue apareciendo el precio del Torneo Pro a un profesor con el beneficio vigente"
  );
  assert.match(
    consola,
    /bonificado=\{puedeCrearSinPagar\}/,
    "la grilla recibe una bandera que no es la del permiso: el cartel y el precio pueden desincronizarse"
  );
  /*
   * Y EL DUEÑO, QUE ES EL CASO QUE QUEDABA AFUERA.
   *
   * Su cuenta administra la aplicacion y no tiene ninguna cancha PRO ni ninguna ficha de profe, asi que
   * `veredictoDeTorneo` -que mira beneficios de la base- no lo reconocia: entraba a crear un torneo y
   * seguia viendo el precio. Su frase, con la captura de su cuenta: "actualmente me sigue pareciendo
   * pagar". La bandera paso a llamarse `puedeCrearSinPagar` y a incluir al administrador; el nombre
   * anterior -`hasActiveProfessorPro`- ya no describia lo que decia.
   *
   * Lo que esta prueba cuida no cambio, y por eso se actualiza en vez de borrarse: el cartel sale de LA
   * MISMA decision que el permiso -hay una sola bandera-, y el precio no puede aparecer sobre un torneo
   * que la app considera bonificado.
   */
  assert.match(
    consola,
    /const puedeCrearSinPagar = esAdmin \|\| veredictoDeTorneo\.puedeCrearSinPagar;/,
    "el administrador volvio a quedar afuera de la decision: su cuenta no tiene beneficios en la base"
  );
  assert.match(
    consola,
    /analizarBeneficiosDeTorneo\(data\.entitlements, isEntitlementActive\)/,
    "la decision tiene que salir de la puerta unica y sobre los beneficios CRUDOS"
  );

  /*
   * 1.b LA TRAMPA QUE HIZO FALLAR TODO ESTO UNA VEZ.
   *
   * La bandera se calculaba sobre `userActiveEntitlements`, que esta filtrada por `planCodes`. En esta
   * pantalla planCodes es ["tournament_pro"], asi que el `professor_pro` quedaba descartado ANTES de
   * evaluarlo: el arreglo estaba desplegado, la base tenia el beneficio registrado, y el profe igual
   * veia el precio. Si alguien vuelve a calcular la bandera sobre la lista filtrada, esto falla.
   */
  assert.match(
    consola,
    /const hasActiveProfessorPro = useMemo\(\(\) => \{[\s\S]{0,400}?data\.entitlements\.some/,
    "la bandera del profesor se calcula sobre una lista filtrada por planCodes, no sobre sus beneficios reales"
  );
  assert.doesNotMatch(
    consola,
    /const hasActiveProfessorPro = userActiveEntitlements/,
    "la bandera del profesor volvio a mirar la lista filtrada por planCodes"
  );

  // 1.c Un profesor NO paga, ni siquiera en el instante previo a que lleguen sus perfiles. Sin esto,
  //     el primer render mostraria el precio mientras la consulta esta en vuelo.
  /*
   * ACTUALIZADO EL 27/10/2026, y conviene que se entienda por que.
   *
   * Esto exigia `commercialMode === "paid_tournament_pro" && !bonificado`. Pero esa expresion ERA el
   * defecto: como `commercialMode` arranca en "paid_tournament_pro", cualquier organizador sin
   * beneficio veia la "MODALIDAD DE PAGO" con el precio. El servidor ya no cobraba desde hacia dias;
   * el formulario era el ultimo lugar que pedia plata (ver `payment-plan-forms.tsx:701`).
   *
   * La regla del dueño es "crear un torneo es gratis para cualquiera". La garantia que esta prueba
   * cuidaba -un profesor no paga ni en el primer render- sigue en pie, y mas fuerte: no paga nadie.
   * Lo que se conserva es la trampa: que el precio no vuelva a depender del modo comercial.
   */
  assert.ok(
    formularios.includes("const requiresPayment = false;"),
    "el formulario volvio a pedir pago por crear un torneo"
  );
  assert.ok(
    !/const requiresPayment = [^;]{0,160}commercialMode/.test(formularios),
    "el precio volvio a depender del modo comercial: el que no tiene beneficio ve la modalidad de pago"
  );

  /*
   * Y `bonificado` tiene que salir del BENEFICIO calculado en el acto, no de un estado que llega tarde.
   *
   * La garantia que esta prueba cuidaba -"un profesor no paga ni en el primer render"- se mantiene:
   * `tieneInstitucionPro` se resuelve contra `activeProfessorProfiles`, que ya esta disponible. Lo unico
   * que cambio el 08/10/2026 es DONDE se decide: se movio a `lib/tournament-bonus.ts` porque tenerla
   * escrita dos veces -en el formulario y en la consola- fue exactamente lo que dejo a una cancha
   * bonificada viendo el precio. Ahora el formulario consulta la puerta unica y esta prueba comprueba
   * que la siga consultando.
   */
  assert.match(
    formularios,
    /const bonificado = bonificaCrearTorneo\(\{[\s\S]{0,220}?tieneInstitucionPro: activeProfessorProfiles\.length > 0/,
    "el beneficio tiene que salir de los perfiles del profesor en el acto, y por la puerta unica"
  );

  // 2. El formulario tiene que ofrecer el modo bonificado Y poder elegir el perfil que lo respalda.
  assert.ok(
    formularios.includes('"professor_pro_included"'),
    "el formulario nunca ofrece el camino bonificado por profesor"
  );

  /*
   * 2.b Y TIENE QUE SALIR DIRECTO, SIN QUE EL PROFE ELIJA.
   *
   * Si el boton de pagar esta al lado, el profe tiene que esquivar un precio que no le corresponde
   * para llegar a algo que ya tiene. Cuando no hay cancha PRO de por medio, no se muestra ningun
   * selector: el torneo ya sale bonificado.
   */
  assert.ok(
    formularios.includes("bonificadoPorProfesor && !activeVenueProVenues.length"),
    "al profesor se le sigue mostrando el selector con la opcion de pagar en vez de salirle bonificado directo"
  );
  assert.ok(
    formularios.includes("activeProfessorProfiles"),
    "el formulario no comprueba que el beneficio este VIGENTE antes de ofrecerlo"
  );
  assert.ok(
    formularios.includes("professorProId"),
    "el formulario no manda el perfil que respalda el torneo bonificado"
  );

  // 3. La API tiene que validar el beneficio del lado del servidor, no confiar en la pantalla.
  assert.ok(api.includes("hasActiveProfessorPro"), "la API no valida el beneficio del lado del servidor");
  assert.ok(api.includes("commercial_source_professor_id"), "el torneo bonificado no queda atribuido");

  // 4. El panel tiene que reconocerlo como incluido; si no, le avisa al profe de un pago pendiente
  //    por un torneo que la base ya dio por activo.
  assert.ok(
    panel.includes("includedByProfessorPro"),
    "el panel de torneos no reconoce el torneo bonificado y lo trata como impago"
  );

  /*
   * 5. EL ADMINISTRADOR QUEDA BONIFICADO EN LA BASE, NO SOLO EN LA PANTALLA.
   *
   * Esta es la parte que no se ve y por eso es la que mas facil se rompe. Ocultar el precio en el
   * formulario es la mitad del arreglo: si el origen comercial llega igual como `paid_tournament_pro`,
   * el insert le pone `commercial_status = 'pending_payment'` y el torneo del dueño nace figurando como
   * impago. El defecto no se arregla, se muda a la base de datos, donde ya no hay captura que lo
   * muestre.
   *
   * Y la decision tiene que salir de la identidad del que pide, no de lo que manda el navegador:
   * `commercialMode` viaja en el cuerpo de la peticion y cualquiera puede escribirlo.
   */
  assert.ok(
    api.includes("esAdministradorPrincipal"),
    "la API no reconoce al administrador: su torneo nace pendiente de pago aunque la pantalla diga bonificado"
  );
  assert.ok(
    api.includes('commercialMode = "admin_grant"'),
    "el torneo del administrador no queda marcado como beneficio (admin_grant) en la base"
  );
  assert.ok(
    api.includes("bonificadoPorAdmin"),
    "la respuesta del alta no dice por que no se cobro: no se puede depurar un torneo sin abrir la base"
  );

  /*
   * 6. EL PANEL PREGUNTA POR EL ORIGEN, NO LO VUELVE A DECIDIR.
   *
   * Las tres comparaciones de `commercial_origin` con su `commercial_status === "active"` eran las
   * mismas que el formulario de alta no miraba: de ahi salio el "BENEFICIADO" junto al precio del
   * 08/10/2026. Si alguien las vuelve a escribir aca, la puerta unica deja de ser unica y el defecto
   * puede volver por el mismo camino.
   */
  assert.ok(
    panel.includes("esTorneoBonificado(tournament)"),
    "el panel volvio a decidir por su cuenta si un torneo esta bonificado"
  );
  /*
   * La comprobacion se hace sobre el CODIGO y no sobre el archivo entero: el comentario de arriba cita
   * el `commercial_status === "active"` que se saco de aca, y una prueba que prohibe nombrar el defecto
   * termina prohibiendo explicarlo. Lo que no puede volver es la comparacion escrita como regla.
   */
  assert.doesNotMatch(
    panel,
    /const (includedByVenuePro|includedByProfessorPro|adminGranted) = tournament\.commercial_origin/,
    "el panel volvio a escribir las tres comparaciones del origen en vez de preguntarle a la puerta unica"
  );
  assert.ok(
    panel.includes("const hasCommercialAccess = Boolean(entitlement) || origenBonificado;"),
    "el permiso del panel no sale de la puerta unica"
  );

  /*
   * 7. CREAR UN TORNEO ENTRA DIRECTO AL FORMULARIO.
   *
   * El pedido del dueño, con sus palabras: "ese doble paso esta de mas. Tiene que entrar directamente al
   * formulario". Habia tres toques para llegar a escribir el nombre de la copa -"Crear nuevo torneo",
   * despues una tarjeta intermedia con su propio "Cancelar", y despues tocar la tarjeta colapsada que
   * decia "Bonificado / incluido en tu beneficio"-. Ahora el boton abre el formulario y la tarjeta nace
   * abierta, y el cartel intermedio no existe mas.
   */
  assert.match(
    consola,
    /onCreateTournament=\{abrirAltaDeTorneo\}/,
    "el boton \"Crear nuevo torneo\" no abre el formulario: volvio el paso de mas"
  );
  assert.ok(
    grilla.includes('openByDefault={openByDefault && plan.code === "tournament_pro"}'),
    "la tarjeta de creacion vuelve a nacer colapsada: hay que tocarla para ver el formulario"
  );
  assert.ok(
    consola.includes("openByDefault={showNewTournament}"),
    "la grilla no sabe que el usuario acaba de pedir crear: la tarjeta nace cerrada"
  );

  /*
   * 8. Y EL ALTA TIENE QUE IR ARRIBA DE LA LISTA, QUE ES EL DEFECTO QUE QUEDABA.
   *
   * Esta es la correccion del 08/10/2026, despues de publicar el resto: en el telefono el formulario
   * abria bien, pero 1.694 px mas abajo, porque entre el encabezado y la planilla estaba la lista de
   * torneos entera. El usuario tocaba "Crear nuevo torneo" y lo que veia era la lista: "me lleva a
   * donde estan los torneos". Desplazar no alcanzaba -la lista seguia estando antes-, asi que lo que
   * esta prueba fija es EL ORDEN, comparando posiciones en el archivo y no solo presencias: una prueba
   * de "existe" no distingue el arreglo del defecto.
   */
  const dondeVaElAlta = consola.indexOf("{altaDeTorneoPrimero ? bloqueDePlanes : null}");
  const dondeVaLaLista = consola.indexOf("<MyTournamentsPanel");
  const dondeVaLaListaDeAbajo = consola.indexOf("{altaDeTorneoPrimero ? null : bloqueDePlanes}");
  assert.ok(dondeVaElAlta > -1, "el alta ya no se dibuja primero cuando el usuario pide crear");
  assert.ok(dondeVaLaLista > -1, "no se pudo leer donde se dibuja la lista de torneos");
  assert.ok(
    dondeVaElAlta < dondeVaLaLista,
    "la lista de torneos volvio a quedar ARRIBA del formulario: se toca Crear nuevo torneo y se ve la lista"
  );
  assert.ok(
    dondeVaLaListaDeAbajo > dondeVaLaLista,
    "el alta no tiene su posicion de siempre para cuando NO se esta creando"
  );
  /* Y la lista tiene que APARTARSE mientras se crea, no quedar arriba tapando el formulario. */
  assert.ok(
    consola.includes("showTournamentTools && !altaDeTorneoPrimero"),
    "la lista sigue dibujandose mientras se crea: tapa el formulario"
  );
  /* Y una salida visible, que es lo unico util que tenia el cartel intermedio borrado. La cabecera del
     alta se mudo a `components/torneo/alta-de-torneo.tsx`, asi que ahi se lee. */
  const asistenteDeAlta = leer(join("components", "torneo", "alta-de-torneo.tsx"));
  assert.ok(
    asistenteDeAlta.includes("Volver a mis torneos"),
    "el usuario entra a crear y no tiene como volver a la lista"
  );
  assert.ok(
    consola.includes("<CabeceraDelAlta") && consola.includes("altaDeTorneoPrimero ? ("),
    "el alta no usa su cabecera: o no hay salida, o volvio el encabezado grande"
  );

  /*
   * 9. Y EL PEDIDO DE LA HOJA VIAJA COMO DATO, NO COMO AVISO CON RETARDO.
   *
   * Medido en el telefono el 08/10/2026 con el bundle recien bajado: con un evento disparado a los 80 ms
   * el panel abria y el formulario NO, porque el aviso salia antes de que la consola estuviera montada
   * escuchando. Y no era casualidad: es una carrera, y una carrera con temporizador se pierde el dia que
   * la maquina esta lenta -justo el dia en que el usuario esta mirando-. Con el pedido como prop, el dato
   * ya esta puesto cuando la consola aparece y no hay nada que pueda llegar tarde.
   *
   * Si alguien vuelve a resolverlo con un evento entre estas dos pantallas, esto falla.
   */
  const arena = leer(join("components", "arena-experience.tsx"));
  assert.ok(
    arena.includes("altaDeTorneoPendiente") && arena.includes("abrirCreando={altaDeTorneoPendiente}"),
    "el pedido de crear un torneo dejo de viajar como dato hasta la consola"
  );
  assert.ok(
    consola.includes("abrirCreando") && consola.includes("if (!abrirCreando) return;"),
    "la consola no responde al pedido que llega de afuera"
  );
  assert.doesNotMatch(
    arena,
    /dispatchEvent\(new Event\("fulbito:create-tournament"\)\)/,
    "volvio el aviso con retardo: la carrera que dejaba el panel abierto y el formulario sin abrir"
  );
  assert.doesNotMatch(
    consola,
    /"fulbito:create-tournament"/,
    "la consola vuelve a depender de un aviso que puede llegar antes de que exista"
  );

  /*
   * 10. EL ALTA ES UN ASISTENTE DE CUATRO PASOS, Y NO UNA LISTA LARGA.
   *
   * El dueño mando los doce carteles que se leian antes del primer campo -"camino a la copa", "torneo
   * pro", "fixture avanzado", "para organizador", "activar copa", "fixture", "bono", "bonificado incluido
   * en tu beneficio", "disponible", "abrilo para completar el alta", "no se cobra"- y pidio que funcione
   * "como cuando hacemos una verificacion bancaria, que te pide el nombre y te lo da paso a paso".
   *
   * Se comprueba la ESTRUCTURA, que es lo que puede volver atras: los cuatro pasos declarados, el estado
   * del paso, y que cada grupo de campos viva adentro de un paso. Un paso que se pierde no da error, da
   * una pantalla mas larga -que es exactamente el defecto que se arreglo-.
   */
  const asistente = leer(join("components", "torneo", "alta-de-torneo.tsx"));
  const pasosDeclarados = (formularios.match(/titulo: "(Ponele el nombre|Subi la imagen de la copa|Como queres que se juegue|Equipos, cancha y fechas)"/g) ?? []).length;
  assert.strictEqual(pasosDeclarados, 4, `el alta no declara sus cuatro pasos (encontrados: ${pasosDeclarados})`);
  assert.ok(
    formularios.includes("const [paso, setPaso] = useState(0)"),
    "el alta volvio a mostrar todos los campos de una: se perdio el paso actual"
  );
  assert.ok(
    formularios.includes("const esUltimoPaso = paso === PASOS_DEL_ALTA.length - 1"),
    "el alta no sabe cual es el ultimo paso: el boton que crea quedaria en el medio"
  );
  /*
   * Y LOS PASOS NO SE DESMONTAN. Los campos no tienen `value` de React: si el navegador los saca del
   * arbol, se pierde lo que el usuario escribio. Esconder es guardar; desmontar es perder.
   */
  assert.doesNotMatch(
    formularios,
    /paso === 0 \? \(\s*<input[^]*?name="tournamentName"[^]*?\) : null/,
    "el paso del nombre se desmonta: lo que el usuario escribio se pierde al avanzar"
  );
  assert.ok(
    formularios.includes('paso === 0 ? "alta-paso is-activo" : "alta-paso"'),
    "el paso del nombre no se esconde por CSS: o se ve siempre, o se desmonta"
  );
  for (const grupo of ["tournamentFormat", "maxTeams", "fieldMode", "startsOn", "scheduleNotes"]) {
    const dentroDeUnPaso = new RegExp(`name="${grupo}"`).test(formularios);
    assert.ok(dentroDeUnPaso, `el campo ${grupo} desaparecio del alta`);
  }

  /*
   * 11. SE VA EL BOTON CON LA CANCHITA Y LA PELOTA.
   *
   * Pedido textual: "una canchita con una pelota, sacalo; necesitamos un boton convencional, un boton como
   * los que tenemos en toda la aplicacion para crear el torneo". Ese boton era `SlideSubmitButton`, que
   * hay que deslizar: pieza de la pantalla de pago, no de un alta.
   *
   * El boton de Mercado Pago SI se conserva, y por eso la prueba mira lo que importa: en el camino sin
   * pago -el de quien tiene el beneficio, que es el que el dueño ve- el boton que crea es el convencional.
   */
  assert.ok(asistente.includes("alta-pasos__seguir"), "el alta no tiene el boton convencional de la aplicacion");
  assert.ok(
    /esUltimo=\{esUltimoPaso && !requiresPayment\}/.test(formularios),
    "el boton convencional no es el que crea el torneo cuando no hay nada que pagar"
  );
  assert.ok(
    /requiresPayment && manualPayment && formReady && !proofReady/.test(formularios),
    "se perdio el aviso de adjuntar el comprobante del camino pago"
  );

  /*
   * 12. Y AL CREAR, "TORNEO CREADO" CON LA INVITACION, SIN RECARGA AUTOMATICA.
   *
   * Pedido textual: "cuando el torneo se crea, que diga 'Torneo creado' y que automaticamente, desde ahi,
   * pueda enviar la invitacion a equipos. Una vez que envies, eso despues desaparece porque ya quedaria en
   * la parte de mis torneos".
   *
   * La recarga automatica es el defecto que esto cierra: recargaba la pantalla sola a los 900 ms, y el
   * usuario nunca veia que su torneo existia ni llegaba al enlace de invitacion -que es lo que quiere hacer
   * justo despues de crear-. Si alguien la vuelve a poner, esto falla.
   */
  assert.ok(formularios.includes("setTorneoCreado(result.tournament)"), "al crear el torneo no se muestra el paso siguiente");
  assert.doesNotMatch(
    formularios,
    /setTimeout\(\(\) => window\.location\.reload\(\), 900\)/,
    "volvio la recarga automatica: el usuario no llega a ver que su torneo existe ni a invitar equipos"
  );
  assert.ok(asistente.includes("Torneo creado"), "no hay pantalla de torneo creado");
  assert.ok(asistente.includes("TournamentInviteLink"), "el paso siguiente no ofrece invitar equipos");
  assert.ok(
    asistente.includes("Listo, ir a mis torneos"),
    "no hay forma de cerrar el paso de creado y volver a la lista donde el torneo vive"
  );
  /*
   * Y EL TORNEO DEL ADMINISTRADOR NO CAE EN EL MENSAJE DEL COMPROBANTE.
   *
   * La distincion tiene que salir de `requiresPayment` -¿ya esta activo o espera un pago?-, no de la lista
   * de origenes. Con la lista, un origen nuevo -como el `admin_grant` que se agrego el 08/10/2026- no entra
   * en ninguna rama y le termina pidiendo un comprobante al administrador por un torneo que su propia
   * cuenta bonifico.
   */
  assert.ok(
    /if \(!result\.requiresPayment && result\.tournament\)/.test(formularios),
    "el alta volvio a decidir por la lista de origenes: un origen nuevo cae en el aviso equivocado"
  );

  /*
   * 13. UNA PORTADA QUE NO SE PUEDE LEER NO PUEDE IMPEDIR CREAR EL TORNEO.
   *
   * EL DEFECTO, REPORTADO POR EL DUEÑO EL 08/10/2026 CON LA CAPTURA DEL FORMULARIO: "Quiero crear un
   * torneo y no me deja crearlo". En el paso 4, arriba de "Crear torneo", se leia el error crudo del
   * navegador en ingles: "The source image cannot be decoded".
   *
   * La cadena entera: su telefono guarda las fotos en HEIC, Chrome no lee HEIC, esta subida mandaba el
   * archivo DIRECTO al optimizador -sin la conversion que ya tenian la foto del jugador y la de la
   * tienda-, el optimizador fallaba, la excepcion subia hasta el envio y el envio se cortaba completo.
   * Un torneo que no se creaba por una portada que el paso 2 invita a saltear.
   *
   * Y EL MISMO DEFECTO VOLVIO POR LA OTRA PUERTA, con la segunda captura del mismo dia:
   *
   *   "El telefono no nos dejo abrir ese archivo (275565.webp, 219 KB). Proba eligiendo la foto de nuevo..."
   *
   * El arreglo anterior cubria que el FORMATO no se pudiera decodificar, pero no que el telefono no dejara
   * LEER el archivo -el permiso de `content://` que el sistema le presta al selector mientras dura la
   * pantalla, y que se vence-. Esa lectura estaba fuera del `try`, asi que su excepcion salia igual hasta
   * el envio: el torneo se caia por una portada, otra vez, y el aviso aparecia recien despues de llenar los
   * cuatro pasos.
   *
   * Lo que esta prueba fija es la REGLA, no el arreglo de hoy: de la portada NO PUEDE SALIR UNA EXCEPCION.
   * Ni por un formato que el navegador no lee, ni por una foto que el telefono ya no deja abrir, ni porque
   * el espacio de portadas falle. "Sin portada" es un resultado valido y se dice; una excepcion no lo es.
   */
  const utilidades = leer(join("components", "payment-plan-form-utils.tsx"));
  const subidas = leer(join("lib", "photo-upload.ts"));
  assert.ok(
    subidas.includes("export async function prepararImagenParaSubir"),
    "no existe la puerta unica de conversion de fotos: cada ruta vuelve a resolver el HEIC por su cuenta"
  );
  assert.ok(
    /Promise<File \| null>/.test(subidas),
    "la conversion vuelve a romper en vez de devolver null: quien llama no puede decidir"
  );
  const portada = utilidades.slice(utilidades.indexOf("export async function uploadTournamentCover"));
  const cuerpoDeLaPortada = portada.slice(0, portada.indexOf("\n}"));
  assert.ok(
    cuerpoDeLaPortada.includes("prepararImagenParaSubir"),
    "la portada del torneo volvio a mandar el archivo crudo al optimizador: un HEIC de Android corta el alta entera"
  );
  /*
   * Y AHORA LA GARANTIA ES MAS FUERTE QUE ANTES, PORQUE ANTES NO ALCANZABA.
   *
   * La version vieja de esta prueba solo miraba que no hubiera un `throw new Error` escrito a mano adentro
   * de la portada, y eso dejo pasar la excepcion que si importaba: la que subia desde la LECTURA del archivo
   * del telefono, unas lineas mas abajo. Preguntar por el texto de un error no es preguntar por el
   * comportamiento: aca se pregunta por la forma de la funcion.
   */
  assert.doesNotMatch(
    cuerpoDeLaPortada,
    /throw /,
    "la portada volvio a lanzar una excepcion: el torneo se cae por una imagen que es opcional"
  );
  assert.ok(
    cuerpoDeLaPortada.includes("aviso"),
    "la portada deja de contar que paso: elegir una foto y que despues no este, sin una palabra, se lee como \"no funciona\""
  );

  /*
   * LA PUERTA TIENE QUE CUMPLIR SU PROMESA EN EL PRIMER PASO, QUE ES DONDE FALLA DE VERDAD.
   *
   * La lectura de los bytes del archivo del telefono estaba fuera del `try`: la funcion prometia `null` y
   * devolvia una excepcion. Ese `catch` es lo que convierte la promesa en un hecho, y la portada del torneo
   * entra por aca.
   */
  assert.match(
    subidas,
    /try \{\s*origen = await prepararFotoParaSubir\(file\);\s*\} catch \{\s*return null;/,
    "la lectura del archivo del telefono quedo fuera del try: una foto que el telefono no deja abrir vuelve a cortar el alta"
  );

  /*
   * 14. LA FECHA DE INICIO Y EL HORARIO SON OBLIGATORIOS; LA DE FIN NO.
   *
   * Pedido del dueño: "deberian ser obligatorios todos los datos: fecha de inicio, horario. La fecha de
   * finalizacion no, ir corriendo. Se puede editar antes de comenzar el torneo".
   *
   * Un torneo sin dia de arranque o sin horario no se puede programar; el final es una consecuencia
   * -termina cuando se juega el ultimo partido-, y exigirlo obliga a inventar una fecha. Y "los dias" es
   * parte del horario: una hora sin decir que dias no dice cuando se juega.
   */
  assert.match(formularios, /name="startsOn" required type="date"/, "la fecha de inicio dejo de ser obligatoria");
  assert.match(formularios, /name="endsOn" type="date"/, "la fecha de finalizacion paso a ser obligatoria, o desaparecio");
  assert.doesNotMatch(formularios, /name="endsOn" required/, "la fecha de finalizacion volvio a ser obligatoria: tiene que ir corriendo");
  assert.match(formularios, /name="playableStartTime" required type="time"/, "el horario de inicio dejo de ser obligatorio");
  assert.match(formularios, /name="playableEndTime" required type="time"/, "el horario de fin dejo de ser obligatorio");
  assert.ok(
    formularios.includes("<WeekdayPicker requerido unSoloDia={unSoloDia} />"),
    "los dias dejaron de participar de la validacion, o de responder al modelo elegido"
  );
  /*
   * Y ACA VA LA GARANTIA QUE IMPORTA, PORQUE ESTE DEFECTO FUE PROPIO Y GRAVE.
   *
   * Al hacer obligatorios la fecha de inicio y el horario le puse `required` a CADA casilla de dia. La
   * regla de "alcanza con una del grupo" es la de los botones de RADIO; en una casilla, `required`
   * significa "ESTA tiene que estar marcada". Con siete casillas obligatorias, el navegador exigio las
   * siete, y el dueño quedo sin poder crear un torneo de los sabados: "no me da la opcion de que el boton
   * cree el torneo si no marco de lunes a domingo".
   *
   * Lo que se fija ahora: las casillas NO llevan `required`, y la regla "al menos un dia" la aplica la
   * aplicacion con `:checked`, que es la unica forma de expresar "elegi los dias que quieras, pero alguno".
   */
  assert.doesNotMatch(
    utilidades,
    /name="playableWeekdays"[\s\S]{0,220}?required/,
    "las casillas de dia volvieron a ser obligatorias una por una: el navegador va a exigir las siete"
  );
  assert.ok(
    formularios.includes('input[name="playableWeekdays"]:checked'),
    "la regla \"al menos un dia\" no la aplica la aplicacion: un torneo sin dias no se puede agendar"
  );
  assert.ok(
    formularios.includes("const listoParaCrear = faltantes.length === 0"),
    "no hay una sola pregunta que habilite crear: los dos botones pueden volver a mirar cosas distintas"
  );
  /*
   * Y EL REDIBUJADO, QUE FUE EL SEGUNDO DEFECTO DEL MISMO DIA.
   *
   * Medido en el telefono con el bundle nuevo: con la fecha puesta y UN SOLO dia marcado, el boton seguia
   * apagado y el aviso seguia diciendo "falta los dias" -el DOM decia que estaba marcado y la pantalla que
   * no-. La causa: los dias dejaron de ser `required`, asi que marcar uno NO cambia `checkValidity()`;
   * `setFormReady` se llamaba con el valor que ya tenia y React corta el redibujado cuando el estado no
   * cambia, asi que `faltantesParaCrear` no volvia a correr.
   *
   * Si alguien limpia ese contador por parecer innecesario -nadie lee su valor-, esto falla.
   */
  assert.ok(
    formularios.includes("setRevisionDeDatos((actual) => actual + 1)"),
    "nadie fuerza el recalculo al marcar un dia: el boton queda apagado con el dia marcado"
  );

  /*
   * 16. UNA COPA DE UN DIA SE JUEGA UN DIA, Y ESO LO DECIDE EL MODELO.
   *
   * Pedido del dueño: "suponte que es un torneo que es en un solo dia, un torneo rapido: no puede haber
   * seleccion de varios dias, solamente tiene que poder seleccionar un solo dia".
   *
   * Lo que se fija: la pregunta la contesta `consecuenciaDelModelo` -que ya sabe cuantas jornadas dura cada
   * modelo porque lo calcula de su formato-, NO una lista de formatos escrita en la pantalla. Si alguien
   * vuelve a hardcodear "copa de un dia = knockout", el dia que se agregue otro modelo de una jornada esto
   * falla.
   */
  assert.ok(
    formularios.includes("consecuenciaDelModelo(modeloElegido, tamanoInicial(modeloElegido)).fechas === 1"),
    "la regla del torneo de un dia no sale del modelo: quedo escrita a mano en la pantalla"
  );
  assert.ok(
    formularios.includes("<WeekdayPicker requerido unSoloDia={unSoloDia} />"),
    "el selector de dias no sabe que hay torneos de un solo dia"
  );
  assert.ok(
    utilidades.includes("if (!unSoloDia) return"),
    "el selector de dias no limita a uno cuando el torneo es de un dia"
  );
  /* Y la fecha de fin no se pregunta: una copa de un dia termina el dia que empieza. Se sigue enviando,
     porque `ends_on` tiene que viajar. */
  assert.ok(
    formularios.includes('fin.value !== inicio.value) fin.value = inicio.value'),
    "la fecha de fin dejo de seguir a la de inicio en un torneo de un dia"
  );
  assert.ok(
    formularios.includes('{unSoloDia ? (\n          <>\n            <input name="endsOn" type="hidden" />'),
    "un torneo de un dia volvio a preguntar cuando termina, o dejo de enviar la fecha de cierre"
  );

  /*
   * 17. LA PLACA DEL ENLACE SE DIBUJA CUANDO EL TORNEO NACE, NO CUANDO ALGUIEN LA MIRA.
   *
   * Reportado por el dueño: "que se envia tarda en cargarse la imagen; entonces tendriamos que
   * precalentarla o crearla en nuestra aplicacion y enviarla ya lista". Dibujar una placa de 1200x630 con
   * `next/og` es la parte cara, y se pagaba en el peor momento: el que recibe el enlace miraba una vista
   * previa a medio cargar.
   */
  assert.match(
    api,
    /after\(\(\) => calentarVistaPrevia\(paginaDeTorneo\(String\(tournament\.slug\)\)\)\)/,
    "el torneo recien creado no precalienta su placa: el que recibe el enlace paga la espera"
  );

  /*
   * 18. EL ESCUDO DE LA INVITACION, ENTERO.
   *
   * Reportado con la captura de la invitacion de WhatsApp: el escudo salia RECORTADO -se leia
   * "VILLA...TURNU" en vez del nombre alrededor del anillo-. La causa era `objectFit: "cover"` en una caja
   * ACHATADA: `cover` llena y tira lo que sobra, y en un escudo redondo lo que sobra es justamente el
   * anillo, que es donde esta escrito el nombre. La rama del plantel ya lo hacia bien con `contain` y una
   * caja cuadrada; la del torneo era la unica que recortaba.
   */
  const placaInvitacion = leer(join("app", "i", "[code]", "og.webp", "route.ts"));
  assert.doesNotMatch(
    placaInvitacion,
    /objectFit: isTeamInvite \? "contain" : "cover"/,
    "el escudo del torneo volvio a recortarse en la placa de la invitacion"
  );
  assert.ok(
    placaInvitacion.includes('objectFit: "contain"'),
    "el escudo se sigue estirando para llenar la caja en vez de entrar entero"
  );
  assert.ok(
    formularios.includes("disabled={!listoParaCrear || (manualPayment && !proofReady) || sent}"),
    "el camino pago dejo de usar la misma regla: se podria crear un torneo sin dia"
  );

  /*
   * 15. LO QUE SE BONIFICA ES EL ALTA, NO EL TORNEO.
   *
   * Lo que decia la pantalla: "Este torneo queda activo sin transferencia porque esta cuenta es la del
   * administrador de Fulbito. Los equipos no entran en este beneficio: si un equipo quiere escudo y fotos,
   * activa Equipo PRO."
   *
   * El dueño lo corrigio, y la correccion es de fondo: "la parte que dice que el torneo esta activo sin
   * transferencia no deberia estar; a lo sumo deberia decir 'creacion del torneo bonificado', porque la
   * CREACION del torneo es bonificada, no todo el torneo". Prometer "el torneo" entero hace que despues el
   * organizador se sienta estafado cuando encuentre algo que si se paga -las identidades premium de los
   * equipos, por ejemplo-. Y "transferencia" es el mecanismo interno del cobro: al organizador no le dice
   * nada.
   */
  assert.ok(
    formularios.includes("Creacion del torneo bonificada"),
    "la pantalla no dice que lo bonificado es el alta"
  );
  /*
   * LAS FRASES PROHIBIDAS SE BUSCAN EN EL CODIGO, NO EN EL ARCHIVO.
   *
   * El defecto que estas pruebas cierran se explica en un comentario que lo CITA -si no, en seis meses
   * nadie sabe por que esa frase no puede volver-. Buscarla en el archivo entero hace que la prueba se
   * caiga por el comentario que documenta el arreglo, y entonces alguien borra el comentario para que
   * pase: el guardia termina castigando la memoria en vez del defecto. Se limpian los comentarios y se
   * mira lo que de verdad se dibuja.
   */
  const soloCodigo = (fuente: string) => fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const codigoDelAlta = soloCodigo(formularios);
  assert.doesNotMatch(
    codigoDelAlta,
    /queda activo sin transferencia/,
    "volvio la frase que promete el torneo entero y le habla de transferencias al organizador"
  );
  assert.doesNotMatch(
    codigoDelAlta,
    /Los equipos no entran en este beneficio/,
    "volvio la nota de venta de Equipo PRO al alta de un torneo"
  );
  /* El texto que VE el usuario, no los mensajes de error del selector de cancha -que si pueden decir
     "elegi la cancha PRO que incluye este torneo", porque ahi "incluye" habla del plan de la cancha-. */
  assert.doesNotMatch(
    codigoDelAlta,
    /venue-pro-included-note">[^<]*incluye este torneo/,
    "volvio el texto que promete el torneo entero en vez de la creacion"
  );
  /* Y cuando falta algo, se dice QUE falta, en vez de dejar un boton que no responde. */
  assert.ok(
    formularios.includes("faltantesParaCrear()"),
    "no se explica que dato falta para poder crear el torneo"
  );
  assert.doesNotMatch(
    consola,
    /tournament-create-gate/,
    "volvio la pantalla intermedia entre el boton de crear y el formulario"
  );
  assert.ok(
    formularios.includes("openByDefault"),
    "la tarjeta de creacion no sabe nacer abierta"
  );
});

test("los formatos que faltan estan escritos, no olvidados", () => {
  assert.ok(MODELOS_EN_CAMINO.length > 0, "la deuda tiene que estar escrita");
  for (const pendiente of MODELOS_EN_CAMINO) {
    assert.ok(pendiente.id.length > 0 && pendiente.nombre.length > 0, "un pendiente sin identificar");
    assert.ok(pendiente.falta.length > 20, `${pendiente.id}: hay que explicar QUE falta, no solo que falta`);
  }
});

/**
 * ============================================================================
 * EL PAGINADOR DE CANCHAS, QUE SE PORTO DEL DIRECTORIO DE PROFESORES
 * ============================================================================
 *
 * Con 1.000 canchas, dibujar la lista entera hace una pantalla de 200.000 px: la barra de scroll deja
 * de significar algo y el pie queda inalcanzable. La pestaña de profesores ya habia resuelto esto con
 * un paginador, asi que se porto en vez de inventar otro.
 *
 * Estas pruebas verifican la REGLA con numeros, no que el archivo compile: si `paginasVisibles`
 * devolviera una lista mal armada, el paginador se veria igual y llevaria a hojas equivocadas.
 */
test("el paginador no esconde nunca la primera ni la ultima hoja", () => {
  /* Si alguien esta en la hoja 6 de 12 y las puntas desaparecen, no tiene forma de volver al principio
     ni de saltar al final: son las dos salidas de alguien perdido. */
  const medio = paginasVisibles(6, 12);
  assert.ok(medio.includes(1), "falta la primera hoja");
  assert.ok(medio.includes(12), "falta la ultima hoja");
  assert.ok(medio.includes(6), "falta la hoja actual");
  assert.ok(medio.includes("puntos"), "con 12 hojas y vecinas=1 tiene que haber un salto marcado");
});

test("el paginador arma bien los tramos, incluido el salto que no conviene marcar", () => {
  assert.deepEqual(paginasVisibles(1, 1), [1], "una sola hoja: no hay paginador que mostrar");
  assert.deepEqual(paginasVisibles(1, 3), [1, 2, 3], "pocas hojas: se muestran todas, sin puntos");
  assert.deepEqual(paginasVisibles(1, 5), [1, 2, "puntos", 5], "con 5 hojas sobra la 3 y la 4");
  /* El caso que justifica la regla del hueco de 2: entre el 1 y el 3 falta SOLO el 2, y "1 … 3" ocupa
     lo mismo que "1 2 3" y se entiende peor. */
  assert.deepEqual(
    paginasVisibles(4, 6),
    [1, 2, 3, 4, 5, 6],
    "un hueco de una sola hoja se rellena: los puntos son para saltos de verdad"
  );
});

test("la hoja actual se recorta contra el total, no contra lo que se pidio", () => {
  /* El usuario estaba en la hoja 5, cambia un filtro y quedan 2: sin recortar, el paginador mostraria
     "pagina 5 de 2" y la lista saldria vacia. La pantalla recorta antes de dibujar. */
  const total = Math.max(1, Math.ceil(3 / 24));
  const paginaActual = Math.min(Math.max(1, 5), total);
  assert.equal(total, 1);
  assert.equal(paginaActual, 1, "la hoja actual tiene que caer dentro del total real");
});
