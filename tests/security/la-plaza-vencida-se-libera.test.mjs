import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8").replace(/\r\n/g, "\n");

/** El codigo sin comentarios: las aserciones de liberacion miran lo que se EJECUTA, no lo que se explica. */
function codigo(fuente) {
  return fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/**
 * LA PLAZA VENCIDA SE LIBERA CUANDO LE ESTORBA A ALGUIEN, Y PREGUNTANDOLE AL PROVEEDOR (16/10/2026).
 *
 * ---------------------------------------------------------------------------
 * EL DEFECTO QUE ESTA PRUEBA CUSTODIA
 * ---------------------------------------------------------------------------
 *
 * La reserva de plaza (`tournament_teams.status = "pending"`) OCUPA lugar mientras alguien paga. El mecanismo
 * que la libera preguntandole el estado REAL a Mercado Pago ya existia
 * (`app/api/payments/mercadopago/reconcile-checkouts/route.ts`), pero corre por un CRON DE VERCEL UNA sola vez
 * por dia (`vercel.json`: `"10 12 * * *"`) y el plan es Hobby, que solo permite crons diarios
 * (`docs/RUTAS-Y-APIS.md:585`). Si alguien abre el pago del ultimo lugar y lo abandona, ese lugar queda
 * bloqueado HASTA 24 HORAS y el proximo equipo que QUIERE PAGAR recibe "copa completa".
 *
 * NO SE PUEDE SUBIR LA FRECUENCIA DEL CRON, y NO SE PUEDE LIBERAR A CIEGAS: el cron ciego de la base
 * (`app_private.expire_mercadopago_checkout_requests`) se apago a proposito
 * (`20260624143816_disable_blind_mercadopago_checkout_expiration.sql`) porque cancelaba sin preguntarle al
 * proveedor; un pago aprobado cuyo webhook todavia no llego se perdia.
 *
 * LA SOLUCION ES LIBERACION PEREZOSA Y VERIFICADA (`lib/reserva-de-plaza.ts`): se liberan las reservas VENCIDAS
 * en el momento exacto en que le estorban a alguien, y SIEMPRE preguntandole a Mercado Pago. Si nadie necesita
 * el lugar, no hace falta liberarlo.
 *
 * ---------------------------------------------------------------------------
 * LO QUE SE EXIGE (y donde)
 * ---------------------------------------------------------------------------
 *
 *   1. `MINUTOS_DE_ESPERA = 20` vale 20 y esta en UN solo lugar: `lib/reserva-de-plaza.ts`. El reconcile lo
 *      IMPORTA en vez de tener su propio numero.
 *   2. La liberacion (`liberarReservasVencidas`) consulta al proveedor con los helpers de `lib/mercadopago.ts`
 *      y NO libera un pago `approved`/`authorized`/`active`.
 *   3. Ante error de red o duda, NO libera: se conserva la plaza.
 *   4. El guardia `.eq("status", "pending")` sigue: una plaza `approved` no se toca jamas.
 *   5. La via que la llama es la RUTA AUTENTICADA (`preference/route.ts`), NUNCA la landing publica de
 *      invitacion (`app/i/[code]`, `lib/invite-preview.ts`).
 */

const reserva = leer("lib/reserva-de-plaza.ts");
const reconcile = leer("app/api/payments/mercadopago/reconcile-checkouts/route.ts");
const preferencia = leer("app/api/payments/mercadopago/preference/route.ts");
const landing = leer("app/i/[code]/page.tsx");
const preview = leer("lib/invite-preview.ts");
const mercadopago = leer("lib/mercadopago.ts");

describe("el corte de 20 minutos vive en UN solo lugar", () => {
  it("MINUTOS_DE_ESPERA vale 20 y se declara UNA sola vez en todo el repo", () => {
    /* 27/10/2026: el número se mudó a `lib/plazos.ts` para que lo pueda leer también el tablero de
       salud, que es cliente y no puede importar `reserva-de-plaza` (arrastra Mercado Pago del
       servidor al navegador). La regla no cambió: un solo número, en un solo lugar. */
    const plazos = leer("lib/plazos.ts");
    assert.match(plazos, /export const MINUTOS_DE_ESPERA = 20;/, "desapareció el corte único");
    assert.match(reserva, /export \{ MINUTOS_DE_ESPERA \}/, "reserva-de-plaza dejó de reexportar el corte");

    const declaraciones = [plazos, reserva, reconcile].flatMap(
      /* Solo DECLARACIONES: el comentario de cabecera de `plazos.ts` menciona el número y no cuenta. */
      (texto) => texto.match(/export const MINUTOS_DE_ESPERA\s*=\s*20;/g) ?? []
    );
    assert.equal(declaraciones.length, 1, "el corte de 20 minutos se declara más de una vez");
  });

  it("el reconcile IMPORTA el corte en vez de tener su propio `20 * 60 * 1000`", () => {
    assert.match(
      reconcile,
      /import \{[^}]*MINUTOS_DE_ESPERA[^}]*\} from "@\/lib\/reserva-de-plaza"/,
      "el reconcile no importa el corte: podria reescribir el numero por su cuenta"
    );
    assert.match(
      reconcile,
      /new Date\(Date\.now\(\) - MINUTOS_DE_ESPERA \* 60 \* 1000\)/,
      "el reconcile no usa el corte unico para decidir a partir de cuando preguntarle al proveedor"
    );
    assert.doesNotMatch(reconcile, /20 \* 60 \* 1000/, "el reconcile volvio a tener su propio numero");
    assert.doesNotMatch(reconcile, /45 \* 60 \* 1000/, "volvio el corte viejo de 45 minutos");
  });

  it("el reconcile reusa la liberacion de la fuente unica en vez de tener su copia", () => {
    assert.match(
      reconcile,
      /import \{[^}]*liberarReservaDePlaza[^}]*\} from "@\/lib\/reserva-de-plaza"/,
      "el reconcile no importa la liberacion: tendria una copia que podria desincronizarse"
    );
    assert.doesNotMatch(reconcile, /async function liberarReservaDePlaza/, "el reconcile volvio a tener su copia de la liberacion");
    assert.doesNotMatch(reconcile, /async function torneoReservadoDelPago/, "el reconcile volvio a tener su copia de la reconstruccion");
  });
});

