import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  EL TORNEO QUE EL USUARIO ELIGIO

  El menu de torneos lista todos los torneos vinculados, pero "Ver torneo" llamaba siempre al mismo
  camino, sin decir cual, y la pestaña de torneos dibuja UN torneo. Con dos torneos vinculados,
  tocar el boton de una tarjeta abria el otro.

  Ahora el torneo viaja en la direccion (`?torneo=`). Lo que estas pruebas cuidan es que la
  eleccion se resuelva EN EL SERVIDOR contra la lista que la base ya acoto, y no con una consulta
  nueva por id: una consulta aparte podria devolver un torneo que el usuario no tiene permitido ver.
*/
describe("el torneo que el usuario eligio", () => {
  const datos = read("lib/arena-data.ts");
  const pagina = read("app/app/page.tsx");
  const panel = read("components/payment-tournaments-panel.tsx");

  it("el torneo pedido se busca entre los que la base ya dejo ver", () => {
    // `rawTournaments` sale de la consulta original, que ya pasa por las reglas de la base. Se
    // busca ahi adentro, no en una consulta nueva por id.
    assert.match(datos, /const requestedTournament = normalizedTournamentId[\s\S]{0,200}rawTournaments\.find\(/);
    assert.doesNotMatch(datos, /from\("tournaments"\)[\s\S]{0,120}\.eq\("id", normalizedTournamentId\)/);
  });

  it("el torneo pedido gana sobre el que la app elegia sola", () => {
    // Hay dos lugares donde se decide el torneo activo: el primero, antes de saber que torneos
    // estan relacionados; el segundo, despues. En los dos el pedido del usuario tiene que ir
    // primero, o la pestaña vuelve a mostrar el torneo que la app eligio sola.
    const asignaciones = [...datos.matchAll(/activeTournament = ([^;]+);/g)].map((match) => match[1].trim());
    const conPedido = asignaciones.filter((asignacion) => asignacion.includes("requestedTournament"));
    assert.equal(conPedido.length, 2, "no se encontraron las dos decisiones del torneo activo");
    conPedido.forEach((asignacion) => {
      assert.ok(
        asignacion.indexOf("requestedTournament") < asignacion.indexOf("invitedTournament"),
        `el torneo pedido no va antes que el de la invitacion: ${asignacion}`
      );
    });
  });

  it("la direccion acepta el torneo y lo lleva al cargador de datos", () => {
    assert.match(pagina, /const tournamentId = firstParam\(params\?\.torneo\);/);
    assert.match(pagina, /getArenaData\(\{ joinCode, inviteCode, friendlyCode, teamCode: inviteTeamCode, tournamentId \}\)/);
    // Pedir un torneo tiene que alcanzar para cargar la experiencia completa: si no, el pedido
    // cae en el shell de inicio y el torneo no se muestra.
    assert.match(pagina, /initialTab \|\|\s*tournamentId \|\|/);
  });

  it("cada tarjeta del menu abre SU torneo", () => {
    assert.match(panel, /abrirTorneo\(tournament\.id, "league", onOpenLeague\)/);
    assert.match(panel, /abrirTorneo\(tournament\.id, "matches", onOpenMatches\)/);
    // Y para el torneo que no es el activo se pide por la direccion.
    assert.match(panel, /router\.push\(`\/app\?tab=\$\{tab\}&torneo=\$\{tournamentId\}`\)/);
    assert.match(panel, /const activeTournamentId = data\.activeTournament\?\.id \?\? null;/);
  });

  it("si ya es el torneo que se muestra, no se va al servidor por lo mismo", () => {
    assert.match(panel, /if \(tournamentId === activeTournamentId\) \{\s*atajo\?\.\(\);\s*return;\s*\}/);
  });
});
