import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/**
 * EL CODIGO, SIN COMENTARIOS.
 *
 * Las aserciones de "esto ya no esta" tienen que mirar lo que se EJECUTA, no lo que se explica. La primera
 * version de esta prueba fallo por su propia explicacion: el comentario que documenta el cambio cita el
 * texto que se saco, y el cita-lo-que-saque es exactamente lo que la asercion buscaba. Se quitan los
 * comentarios y la asercion vuelve a hablar del codigo.
 */
function codigo(fuente) {
  return fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");
}

/**
 * LA CONSOLA DE EQUIPO PRO DEJA DE OFRECER LO QUE EL EQUIPO YA TIENE (15/10/2026).
 *
 * COMO SE MIDIO, Y CON QUE. Desde el telefono, por ADB inalambrico + DevTools sobre la PWA: se capturo la
 * pantalla de Equipo entera -5.081 px de alto, 9 pantallas de scroll- y se leyo el DOM.
 *
 * El equipo elegido era "Prueba Circuito". Arriba, la propia pantalla decia "Prueba Circuito tiene Equipo Pro
 * activo". Abajo de todo, a 4.035 px, la consola de pago abria con "EQUIPO PRO / ACTIVA IDENTIDAD PREMIUM",
 * el parrafo del equipo y el precio.
 *
 * EL DIAGNOSTICO FACIL ERA FALSO, Y CONVIENE DEJARLO ESCRITO. La consola NO estaba cobrando dos veces: su
 * selector de equipos contenia UNA sola opcion, "Jdj9" -el unico equipo propio sin Equipo Pro-, asi que el
 * filtro de elegibilidad (`availableOwnedTeams`, en `payment-plan-forms.tsx`) hacia su trabajo. Lo que
 * faltaba era CONTEXTO: nada le decia a la consola cual era el equipo que el usuario estaba mirando, asi que
 * su encabezado solo podia hablar del plan en abstracto y se leia como una segunda oferta.
 *
 * LO QUE ESTA PRUEBA CUSTODIA
 *
 *  1. EL EQUIPO EN PANTALLA VIAJA A LA CONSOLA. `equipoEnFoco` es el dato que faltaba, y la pantalla de
 *     Equipo lo pasa. Sin esto, el encabezado vuelve a ofrecer a ciegas.
 *
 *  2. LA COPIA VIVE AFUERA. La decision no entraba en `payment-console.tsx`: su tope de peso de 20.000 bytes
 *     estaba a 60 del limite. El encabezado se mudo a `payment-console-head.ts` -exportado e importado, como
 *     las demas pantallas de `arena-experience`-, y con eso la consola no solo gano lugar: BAJO de peso. Si
 *     alguien vuelve a escribir la copia adentro, esta prueba lo frena antes de que el tope lo haga.
 *
 *  3. CON ESE DATO, EL ENCABEZADO INFORMA EN VEZ DE OFRECER. Si el equipo en foco ya tiene `team_pro`
 *     vigente, dice que ya lo tiene y hasta cuando vence. La regla es la MISMA que la de la pantalla
 *     (`selectedTeamProActive`) y la de la invitacion: no se escribe un tercer criterio.
 *
 *  4. EL PRECIO NO SE LEE SIN DESTINATARIO. El resumen de la tarjeta decia "$ 17.999 / mes" arriba de todo y
 *     el equipo aparecia recien mas abajo, adentro del formulario. Ahora el destino viaja con el precio
 *     cuando es inequivoco.
 *
 *  5. EL COBRO DE EQUIPO PRO NO PROMETE GRATUIDAD. Se fue el parrafo que anunciaba un equipo sin costo. El
 *     repo ya tenia la regla contraria escrita y custodiada en `alta-equipo-cuatro-pasos.test.mjs` ("NO HAY
 *     CAMINO GRATIS: EL CLUB ES GRATIS, EL EQUIPO PAGA"): la limpieza habia pasado por el asistente y habia
 *     dejado afuera esta pantalla. NO se toca el modelo -el equipo se crea y despues activa Pro, ver
 *     `no-free-teams.test.mjs`-: se saca la PROMESA.
 */
