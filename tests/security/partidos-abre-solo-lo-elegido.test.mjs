import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

/*
  El fin de linea se normaliza a proposito: en Windows el working copy puede ser CRLF, y una regex
  multilinea sin normalizar no encuentra nada -o encuentra por casualidad-, asi que el veredicto
  dependeria del sistema operativo. Es la misma precaucion que toma `agenda-separada`.
*/
function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  LA PANTALLA DE PARTIDOS NO ENTRA CON UNA FICHA ABIERTA QUE NADIE PIDIO.

  EL CASO REAL (reporte del dueño, 07/10/2026): "es un formulario gigante, una pantalla muy grande".

  MEDIDO EN EL TELEFONO, sobre `89d4b71`, entrando a `?tab=matches` SIN tocar nada:

      fichaDeTorneoAbierta : 1     <- una ficha entera abierta sola
      bloqueCompacto       : 0     <- el bloque chico no se dibujaba nunca
      altoTotal            : 3192 px = 4,3 pantallas de 749 px

  De esas 4,3 pantallas, las que ocupaba la ficha que nadie abrio eran 1.438 px = 1,9 pantallas
  (`match-detail-console` 184 + `fixture-share-strip` 59 + `live-score-control` 206 +
  `live-match-panel` 989).

  POR QUE PASABA, Y POR QUE NINGUNA PRUEBA LO VIO

  `selectedMatch` cae en `nextMatch`:

      data.matches.find((match) => match.id === selectedMatchId) ?? nextMatch

  Ese respaldo esta BIEN y lo custodia `agenda-de-partidos`: si no elegiste nada, el titular de la
  pantalla es el partido que viene por fecha. El problema no era el respaldo: era USARLO para decidir
  si se dibujaba la FICHA COMPLETA. Como `nextMatch` casi siempre existe, la ficha se abria siempre, y
  el bloque compacto -cuya condicion pide que no haya partido seleccionado- no se dibujaba nunca.

  Es justo el tipo de error que no ve ninguna prueba de patron: las dos lineas, por separado, hacen lo
  que dicen. Lo que estaba mal era la union. Por eso lo que sigue fija la SEPARACION de los dos
  conceptos, no la forma de ninguna linea suelta.

  QUE PROTEGE ESTA PRUEBA
    1. Que el titular siga saliendo de `selectedMatch` (con su respaldo), que es lo que ya funcionaba.
    2. Que la ficha se dibuje por `matchAbierto`, y que ese NUNCA caiga en el partido sugerido.
    3. Que el bloque compacto sea alcanzable: su condicion tiene que mirar lo abierto, no lo sugerido.
    4. Que la pantalla se siga llamando de una sola manera.
    5. Que los cambios no pasen el tope de peso.
*/

