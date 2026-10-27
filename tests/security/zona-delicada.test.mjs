import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  ARCHIVAR Y ELIMINAR UN TORNEO: QUE LA PANTALLA LO OFREZCA, Y QUE NO PUEDA MENTIR.

  POR QUE ESTA PRUEBA

  El dueno lo reporto dos veces el 07/10/2026: "tampoco veo la posibilidad de eliminar un torneo" y despues,
  buscandolo, "el boton eliminar torneo no existe". Las dos veces tenia razon.

  Lo que habia era una ruta de servidor completa, con sus pruebas, y NINGUNA pantalla que la llamara. Toda la
  suite pasaba en verde porque ninguna prueba miraba el camino COMPLETO: que el boton exista, que llame a esa
  ruta, y que los numeros que deciden si se puede borrar salgan de la misma funcion que usa el servidor.

  Esto no es una prueba de dibujado. Es una prueba de que el camino existe de punta a punta, porque el modo de
  falla de este proyecto ya se vio: todo verde, y el boton no esta.
*/
describe("la zona delicada de un torneo", () => {
  const panel = read("components/payment-tournaments-panel.tsx");
  const zona = read("components/torneo/zona-delicada-del-torneo.tsx");
  const ruta = read("app/api/tournaments/[tournamentId]/route.ts");

  it("la tarjeta del torneo dibuja la zona: el boton no puede volver a faltar", () => {
    // El defecto reportado, en una linea: si esto desaparece, el boton desaparece con el.
    assert.match(panel, /<ZonaDelicadaDelTorneo/);
    assert.match(panel, /import \{ ZonaDelicadaDelTorneo \} from "@\/components\/torneo\/zona-delicada-del-torneo"/);
  });

  it("los numeros que habilitan o bloquean el borrado son los mismos que mira el servidor", () => {
    /*
      El servidor cuenta filas de `tournament_teams` y de `matches`. La pantalla tiene que pasar esos dos
      numeros, no otros: si pasara "jugadores" en lugar de "equipos" el boton se apagaria o se prendaria de
      mas, y el motivo que lee el usuario no seria el que aplica el servidor.
    */
    assert.match(panel, /<ZonaDelicadaDelTorneo[\s\S]{0,400}equiposAnotados=\{teamCount\}/);
    assert.match(panel, /<ZonaDelicadaDelTorneo[\s\S]{0,400}partidosCargados=\{matchCount\}/);
    assert.match(panel, /const teamCount = enrolledTeams\.length;/);
    assert.match(panel, /const matchCount = data\.matches\.filter\(\(match\) => match\.tournament_id === tournament\.id\)\.length;/);
  });

  it("solo quien organiza ve la puerta", () => {
    // Al participante la zona no se le dibuja: una accion que el servidor va a rechazar con 403 no se ofrece.
    assert.match(panel, /<ZonaDelicadaDelTorneo[\s\S]{0,400}esOrganizador=\{isOrganizer\}/);
    assert.match(zona, /if \(!esOrganizador\) return null;/);
  });

  it("va al final de la tarjeta, despues de las acciones de todos los dias", () => {
    /*
      Lo que no se deshace va ultimo. Se comprueba el ORDEN dentro del archivo: la zona tiene que estar
      despues de los botones de uso diario y adentro del acordeon -antes del `</details>`, que es el cierre de
      la tarjeta-.
    */
    const acciones = panel.indexOf('className="my-tournament-actions"');
    const laZona = panel.indexOf("<ZonaDelicadaDelTorneo");
    // El cierre se busca DESDE la zona: en este archivo hay otro `</details>` antes -el del formulario de
    // agenda, que es un componente aparte-, y buscarlo desde el principio daba por "fuera de la tarjeta" a la
    // zona que si esta adentro.
    const cierre = panel.indexOf("</details>", laZona);
    assert.ok(acciones > 0 && laZona > 0 && cierre > 0, "faltan el bloque de acciones, la zona o el cierre");
    assert.ok(acciones < laZona, "la zona delicada quedo arriba de las acciones diarias");
    assert.ok(laZona < cierre, "la zona delicada quedo fuera de la tarjeta");
  });

  it("llama a la ruta del torneo, con los dos metodos que existen", () => {
    assert.match(zona, /fetch\(`\/api\/tournaments\/\$\{tournament\.id\}`/);
    assert.match(zona, /method: "PATCH"/);
    assert.match(zona, /method: "DELETE"/);
    // Archivar manda el estado en el cuerpo; el servidor no adivina la intencion por el metodo.
    assert.match(zona, /JSON\.stringify\(\{ archived: !archivado \}\)/);
  });

  it("borrar pide dos toques, archivar uno solo", () => {
    /*
      Borrar es lo unico que no se puede deshacer: el primer toque no borra, cambia el boton por la pregunta.
      Archivar se deshace con el boton de al lado, asi que no lleva confirmacion.
    */
    assert.match(zona, /const \[confirmandoBorrado, setConfirmandoBorrado\] = useState\(false\);/);
    assert.match(zona, /onClick=\{\(\) => setConfirmandoBorrado\(true\)\}/);
    assert.match(zona, /confirmandoBorrado \? \(/);
  });

  it("el boton de eliminar se apaga con el motivo a la vista, y no se esconde", () => {
    // Esconder el motivo deja al usuario buscando un boton que no existe, que es exactamente el reporte.
    assert.match(zona, /disabled=\{trabajando \|\| !resumen\.puedeEliminar\}/);
    assert.match(zona, /resumen\.motivoDeBloqueo/);
  });

  it("la pantalla y el servidor deciden con la MISMA funcion", () => {
    /*
      El boton apagado es una sugerencia; el unico lugar donde se puede impedir de verdad que se pierda una
      temporada es el servidor. Por eso el chequeo vive en los dos lados y sale de una sola funcion: si cada
      lado lo calculara por su cuenta, podrian discrepar y la pantalla diria "se puede" sobre algo que el
      servidor rechaza.
    */
    assert.match(zona, /import \{ resumenDeTorneo \} from "@\/lib\/tarjeta-de-torneo"/);
    assert.match(zona, /const resumen = resumenDeTorneo\(\{ equiposAnotados, partidosCargados, tournament \}\);/);
    assert.match(ruta, /import \{ resumenDeTorneo \} from "@\/lib\/tarjeta-de-torneo"/);
    assert.match(ruta, /const resumen = resumenDeTorneo\(\{ \.\.\.contenido, tournament: torneo \}\);/);
    assert.match(ruta, /if \(!resumen\.puedeEliminar\)/);
  });

  it("la ruta sigue existiendo, con sus dos metodos y su pedido de sesion", () => {
    assert.match(ruta, /export async function PATCH\(/);
    assert.match(ruta, /export async function DELETE\(/);
    assert.match(ruta, /status: 401/);
    assert.match(ruta, /status: 403/);
    // Si no se puede verificar que el torneo esta vacio, no se borra: 503, no "adelante".
    assert.match(ruta, /status: 503/);
  });
});