const consola = read("components/payment-console.tsx");
const encabezado = read("components/payment-console-head.ts");
const pantalla = read("components/arena-experience.tsx");
const tarjeta = read("components/payment-plan-card-shell.tsx");
const formularios = read("components/payment-plan-forms.tsx");
const planes = read("lib/payments.ts");

describe("la consola de Equipo Pro sabe que equipo esta mirando el usuario", () => {
  it("la consola acepta el equipo en foco", () => {
    assert.match(
      codigo(consola),
      /equipoEnFoco\?: \{ id: string; nombre: string \} \| null;/,
      "la consola dejo de aceptar `equipoEnFoco`: sin ese dato no puede saber que el equipo en pantalla ya pago"
    );
    assert.match(
      codigo(consola),
      /const beneficioEnFoco = equipoEnFoco/,
      "la consola perdio el calculo del equipo en foco: volveria a ofrecer a ciegas"
    );
  });

  it("la pantalla de Equipo le pasa el equipo seleccionado", () => {
    /*
     * EL DATO VIAJA CON OTRO NOMBRE DESDE EL 16/10/2026, y la intencion es la misma.
     *
     * La pantalla dejo de montar la consola de pago pelada y monta el asistente de cuatro pasos en modo
     * `soloPago`, porque el dueno pidio que el metodo de pago del Equipo Pro sea el mismo en TODAS las
     * pantallas. El asistente recibe el equipo como `equipoExistente` y lo usa para nombrarlo en la tarjeta
     * del plan -"Equipo Pro para X"-.
     *
     * Lo que se custodia no es el nombre de la prop sino el hecho: que la pantalla le diga al cobro QUE
     * equipo esta mirando el usuario. Sin ese dato el encabezado vuelve a ofrecer a ciegas.
     */
    assert.match(
      pantalla,
      /equipoExistente=\{selectedTeam \? \{ id: selectedTeam\.id, nombre: selectedTeam\.name \} : null\}/,
      "la pantalla de Equipo no le pasa el equipo al cobro: el encabezado no puede informar nada de este equipo"
    );
  });

  it("la regla es la misma que la de la pantalla: no se escribe un tercer criterio", () => {
    assert.match(
      codigo(consola),
      /item\.plan_code === "team_pro" && item\.target_type === "team" && item\.target_id === equipoEnFoco\.id/,
      "el equipo en foco se evalua con un criterio propio en vez de mirar el beneficio de ESE equipo"
    );
    /*
     * `selectedTeamProActive` DEJO DE SER UNA COPIA PROPIA (16/10/2026). Ahora le pregunta a la fuente
     * unica, que ya trae sumado lo que el jugador hereda. Antes leia `data.entitlements` -que son SOLO
     * del dueno-, asi que el invitado a un equipo Pro veia "Equipo gratis" con las fotos ya habilitadas.
     * La regla sigue siendo UNA: la de `lib/beneficios-de-equipo.ts`.
     */
    assert.match(
      pantalla,
      /const selectedTeamProActive = tieneProDeEquipo\(data\.equiposConPro, selectedTeam\?\.id\);/,
      "desaparecio `selectedTeamProActive`, que es la regla por equipo de la pantalla"
    );
  });

  it("y si queda otro equipo sin Pro, se lo nombra: la consola tiene que seguir vendiendo", () => {
    assert.match(
      codigo(consola),
      /const hayOtroEquipoSinPro = ownedTeams\.some\(/,
      "la consola perdio la cuenta de los equipos que todavia pueden comprar"
    );
    assert.match(
      codigo(encabezado),
      /hayOtroEquipoSinPro \? " Abajo podes activarlo en un equipo que todavia no lo tiene\." : ""/,
      "el encabezado no ofrece activar Equipo Pro en el equipo que si lo necesita"
    );
  });
});

describe("el encabezado vive afuera, y con el equipo ya Pro informa en vez de ofrecer", () => {
  it("la consola no guarda la copia: la importa", () => {
    assert.match(
      codigo(consola),
      /import \{ encabezadoDeLaConsola \} from "@\/components\/payment-console-head"/,
      "la consola no importa el encabezado: la copia volveria a vivir adentro de un archivo que esta contra el tope"
    );
    assert.doesNotMatch(
      codigo(consola),
      /Activa identidad premium/,
      "volvio la copia del encabezado a `payment-console.tsx`: ese archivo tiene tope de peso y ya lo estaba tocando"
    );
    assert.match(
      codigo(consola),
      /const \{ kicker: paymentHeadKicker, title: paymentHeadTitle, copy: paymentHeadCopy \} = encabezadoDeLaConsola\(/,
      "la consola no arma su encabezado con la pieza compartida"
    );
  });

  it("con el equipo ya Pro, el encabezado informa y no ofrece", () => {
    assert.match(
      codigo(encabezado),
      /teamOnly \? equipoEnFocoTienePro \? "Ya tenes Equipo Pro" : "Activa identidad premium"/,
      "el encabezado volvio a titular 'Activa identidad premium' para un equipo que ya tiene Equipo Pro"
    );
    assert.match(
      codigo(encabezado),
      /`\$\{equipoEnFoco\?\.nombre \?\? "Este equipo"\} tiene Equipo Pro activo/,
      "el encabezado no dice que el equipo en pantalla ya tiene Equipo Pro"
    );
    assert.match(
      codigo(encabezado),
      /formatBenefitDate\(vencimientoDelEquipoEnFoco\)/,
      "el encabezado no dice hasta cuando vale el beneficio que el equipo ya tiene"
    );
  });

  it("la consola le pasa el estado del equipo en foco, resuelto", () => {
    assert.match(
      codigo(consola),
      /equipoEnFocoTienePro: Boolean\(beneficioEnFoco\)/,
      "la consola no le dice al encabezado si el equipo en foco ya tiene Pro"
    );
    assert.match(
      codigo(consola),
      /vencimientoDelEquipoEnFoco: beneficioEnFoco\?\.expires_at \?\? null/,
      "la consola no le pasa el vencimiento del beneficio del equipo en foco"
    );
  });
});

describe("el precio de Equipo Pro nunca se lee sin destinatario", () => {
  it("el resumen de la tarjeta acepta el destino", () => {
    assert.match(
      tarjeta,
      /destino\?: string \| null;/,
      "la tarjeta dejo de aceptar el destino: el precio volveria a leerse sin saber a quien se le cobra"
    );
    assert.match(
      tarjeta,
      /destino \? `\/ mes · para \$\{destino\}` : "\/ mes"/,
      "el resumen no imprime el destino junto al precio"
    );
  });

  it("el destino viaja solo cuando es inequivoco", () => {
    assert.match(
      formularios,
      /const destinoDelCobro = plan\.code !== "team_pro"/,
      "el destino se calcula para planes que no son Equipo Pro"
    );
    assert.match(
      formularios,
      /equipoFijo\?\.nombre \?\? \(equiposSinPro\.length === 1 \? equiposSinPro\[0\]\.name : null\)/,
      "el destino se afirma con varios equipos para elegir: el resumen diria un equipo que el usuario puede cambiar"
    );
    assert.match(
      formularios,
      /destino=\{destinoDelCobro\}/,
      "el destino no llega a la tarjeta"
    );
  });
});

describe("el cobro de Equipo Pro deja de prometer gratuidad", () => {
  it("se va el parrafo del equipo gratis", () => {
    for (const [nombre, fuente] of [["la consola", consola], ["el encabezado", encabezado]]) {
      assert.doesNotMatch(
        codigo(fuente),
        /El equipo gratis se crea/,
        `volvio 'El equipo gratis se crea...' a ${nombre}: el cobro de Equipo Pro no puede prometer un equipo que no paga`
      );
    }
    assert.match(
      codigo(encabezado),
      /Competir en un torneo y las imagenes del plantel son de Equipo Pro\. Activalo y el equipo queda listo para jugar\./,
      "no quedo dicho lo que SI da Equipo Pro: sacar la gratuidad sin decir que activa deja al usuario sin motivo para pagar"
    );
  });

  it("se va 'El equipo basico es gratis' de la descripcion del plan", () => {
    assert.doesNotMatch(
      codigo(planes),
      /El equipo basico es gratis/,
      "la descripcion de respaldo del plan volvio a prometer gratuidad"
    );
    assert.doesNotMatch(
      codigo(consola),
      /El equipo basico es gratis/,
      "la copia de la consola volvio a prometer que el equipo basico es gratis"
    );
  });

  it("el modelo no se toco: el equipo existe sin Pro y no compite hasta activarlo", () => {
    /*
      Esta es la parte que NO se podia romper arreglando la pantalla. La limpieza de la copia es de TEXTO: el
      equipo se sigue creando sin Equipo Pro y la inscripcion sigue exigiendolo (HTTP 402). Si alguien
      confunde "sacar la palabra gratis" con "cobrar antes de crear", esta prueba lo frena.
    */
    assert.match(
      read("app/api/tournament-teams/route.ts"),
      /\.eq\("plan_code", "team_pro"\)/,
      "la inscripcion dejo de exigir Equipo Pro: ahi se pierde el unico ingreso del negocio"
    );
    assert.match(
      read("app/api/teams/route.ts"),
      /competirRequierePro/,
      "el alta dejo de avisar que para competir hace falta Equipo Pro"
    );
  });
});

describe("la consola no se monta donde el equipo ya pago", () => {
  /*
   * ESTO ES EL ARREGLO DE VERDAD (15/10/2026).
   *
   * La primera version de este cambio solo le cambiaba el TEXTO al encabezado: con el equipo ya Pro decia
   * "Ya tenes Equipo Pro" y ABAJO seguia el precio con las dos formas de pago. O sea, la oferta seguia
   * estando, con un cartel nuevo que la disculpaba. El dueno lo dijo sin rodeos -"estuviste trabajando hora
   * y lo unico que cambiaste es que avisa que ya tiene equipo pro"- y tenia razon.
   *
   * El error de fondo fue de metodo: se toco la REDACION y no el COMPORTAMIENTO, y las suites verdes no
   * dicen nada sobre eso. Una prueba que solo mira textos puede dar 1508/0 mientras la pantalla sigue
   * haciendo lo que el dueno denuncio.
   *
   * La pantalla de Equipo es la pantalla del plantel. Si el equipo que estas mirando ya pago, ahi no hay
   * nada que vender. La informacion no se pierde: el escudo ya dice el estado de Equipo Pro, en la seccion
   * que lo necesita.
   */
  const pantalla = read("components/arena-experience.tsx");
  const asistente = read("components/equipo/alta-de-equipo-pasos.tsx");

  it("no se monta si el equipo en pantalla ya tiene Pro", () => {
    assert.match(
      pantalla,
      /squadPanel === "edit" && data\.user && isTeamManager && !selectedTeamProActive \? \(/,
      "la consola de Equipo Pro volvio a montarse en la pantalla del plantel sin mirar si ese equipo ya pago"
    );
  });

  it("la condicion usa la MISMA regla por equipo que el resto de la pantalla", () => {
    assert.match(
      pantalla,
      /const selectedTeamProActive = tieneProDeEquipo\(data\.equiposConPro, selectedTeam\?\.id\);/,
      "desaparecio la regla por equipo, o volvio a ser una copia propia: la consola no se puede gatear con un criterio propio"
    );
  });

  it("la venta de Equipo Pro sigue existiendo fuera de la pantalla del plantel", () => {
    assert.match(
      pantalla,
      /const benefitOverviewPlanCodes: BillingPlanCode\[\] = \["team_pro"/,
      "si 'Mis beneficios Pro' deja de ofrecer team_pro, sacarlo del plantel dejaria a la app sin forma de vender Equipo Pro"
    );
    /*
     * LA INVITACION YA NO MONTA LA CONSOLA PELADA (16/10/2026): monta el asistente de cuatro pasos en modo
     * `soloPago`, que es la unificacion que pidio el dueno. Lo que se custodia sigue siendo lo mismo: que
     * exista un camino que venda Equipo Pro fuera del plantel.
     */
    assert.match(
      pantalla,
      /id="invitacion-pro-pago"[\s\S]{0,1200}equipoExistente=\{proParaEquipo\}/,
      "la invitacion dejo de ofrecer Equipo Pro"
    );
    assert.match(
      asistente,
      /<PaymentConsole data=\{datosDeLaConsola\} planCodes=\{\["team_pro"\]\} \/>/,
      "la consola del asistente de alta de equipo dejo de ofrecer Equipo Pro"
    );
  });
});