describe("Partidos abre solo el partido que se eligio", () => {
  const pantalla = read("components/arena-experience.tsx");
  const detalleAmistoso = read("components/friendly-match-detail.tsx");

  it("el titular sigue siendo el elegido, y si no hay nada elegido, el que viene por fecha", () => {
    /* Esto ya estaba bien y no se toca: es lo que hace que la pantalla tenga algo que mostrar sin que
       elijas. Si esto se perdiera, la pantalla quedaria vacia arriba. */
    assert.match(
      pantalla,
      /const selectedMatch = data\.matches\.find\(\(match\) => match\.id === selectedMatchId\) \?\? nextMatch;/,
      "el titular tiene que seguir cayendo en el partido que viene"
    );
  });

  it("lo ABIERTO se calcula aparte, y su respaldo es vacio -nunca el partido sugerido-", () => {
    assert.match(
      pantalla,
      /const matchAbierto = data\.matches\.find\(\(match\) => match\.id === selectedMatchId\) \?\? null;/,
      "lo abierto no puede caer en el partido sugerido: es justo lo que abria la ficha sola"
    );
  });

  it("la ficha se dibuja por lo ABIERTO, no por lo sugerido", () => {
    assert.match(pantalla, /\) : matchAbierto \? \(/, "la ficha tiene que dibujarse por `matchAbierto`");
    assert.doesNotMatch(
      pantalla,
      /\) : selectedMatch \? \(/,
      "dibujar la ficha por `selectedMatch` es lo que la abria sola: su respaldo es el partido que viene"
    );
    // Y adentro sigue mandando `selectedMatch`: cuando el porton es cierto, es el mismo partido.
    assert.match(pantalla, /match=\{selectedMatch\}/, "el interior de la ficha sigue usando el elegido");
  });

  it("el bloque compacto es alcanzable: mira lo abierto, no lo sugerido", () => {
    /* Antes su condicion era `!selectedFriendlyMatch && !selectedMatch`, y como `selectedMatch` casi
       nunca es falsy, el bloque no se dibujaba jamas. Medido: `bloqueCompacto: 0` en el telefono. */
    assert.equal(
      (pantalla.match(/!selectedFriendlyMatch && !matchAbierto/g) ?? []).length,
      2,
      "los dos caminos del bloque compacto -amistoso y torneo- tienen que mirar lo abierto"
    );
    assert.doesNotMatch(
      pantalla,
      /!selectedFriendlyMatch && !selectedMatch/,
      "con `selectedMatch` el bloque compacto vuelve a ser inalcanzable"
    );
  });

  it("la pantalla se llama de una sola manera", () => {
    /* El dueño: "donde se ve que dice calendario completo partidos, despues tiene agenda. La parte de
       agenda se repite mucho". Eran tres nombres para la misma pantalla. */
    assert.match(pantalla, /<ScreenHeader title="Partidos">/, "el encabezado lleva solo el titulo");
    assert.doesNotMatch(pantalla, /eyebrow="Calendario completo"/, "el rotulo que repetia el titulo no vuelve");
    /*
      EL ROTULO QUE INFORMA NO SE PERDIO: SE MUDO (13/10/2026).

      Vivia aca, sobre el titulo que se duplicaba -`eyebrow="Tu club"` sobre `title="Crea tu equipo"`-. Ese
      par se fue junto con el estado vacio largo, que ahora es el asistente de alta en cuatro pasos. Pero lo
      que esta prueba protege es el ROTULO, no su direccion: se lo sigue buscando, en el lugar donde hoy
      vive -el paso 1 del asistente-. El asistente crea un EQUIPO, no un club (el club es la institucion),
      asi que su rotulo informativo dice "Tu equipo" (13/10/2026). Si alguien lo vuelve a sacar, cae igual.
    */
    assert.match(
      read("components/equipo/alta-de-equipo-pasos.tsx"),
      /titulo: "Tu equipo"/,
      'el rotulo que informa ("Tu equipo") no se puede perder: hoy vive en el paso 1 del asistente de alta'
    );
    assert.match(pantalla, /eyebrow\?: string/, "el rotulo tiene que ser opcional para poder no pasarlo");
    /*
      Y LA PANTALLA QUE SI TIENE EQUIPO DICE "EQUIPO", NO "CLUB" (16/10/2026).
 
      El dueno lo marcó: "este usuario no es un club y en el equipo que creó dice 'panel del club', y debería
      decir 'panel del equipo' porque confundí club con equipo. Esto es solamente un equipo. Los clubes son otra
      cosa: son organizadores".
 
      Tenia razon y el codigo lo decia: `club_invites.organization_id` apunta a `professors`, no a `teams` -el
      club es el ORGANIZADOR-, y la app tiene su propio `components/club-panel.tsx` para el. Confundir los dos
      hacia que el dueño de un equipo leyera que administraba un club que no existe.
 
      Esta prueba custodiaba el texto EQUIVOCADO: afirmaba "Panel del club", asi que cualquier correccion
      fallaba. Ahora custodia las dos mitades -que el rotulo informativo siga estando, y que diga lo que es-,
      que es lo que la asercion queria proteger desde el principio.
    */
    assert.match(
      pantalla,
      /eyebrow=\{\s*\/\*[\s\S]{0,400}?\*\/\s*isTeamManager \? "Panel del equipo" : "Equipo"\s*\}/,
      "el encabezado de la pantalla con equipo perdio su rotulo informativo"
    );
    assert.doesNotMatch(
      pantalla,
      /isTeamManager \? "Panel del club" : "Club"/,
      "volvio 'Panel del club' a la pantalla de UN EQUIPO: el club es el organizador y tiene su propio panel"
    );
    // Y el boton de volver del amistoso dice a donde vuelve.
    assert.match(
      detalleAmistoso,
      /className="friendly-match-detail-console__back"[\s\S]{0,200}>\s*Partidos\s*</,
      "el boton de volver tiene que decir Partidos"
    );
    assert.doesNotMatch(detalleAmistoso, />\s*Agenda\s*</, "el boton de volver decia 'Agenda', que es del inicio");
  });

  it("nada de esto paso el tope de peso de la pantalla", () => {
    const tamano = statSync(join(root, "components/arena-experience.tsx")).size;
    assert.ok(tamano < 270000, `arena-experience.tsx pesa ${tamano} bytes: el tope son 270.000`);
  });
});
