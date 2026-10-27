import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

function codigo(fuente) {
  return fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/**
 * SIN EQUIPO PRO NO SE INVITA (16/10/2026)
 *
 * PEDIDO DEL DUENO, textual: "si el equipo no pago el pro, no deberia poder estar enviando invitaciones para
 * invitar jugadores a su equipo, porque recuerda que los jugadores deben si o si pertenecer a un equipo pro...
 * deberia estar apagado o no deberia aparecer directamente la plantilla. Para evitar, los jugadores tienen que
 * ser paso a paso para que sea ordenado".
 *
 * LA RAZON DE FONDO, que es la que hace que esto no sea capricho: un jugador SOLO existe del todo dentro de un
 * equipo Pro -es lo que le da la foto, la carta y las estadisticas-. Si se invita a un equipo que no pago, se
 * llena el plantel de fichas a medias: gente cargada sin foto, sin carta, y con el club teniendo que
 * arreglarlas de a una despues. El orden correcto es: primero el plan, despues los jugadores.
 *
 * QUE MIRA ESTA PRUEBA. Que los DOS lugares que mandan una invitacion de jugador -el panel del club y la
 * tarjeta "Invitar jugadores"- esten detras de la MISMA regla de Pro que ya usa el resto de la app, y que
 * cuando no hay plan no se dibuje el link sino la explicacion. Esconder el boton sin decir por que deja al
 * dueno buscando algo que nunca va a aparecer.
 */
describe("sin Equipo Pro no se invita", () => {
  const acciones = codigo(read("components/arena-actions.tsx"));

  it("usa la MISMA regla de Pro que el resto de la app, no una condicion nueva", () => {
    assert.match(
      acciones,
      /const tieneProElEquipo = hasTeamProAccess\(playerTeamId\);/,
      "la invitacion dejo de depender del plan, o se invento una condicion propia: tiene que pasar por " +
        "`hasTeamProAccess`, que es la unica puerta de 'este equipo tiene Pro'"
    );
    /* Y esa puerta tiene que leer los beneficios de los datos, como todo lo demas. */
    assert.match(
      acciones,
      /function hasTeamProAccess\(teamId: string\) \{\s*return tieneProDeEquipo\(data\.equiposConPro, teamId\);/,
      "la regla de Pro dejo de leer los beneficios del servidor"
    );
  });

  it("los DOS constructores de links se cortan solos, no cada boton", () => {
    /*
     * Esta es la parte que casi se escapa. La invitacion de jugadores se arma en DOS lugares distintos:
     * `useTeamPlayerInviteHref` (que usan los tres botones del plantel) y `teamInviteHref` (la pantalla del
     * club, que no pasa por el hook). Gatear los botones uno por uno dejaba los del plantel abiertos, y
     * ademas cualquier boton nuevo volveria a abrir el agujero. Se corta en el constructor.
     */
    assert.match(
      acciones,
      /if \(!origin \|\| !team \|\| !hasTeamProAccess\(team\.id\)\) return "";/,
      "el constructor de links de la pantalla del club volvio a entregar invitaciones sin plan"
    );
    const hook = codigo(read("lib/use-team-player-invite.ts"));
    assert.match(
      hook,
      /if \(blocked \|\| !origin \|\| !teamId \|\| !teamProActive\) \{/,
      "el hook que arma el link del plantel volvio a entregarlo sin plan: `teamProActive` llegaba pero solo " +
        "cambiaba el texto del mensaje"
    );
  });

  it("el link del panel del club no se dibuja sin Pro", () => {
    assert.match(
      acciones,
      /\{tieneProElEquipo && teamInviteHref\(selectedOwnedTeam\) \? \(/,
      "el panel del club volvio a ofrecer 'Invitar jugadores por WhatsApp' a un equipo que no pago"
    );
  });

  it("la tarjeta de invitar dice POR QUE no se puede, en vez de quedar muda", () => {
    assert.match(
      acciones,
      /mode === "slot" \|\| !tieneProElEquipo \|\| !teamInviteHref\(\) \? null : \(/,
      "la tarjeta de invitar volvio a mostrar el link sin plan"
    );
    assert.match(
      acciones,
      /Para sumar jugadores primero el club tiene que activar Equipo Pro/,
      "sin plan y sin explicacion: el dueno se queda buscando un boton de invitar que no aparece y sin saber " +
        "que le falta activar"
    );
  });

  it("sin Pro la tarjeta se ve apagada, no igual que una que funciona", () => {
    assert.match(
      acciones,
      /<article className=\{`action-card \$\{tieneProElEquipo \? "" : "action-card--locked"\}`\}>/,
      "la tarjeta de invitar perdio el estado apagado: se veria igual que una disponible"
    );
  });
});