describe("la liberacion perezosa le pregunta al proveedor antes de tocar la plaza", () => {
  it("`liberarReservasVencidas` busca solo reservas `pending` mas viejas que el corte", () => {
    assert.match(
      reserva,
      /export async function liberarReservasVencidas\(supabase: SupabaseClient, tournamentId: string\): Promise<number>/,
      "no existe la liberacion perezosa por torneo"
    );
    assert.match(
      codigo(reserva),
      /\.from\("tournament_teams"\)\s*\.select\("team_id"\)\s*\.eq\("tournament_id", tournamentId\)\s*\.eq\("status", "pending"\)\s*\.lt\("created_at", corte\)/,
      "no se buscan las reservas `pending` vencidas del torneo: podria liberar una plaza que todavia no vencio"
    );
  });

  it("le PREGUNTA A MERCADO PAGO el estado real del cobro", () => {
    assert.match(
      reserva,
      /getMercadoPagoPayment\(payment\.provider_payment_id\)/,
      "no se le pregunta el estado real del pago al proveedor: se liberaria a ciegas"
    );
    assert.match(reserva, /getMercadoPagoPreapproval\(/, "no se contempla la suscripcion al preguntarle al proveedor");
  });

  it("NO libera un pago `approved`/`authorized`/`active`: ese pago esta en camino", () => {
    assert.match(
      reserva,
      /const estadosQueAprueban = new Set\(\["approved", "authorized", "active"\]\)/,
      "se perdio la lista de estados que aprueban"
    );
    assert.match(
      codigo(reserva),
      /if \(estadosQueAprueban\.has\(estado\)\) continue;/,
      "la liberacion no frena ante un pago aprobado: un pago bueno cuyo webhook llega tarde perderia su lugar"
    );
  });

  it("ante error de red o duda NO libera: se conserva la plaza", () => {
    assert.match(
      codigo(reserva),
      /try \{\s*estado = await estadoDelProveedor\(pago\);\s*\} catch \{\s*estado = null;/,
      "un error de red no se cubre: se liberaria sin poder preguntarle al proveedor"
    );
    assert.match(
      codigo(reserva),
      /if \(!estado\) continue;/,
      "si no se pudo determinar el estado, no se conserva la plaza"
    );
  });

  it("el guardia `.eq(\"status\", \"pending\")` sigue: una plaza `approved` no se toca jamas", () => {
    const cuerpo = codigo(reserva).slice(
      codigo(reserva).indexOf("export async function liberarReservaDePlaza"),
      codigo(reserva).indexOf("async function estadoDelProveedor")
    );
    assert.match(
      cuerpo,
      /\.from\("tournament_teams"\)\s*\.update\(\{ status: "withdrawn" \}\)[\s\S]{0,200}\.eq\("status", "pending"\);/,
      "la liberacion no se acota a una fila `pending`: podria pisar una plaza `approved`"
    );
  });
});

describe("la liberacion perezosa se dispara desde la ruta autenticada, NUNCA desde la landing publica", () => {
  it("la ruta que cobra la llama SOLO cuando la copa aparece llena, y vuelve a medir", () => {
    assert.match(preferencia, /if \(!auth\.user\)/, "la ruta que cobra dejo de exigir sesion");
    const llamada = preferencia.indexOf("liberarReservasVencidas(");
    const guardia = preferencia.indexOf("!lugar.hayLugar");
    assert.ok(llamada > -1, "la ruta que cobra no llama a la liberacion perezosa");
    assert.ok(guardia > -1 && llamada > guardia, "la liberacion perezosa no corre DENTRO del guardia de copa llena");
    assert.match(
      preferencia,
      /const lugarTrasLiberar = await lugarEnElTorneo\(supabase, torneoDelPago\)/,
      "no se vuelve a medir el cupo despues de liberar: la plaza recuperada no se aprovecharia"
    );
    const remedicion = preferencia.indexOf("lugarTrasLiberar");
    assert.ok(remedicion > llamada, "la remedicion no ocurre DESPUES de liberar");
  });

  it("la landing publica de la invitacion NO puede disparar consultas al proveedor", () => {
    assert.doesNotMatch(
      landing,
      /liberarReservasVencidas/,
      "la landing publica (sin sesion) llama a la liberacion: se podria abusar de las consultas a Mercado Pago"
    );
    assert.doesNotMatch(
      preview,
      /liberarReservasVencidas/,
      "la vista previa publica llama a la liberacion: se podria abusar de las consultas a Mercado Pago"
    );
  });
});

/**
 * EL HUECO QUE FALTABA: "ABRIO EL CHECKOUT Y SE FUE" (16/10/2026).
 *
 * ---------------------------------------------------------------------------
 * LO QUE ESTA PRUEBA CUSTODIA
 * ---------------------------------------------------------------------------
 *
 * `estadoDelProveedor` sabia preguntar por `provider_payment_id`, por `mercadopago_preapproval_id` y por
 * `provider_subscription_id`. En el caso MAS COMUN -Checkout Pro abierto y abandonado- no hay NINGUNO de
 * los tres: el pago nunca existio, asi que solo queda `provider_preference_id`. Antes, ahi devolvia `null`
 * ("no se pudo determinar") y la plaza se CONSERVABA: el arreglo no cubria el caso que mas pasa, y el lugar
 * seguia bloqueado hasta el cron diario.
 *
 * La pregunta que faltaba es "¿alguien pago esta preferencia?", y se contesta con la BUSQUEDA DE PAGOS de
 * Mercado Pago filtrando por `external_reference` (la preferencia se creo con `externalReference:
 * created.id`, en `app/api/payments/mercadopago/preference/route.ts`). Se verifica contra la documentacion
 * oficial de Mercado Pago: `GET https://api.mercadopago.com/v1/payments/search`, con la query
 * `external_reference`, que responde 200 con un objeto `{ paging, results[] }`.
 *
 * LA DIFERENCIA QUE SOSTIENE TODO. Una busqueda VACIA es el proveedor contestando que NADIE PAGO: eso es
 * DEFINITIVO y la plaza se libera. Un error de red o un 4xx/5xx es "no pude preguntar": la plaza se
 * CONSERVA. La clasificacion de estados es UNICA -la misma que el reconcile-: lo aprobado se conserva,
 * todo lo demas se libera.
 */
describe("el checkout abandonado se pregunta por external_reference y se libera", () => {
  it("existe la busqueda de pagos por external_reference, con el estilo de getMercadoPagoPayment", () => {
    assert.match(
      mercadopago,
      /export async function buscarPagosDeMercadoPago\(externalReference: string\)/,
      "no existe el helper que pregunta por los pagos de una preferencia abandonada"
    );
    assert.match(
      mercadopago,
      /\/v1\/payments\/search\?[^\s]*external_reference=\$\{encodeURIComponent\(externalReference\)\}/,
      "la busqueda no usa el endpoint de busqueda de pagos de Mercado Pago filtrando por external_reference"
    );
    assert.match(
      mercadopago,
      /if \(!token\) throw new Error\("Falta MERCADOPAGO_ACCESS_TOKEN\."\);/,
      "la busqueda no maneja el access token como getMercadoPagoPayment"
    );
    assert.match(
      mercadopago,
      /const payload = await response\.json\(\);\s*if \(!response\.ok\) \{\s*throw new Error\(formatMercadoPagoApiError\(payload,/,
      "la busqueda no maneja el error como getMercadoPagoPayment: un 4xx/5xx tiene que lanzar, no pasar por buena"
    );
  });

  it("estadoDelProveedor la usa cuando no hay id de pago pero SI provider_preference_id", () => {
    assert.match(codigo(reserva), /if \(payment\.provider_preference_id\) \{/, "no hay rama para la preferencia sin pago");
    assert.match(
      codigo(reserva),
      /if \(payment\.provider_preference_id\) \{[\s\S]*?buscarPagosDeMercadoPago\(externalReference\)/,
      "la rama de la preferencia no consulta los pagos por external_reference"
    );
    assert.match(
      codigo(reserva),
      /const externalReference = valueAsString\(payment\.external_reference \|\| payment\.id\);/,
      "no se reconstruye la clave de la preferencia (externalReference ?? id)"
    );
  });

  it("la busqueda VACIA libera (contesto que nadie pago); el error de red NO", () => {
    assert.match(
      codigo(reserva),
      /if \(pagos\.length === 0\) return ESTADO_SIN_PAGOS;/,
      "una busqueda sin pagos no se toma como respuesta definitiva: la plaza quedaria conservada"
    );
    const aprueban = reserva.match(/estadosQueAprueban = new Set\(\[([^\]]*)\]\)/);
    assert.ok(aprueban, "no se encontro la lista de estados que aprueban");
    assert.doesNotMatch(
      aprueban[1],
      /sin_pagos/,
      "el 'nadie pago' quedo dentro de los estados aprobados: la plaza no se liberaria"
    );
    /* El error de red sigue cubierto: la consulta vive dentro del try que mapea el fallo a `null`. */
    assert.match(
      codigo(reserva),
      /try \{\s*estado = await estadoDelProveedor\(pago\);\s*\} catch \{\s*estado = null;/,
      "un error al preguntar (red o 4xx/5xx) no se cubre: se liberaria sin poder preguntarle al proveedor"
    );
    assert.match(codigo(reserva), /if \(!estado\) continue;/, "si no se pudo determinar el estado, no se conserva la plaza");
  });

  it("la clasificacion de estados es LA MISMA que la del reconcile: no hay dos reglas", () => {
    const enReserva = reserva.match(/estadosQueAprueban = new Set\(\[([^\]]*)\]\)/);
    const enReconcile = reconcile.match(/approvedStatuses = new Set\(\[([^\]]*)\]\)/);
    assert.ok(enReserva && enReconcile, "falta alguna de las dos listas de estados que aprueban");
    assert.equal(
      enReserva[1].replace(/\s/g, ""),
      enReconcile[1].replace(/\s/g, ""),
      "la reserva y el reconcile clasifican los estados con listas distintas: serian DOS reglas"
    );
    /* El codigo, no los comentarios: el archivo PUEDE nombrar los sets del reconcile al explicarlos. */
    assert.doesNotMatch(
      codigo(reserva),
      /rejectedStatuses|pendingStatuses|estadosQueRechazan|estadosPendientes/,
      "se invento una segunda clasificacion de estados en la reserva en vez de reusar la regla unica"
    );
  });
});
