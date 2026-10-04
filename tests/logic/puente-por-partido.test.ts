/**
 * CADA PARTIDO, SU PROPIO CAMINO EN EL PUENTE
 *
 * POR QUE ESTA PRUEBA
 *
 * El puente (MediaMTX) organiza todo por nombre de camino, y hasta ahora el camino era siempre el mismo
 * (`celular`) para todos los partidos. El id del partido llegaba a la ruta del apreton de manos, se usaba
 * para revisar el permiso... y se tiraba. Nunca llegaba al puente.
 *
 * Se vio en el canal: un amistoso nuevo no arrancaba un video nuevo, seguia el del partido anterior. Con
 * el mismo camino, del lado de la plataforma los dos partidos son la misma transmision. Y si el envio del
 * partido anterior todavia vive, el nuevo se encuentra el camino ocupado y no sale al aire.
 *
 * Lo que se fija aca es la parte que se puede probar sin servidor ni canal: que la direccion salga con el
 * sello del partido, que YouTube siga teniendo su camino hermano, y -sobre todo- que nada de esto cambie
 * mientras el interruptor este apagado. El interruptor existe por un motivo concreto: prenderlo antes de
 * que el puente conozca los caminos nuevos manda el video a un lugar que no lo reenvia, el apreton
 * contesta que si, y el canal queda en negro.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { caminoDelPuente, selloDeIdentidad } from "../../lib/puente.ts";

const BASE_KICK = "http://163.176.127.139:8889/celular/whip";
const PARTIDO = "6002e8fe-9ae4-4ca3-98d7-c9ccb8414efe";

test("apagado, la direccion es exactamente la de siempre", () => {
  // Es la red de seguridad del cambio: mientras nadie prenda el interruptor, esto no puede moverse.
  assert.equal(
    caminoDelPuente({ base: BASE_KICK, canal: "kick", identidad: PARTIDO, porPartido: false }),
    BASE_KICK
  );
  assert.equal(
    caminoDelPuente({ base: BASE_KICK, canal: "youtube", identidad: PARTIDO, porPartido: false }),
    "http://163.176.127.139:8889/celular-youtube/whip"
  );
});

test("prendido, cada partido tiene su camino y dos partidos no lo comparten", () => {
  const primerPartido = caminoDelPuente({ base: BASE_KICK, canal: "kick", identidad: PARTIDO, porPartido: true });
  const segundoPartido = caminoDelPuente({
    base: BASE_KICK,
    canal: "kick",
    identidad: "aa11bb22-cc33-dd44-ee55-ff6677889900",
    porPartido: true
  });

  assert.equal(primerPartido, `http://163.176.127.139:8889/celular-${PARTIDO}/whip`);
  assert.equal(segundoPartido, "http://163.176.127.139:8889/celular-aa11bb22-cc33-dd44-ee55-ff6677889900/whip");
  assert.notEqual(primerPartido, segundoPartido, "dos partidos distintos no pueden compartir el camino");
  assert.notEqual(primerPartido, BASE_KICK, "el partido no puede seguir entrando por el camino de todos");
});

test("el camino de YouTube sigue siendo el hermano, tambien con sello", () => {
  assert.equal(
    caminoDelPuente({ base: BASE_KICK, canal: "youtube", identidad: PARTIDO, porPartido: true }),
    `http://163.176.127.139:8889/celular-youtube-${PARTIDO}/whip`
  );
});

test("el sello es seguro para una direccion y no pierde ids largos", () => {
  assert.equal(selloDeIdentidad("6002E8FE-9ae4-4ca3-98d7-c9ccb8414efe"), "6002e8fe-9ae4-4ca3-98d7-c9ccb8414efe");
  // Lo que no puede ir en una direccion se saca, no se escapa.
  assert.equal(selloDeIdentidad("a b/c?d=e&f"), "abcdef");
  assert.equal(selloDeIdentidad("   "), "");

  // Un id larguisimo se corta, pero dos ids distintos NO pueden terminar en el mismo camino.
  const largoA = "x".repeat(60) + "aaa";
  const largoB = "x".repeat(60) + "bbb";
  const selloA = selloDeIdentidad(largoA);
  const selloB = selloDeIdentidad(largoB);
  assert.ok(selloA.length > 40 && selloA.length <= 48, `el sello quedo en ${selloA.length} caracteres`);
  assert.notEqual(selloA, selloB, "dos ids largos distintos no pueden compartir el camino");
});

test("si algo no tiene el formato esperado, se transmite como siempre", () => {
  // Ante la duda, el camino viejo: quedarse sin transmitir por un nombre raro es peor.
  assert.equal(caminoDelPuente({ base: "http://host:8889/raro", canal: "kick", identidad: PARTIDO, porPartido: true }), "http://host:8889/raro");
  assert.equal(caminoDelPuente({ base: BASE_KICK, canal: "kick", identidad: "", porPartido: true }), BASE_KICK);
  assert.equal(caminoDelPuente({ base: "", canal: "kick", identidad: PARTIDO, porPartido: true }), "");
  // Una barra de mas al final no rompe nada (es como suele venir de las variables de entorno).
  assert.equal(
    caminoDelPuente({ base: BASE_KICK + "/", canal: "kick", identidad: PARTIDO, porPartido: true }),
    `http://163.176.127.139:8889/celular-${PARTIDO}/whip`
  );
});
