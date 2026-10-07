/**
 * EL ROL ACTIVO, DEDUCIDO Y NO ELEGIDO.
 *
 * POR QUE ESTA PRUEBA
 *
 * El dueño, 07/10/2026: "un boton que dice rol activo: Organizador... Eso nunca lo entendi". Y despues dio la
 * regla completa: si cree el torneo, es organizador; si es el dueño del equipo, capitan; si solo juega,
 * jugador; si la cuenta es una cancha o un profe, ese es su rol. "Siempre predeterminado y no dejarselo
 * cambiar al usuario."
 *
 * Lo que se prueba es el ORDEN, que es lo unico que puede salir mal: cuando una cuenta califica para dos
 * roles, cual gana. Por eso casi todos los casos de abajo tienen mas de un rol en la entrada.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { POR_QUE_EL_ROL, rolPredeterminado } from "../../lib/rol-predeterminado.ts";

test("ser un espacio gana sobre organizar y sobre jugar", () => {
  // El dueño lo dijo en ese orden: "si yo cree el equipo Y SOY UNA CANCHA... el rol deberia ahi cambiar a
  // cancha". La cancha es lo que la cuenta ES; el torneo es algo que le pasa por dentro.
  assert.equal(rolPredeterminado({ roles: ["venue_owner", "organizer", "player"] }).rol, "venue_owner");
  assert.equal(rolPredeterminado({ roles: ["professor", "captain"] }).rol, "professor");
});

test("el profe es el rol del que da clases, no el de la cancha", () => {
  assert.equal(rolPredeterminado({ roles: ["professor"] }).rol, "professor");
  assert.equal(rolPredeterminado({ roles: ["professor"] }).motivo, "espacio");
});

test("crear el torneo gana sobre el equipo y sobre jugar", () => {
  const deducido = rolPredeterminado({ roles: ["player", "captain", "organizer"] });
  assert.equal(deducido.rol, "organizer", "quien organiza no puede verse como jugador");
  assert.equal(deducido.motivo, "torneo");
});

test("ser dueño del equipo es capitan, aunque tambien juegue", () => {
  assert.equal(rolPredeterminado({ roles: ["player", "captain"] }).rol, "captain");
  assert.equal(rolPredeterminado({ roles: ["captain"] }).motivo, "equipo");
});

test("jugar en un equipo es jugador", () => {
  const deducido = rolPredeterminado({ roles: ["player"] });
  assert.equal(deducido.rol, "player");
  assert.equal(deducido.motivo, "juego");
});

test("una cuenta sin nada arranca como jugador, y lo dice", () => {
  const deducido = rolPredeterminado({ roles: [] });
  assert.equal(deducido.rol, "player", "es el rol que menos afirma");
  assert.equal(deducido.motivo, "nada", "y la pantalla tiene que poder explicar por que");
});

test("administrar la plataforma va antes que todo lo demas", () => {
  // Un admin que ademas organiza no tiene que ver "organizador": veria menos de lo que es.
  assert.equal(rolPredeterminado({ roles: ["organizer", "admin"] }).rol, "admin");
  assert.equal(rolPredeterminado({ roles: ["venue_owner", "admin"] }).rol, "admin");
});

test("el veedor va antes que organizar: es un compromiso con fecha", () => {
  assert.equal(rolPredeterminado({ roles: ["referee", "organizer"] }).rol, "referee");
  assert.equal(rolPredeterminado({ roles: ["referee", "player"] }).motivo, "veedor");
});

test("todo motivo tiene su frase, o la pantalla no puede explicar el rol", () => {
  /*
    La frase es la mitad del pedido: el dueño corto con "eso nunca lo entendi". Si un motivo nuevo se agrega
    sin su frase, la pantalla mostraria un rol sin explicacion -que es exactamente el cartel que confundia-.
  */
  const motivos = [
    rolPredeterminado({ roles: ["admin"] }).motivo,
    rolPredeterminado({ roles: ["venue_owner"] }).motivo,
    rolPredeterminado({ roles: ["referee"] }).motivo,
    rolPredeterminado({ roles: ["organizer"] }).motivo,
    rolPredeterminado({ roles: ["captain"] }).motivo,
    rolPredeterminado({ roles: ["player"] }).motivo,
    rolPredeterminado({ roles: [] }).motivo
  ];
  assert.equal(new Set(motivos).size, 7, "los siete motivos tienen que ser alcanzables");
  for (const motivo of motivos) {
    assert.ok(POR_QUE_EL_ROL[motivo]?.length > 20, `falta la frase del motivo ${motivo}`);
  }
});

test("el rol no depende del orden en que lleguen los roles de la cuenta", () => {
  // Entra un arreglo que arma otra parte de la app: si el resultado cambiara con el orden, el rol seria una
  // loteria y volveriamos al problema que esto viene a resolver.
  assert.equal(
    rolPredeterminado({ roles: ["player", "captain", "organizer"] }).rol,
    rolPredeterminado({ roles: ["organizer", "captain", "player"] }).rol
  );
});
