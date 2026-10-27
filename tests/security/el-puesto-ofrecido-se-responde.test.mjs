import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/** El codigo, sin comentarios: las aserciones miran lo que se EJECUTA, no lo que se explica. */
function codigo(fuente) {
  return fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/**
 * EL PUESTO QUE OFRECE UNA INVITACION, Y SU RESPUESTA (16/10/2026).
 *
 * PEDIDO DEL DUENO, textual: "si me invitan como arquero, poder aceptar o rechazar la posicion propuesta".
 *
 * EL DEFECTO DE FONDO. El club comparte `/?join=...&team=...&puesto=arquero`, y ese `puesto` se leia en UN
 * solo lugar: los metadatos de la tarjeta de WhatsApp (`lib/og-metadata.ts`). Despues moria. El invitado
 * llegaba al formulario sabiendo que lo invitaban, pero NO de que puesto, y lo elegia de cero. Peor: al
 * pasar por Google —el caso mas comun, porque el invitado casi nunca tiene cuenta— el `next` del login se
 * armaba con `invite`/`join`/`team` y sin `puesto`, asi que la oferta se degradaba a "sumate al equipo".
 *
 * QUE MIRA ESTA PRUEBA, y que NO. Mira la FUENTE, en las dos direcciones: que el puesto VIAJE -destino del
 * login e invitacion pendiente- y que se pueda RESPONDER. Y vigila el detalle que mas facil es romper sin
 * que nada falle: el campo oculto `position` tiene que vivir en el FORMULARIO, no dentro del selector.
 * Cuando el invitado acepta la oferta, el selector se esconde; si el input viviera adentro, el campo
 * desapareceria del formulario y la ficha se guardaria **sin puesto**, en silencio.
 *
 * NO prueba comportamiento en el telefono: eso necesita la captura.
 */
describe("el puesto ofrecido por una invitacion", () => {
  const destino = codigo(read("lib/destino-actual.ts"));
  const pendiente = codigo(read("lib/invitacion-pendiente.ts"));
  const pagina = codigo(read("app/app/page.tsx"));
  const loader = codigo(read("components/arena-experience-loader.tsx"));
  const experiencia = codigo(read("components/arena-experience.tsx"));
  const acciones = codigo(read("components/arena-actions.tsx"));
  const css = read("app/globals.css");

  it("el puesto viaja en el destino del login, o el invitado lo pierde al ir a Google", () => {
    assert.match(
      destino,
      /puestoPropuesto\?: string/,
      "el destino del login dejo de tener el puesto: quien pasa por Google vuelve sin saber de que puesto lo invitaron"
    );
    assert.match(
      destino,
      /poner\("puesto", entrada\.puestoPropuesto\)/,
      "la direccion del login dejo de incluir `puesto`: la oferta se degrada a 'sumate al equipo'"
    );
  });

  it("la invitacion que queda esperando tambien recuerda el puesto", () => {
    assert.match(pendiente, /puesto\?: string/, "el contexto de la invitacion pendiente perdio el puesto");
    assert.match(
      pendiente,
      /limpio\.puesto = entrada\.puesto/,
      "la invitacion pendiente dejo de guardar el puesto: se recordaria el equipo pero no la oferta"
    );
  });

  it("la pantalla lee el puesto de la direccion y lo baja al cliente", () => {
    assert.match(pagina, /firstParam\(params\?\.puesto\)/, "app/app/page.tsx dejo de leer `puesto`");
    assert.match(pagina, /puestoPropuesto=\{puestoPropuesto\}/, "el puesto no llega desde la pagina");
    assert.match(
      loader,
      /puestoPropuesto: props\.puestoPropuesto/,
      "el loader no le pasa el puesto al destino del login"
    );
    assert.match(loader, /puesto: props\.puestoPropuesto/, "el loader no le pasa el puesto a la invitacion pendiente");
  });

  it("el puesto llega al formulario y sobrevive al login", () => {
    assert.match(
      experiencia,
      /<PlayerSelfJoinPanel[^>]*puestoPropuesto=\{puestoPropuesto\}/,
      "el panel de la ficha no recibe el puesto ofrecido"
    );
    assert.match(
      experiencia,
      /<ArenaActions data=\{data\} mode="self-player" puestoPropuesto=\{puestoPropuesto\}/,
      "el formulario de la ficha no recibe el puesto ofrecido"
    );
    assert.match(
      experiencia,
      /puestoPropuesto \? `puesto=\$\{encodeURIComponent\(puestoPropuesto\)\}`/,
      "el destino del login dejo de llevar el puesto en la direccion"
    );
  });

  it("la oferta se puede aceptar y se puede rechazar", () => {
    assert.match(acciones, /const puestoOfrecido =/, "desaparecio la oferta del enlace en el formulario");
    assert.match(acciones, /setRespuestaAlPuesto\("aceptada"\)/, "la oferta dejo de poder aceptarse");
    assert.match(
      acciones,
      /setRespuestaAlPuesto\("rechazada"\)/,
      "la oferta dejo de poder rechazarse: el invitado no tendria como no ser arquero"
    );
    /*
     * RECHAZAR TIENE QUE LIMPIAR EL PUESTO, y no es un detalle de estilo: el puesto ofrecido viene
     * PRESELECCIONADO, asi que si rechazar lo dejara puesto, "prefiero otro puesto" no preferiria nada y la
     * persona guardaria su ficha en el puesto que dijo que no.
     */
    /* La primera aparicion es el boton "Prefiero otro puesto"; la segunda, el "Cambiar" de la linea ya
       resuelta, que NO tiene que limpiar nada. Por eso se mira solo la primera. */
    const rechazo = acciones.indexOf('setRespuestaAlPuesto("rechazada")');
    const antesDelRechazo = acciones.slice(Math.max(0, rechazo - 240), rechazo);
    assert.match(
      antesDelRechazo,
      /position: ""/,
      "rechazar el puesto dejo de limpiar la eleccion: la ficha se guardaria en el puesto que la persona rechazo"
    );
  });

  it("el campo `position` vive en el formulario, NO dentro del selector", () => {
    const selector = acciones.match(/function PlayerPositionPicker\(\{[\s\S]*?\n\}/)?.[0];
    assert.ok(selector, "no se encontro `PlayerPositionPicker`: si se renombro, esta prueba tiene que seguirle el rastro");
    assert.doesNotMatch(
      selector,
      /name="position"/,
      "el campo `position` volvio ADENTRO del selector: cuando el invitado acepta la oferta el selector se " +
        "esconde, y con el se iria el campo. La ficha se guardaria SIN puesto"
    );

    const formulario = acciones.match(/<form action=\{createPlayer\}[\s\S]*?<\/form>/)?.[0];
    assert.ok(formulario, "no se encontro el formulario de la ficha propia");
    assert.match(
      formulario,
      /<input name="position" type="hidden" value=\{playerDraft\.position\} \/>/,
      "el formulario de la ficha perdio el campo oculto `position`: el puesto no viajaria al guardar"
    );
  });

  it("el puesto se escribe como lo escribe la app, no como vino en la direccion", () => {
    assert.match(
      acciones,
      /function puestoDeLaDireccion\(puesto: string \| undefined\): string \{/,
      "desaparecio la traduccion del puesto que viene en la direccion"
    );
    assert.match(
      acciones,
      /playerPositionLabel\(\{ position: crudo \}\)/,
      "el puesto de la direccion dejo de pasar por la traduccion unica del proyecto: un enlace en " +
        "minusculas mostraria 'arquero' y guardaria la ficha con ese texto"
    );
    assert.match(
      acciones,
      /const puestoOfrecido = selfPlayerMode && !ownManagedPlayer \? puestoDeLaDireccion\(puestoPropuesto\) : ""/,
      "la oferta dejo de traducir el puesto antes de mostrarlo"
    );
  });

  it("la oferta se ve como una pieza de la app, no como texto suelto", () => {
    assert.match(css, /\.player-position-offer \{/, "la oferta quedo sin estilos propios");
    assert.match(
      css,
      /\.player-position-offer__acciones button:first-child \{/,
      "aceptar dejo de distinguirse: la accion principal tiene que ser la que el ojo encuentra primero"
    );
  });
});
