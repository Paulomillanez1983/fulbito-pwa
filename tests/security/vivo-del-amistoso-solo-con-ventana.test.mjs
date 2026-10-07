import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

/* El fin de linea se normaliza a proposito: en Windows el working copy puede ser CRLF. */
function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  LOS BOTONES DE CANAL DEL AMISTOSO SOLO SE DIBUJAN CON LA VENTANA ABIERTA.

  EL CASO. El dueño, sobre el detalle del amistoso: "es un formulario gigante, una pantalla muy grande".
  Recorriendo el detalle COMPLETO en el telefono el 07/10/2026 -3.296 px, 4,4 pantallas- el bloque mas
  caro era el de Transmision: unos 350 px dibujando DOS BOTONES GRANDES APAGADOS -YouTube y Kick, con el
  icono de "abrir afuera, con el texto "Ventana cerrada" arriba diciendo que no hay nada que hacer.

  LA REGLA DEL DUEÑO, QUE ES LO QUE ESTA PRUEBA CUSTODIA: "no tengo problema en que rediseñes; lo que si
  tengo problemas es que quites funcionalidad". Asi que la prueba NO mira si el bloque se ve lindo: mira
  que TODO LO QUE HACIA SIGA ESTANDO.

  POR QUE EL PORTON ES SEGURO, Y SE PUEDE DEMOSTRAR. Las cuatro ramas de cada boton son:

    canManageBroadcastWindow && canOperateBroadcast && streamSafetyReady -> boton ACTIVO (transmitir)
    canManageBroadcastWindow && !(...)                                   -> boton esperando la declaracion
    !canManageBroadcastWindow && broadcastEnabled                        -> ENLACE para VER el vivo
    !canManageBroadcastWindow && !broadcastEnabled                       -> boton apagado (no hace nada)

  Y `canManageBroadcastWindow` es `canManage && broadcastEnabled`. O sea que las dos primeras ramas ya
  exigen `broadcastEnabled`, y la tercera lo exige por su cuenta. La unica rama alcanzable con la ventana
  cerrada es la CUARTA. El porton sobre `broadcastEnabled` apaga exactamente esa y ninguna otra.
*/

describe("los botones de canal del amistoso aparecen solo dentro de la ventana", () => {
  const detalle = read("components/friendly-match-detail.tsx");

  it("el bloque de botones esta detras del porton de la ventana", () => {
    assert.match(
      detalle,
      /\{broadcastEnabled \? \(\n\s*<div className="friendly-broadcast-actions friendly-broadcast-actions--split"/,
      "el bloque de acciones tiene que dibujarse solo con la ventana abierta"
    );
    /* Y la ventana tiene que seguir queriendo decir lo mismo: rival, horario, y estar entre los extremos. */
    assert.match(
      detalle,
      /const broadcastEnabled = hasRival && hasSchedule && now >= broadcastStartsAtMs && now <= broadcastEndsAtMs;/,
      "la ventana no cambio de definicion"
    );
  });

  it("NO SE PERDIO FUNCIONALIDAD: los dos botones de transmitir siguen estando", () => {
    // Estos dos son los que hacen que un partido salga al aire desde el telefono.
    assert.match(detalle, /onClick=\{\(\) => irATransmitir\("youtube"\)\}/, "falta el boton de transmitir en YouTube");
    assert.match(detalle, /onClick=\{\(\) => irATransmitir\("kick"\)\}/, "falta el boton de transmitir en Kick");
  });

  it("NO SE PERDIO FUNCIONALIDAD: el enlace para VER el vivo sigue estando", () => {
    /* La rama del que mira -no del que transmite-: es la que abre el canal cuando el partido esta al aire.
       Es la que mas facil se rompe sin querer, porque vive en la misma rama que el boton apagado. */
    assert.match(
      detalle,
      /href=\{youtubeBroadcastHref\}/,
      "el enlace para ver el vivo en YouTube no puede desaparecer"
    );
    assert.match(detalle, /href=\{kickBroadcastHref\}/, "el enlace para ver el vivo en Kick no puede desaparecer");
    // Y el porton no puede haberlos movido adentro de la rama de la ventana cerrada: siguen colgando de
    // `broadcastEnabled`, que es cuando hay algo para mirar.
    assert.match(detalle, /\) : broadcastEnabled \? \(\n\s*<a aria-label="Abrir vivo de Fulbito en YouTube"/, "el enlace de YouTube tiene que depender de broadcastEnabled");
  });

  it("los botones que esperan la declaracion de seguridad tampoco se perdieron", () => {
    /* El que organiza, adentro de la ventana pero sin declarar la seguridad, tiene que seguir viendo el
       boton con su explicacion: es lo que le dice que le falta un paso. */
    assert.match(detalle, /disabled=\{!streamSafetyReady \|\| streamSafetyPending\}/, "falta el estado 'falta la declaracion de seguridad'");
    assert.match(detalle, /title="Se habilita al elegir la declaración de seguridad del vivo"/, "y su explicacion");
  });

  it("el encabezado del panel explica el estado, que es lo que reemplaza al boton apagado", () => {
    /* Sacar los botones apagados no quita informacion porque el encabezado ya la da. Si esto se perdiera,
       la pantalla quedaria sin decir nada. */
    assert.match(detalle, /<strong>\{broadcastStatus\}<\/strong>/, "falta el estado en el encabezado");
    assert.match(detalle, /<small>\{broadcastCopy\}<\/small>/, "falta la explicacion de cuando se habilita");
  });
});
