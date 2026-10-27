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
 * LA INVITACION CON EL CUPO COMPLETO: ESTADO TERMINAL, LIMITE EN LA ACEPTACION, Y CERO RETROCESOS (16/10/2026).
 *
 * REGLA DEL DUENO, textual: "suponte un torneo de 8 equipos. El creador del torneo le puede enviar la
 * invitacion a 100 equipos o a 1.000, o sea, es infinita la cantidad que puede invitar, pero solamente van a
 * poder jugar los 8 primeros que se inscriban y paguen. Entonces, no podemos recibir mas de 8 invitaciones."
 * Y lo mismo para jugadores.
 *
 * LO QUE SE LIMITA ES LA ACEPTACION, NO EL ENVIO: mandar el enlace a mil esta bien. Lo que tiene que pasar es
 * (a) que la pantalla de la invitacion sepa si todavia entra alguien, con los numeros reales de la base, y
 * (b) que cuando NO entra nadie lo diga CLARO, en estado terminal, sin ofrecer el boton de aceptar.
 *
 * LAS TRES COSAS QUE ESTA PRUEBA CUSTODIA:
 *   1. La resolucion le pregunta el cupo a la base (`public.cupo_de_la_invitacion`), que es la fuente unica.
 *      No se reescribe el criterio de cupo en la app.
 *   2. La lectura esta PROTEGIDA: si el RPC no existe todavia, si no hay permisos, si la base no contesta, la
 *      invitacion se comporta EXACTAMENTE como hoy. Un dato accesorio no puede romper la entrada al flujo
 *      (regla de la casa: no tengamos retrocesos).
 *   3. La pantalla `app/i/[code]/page.tsx` muestra el estado terminal y NO dibuja el boton de aceptar ni deja
 *      la placa como enlace cuando no hay lugar.
 *
 * EL LIMITE DE ESTA PRUEBA, dicho para que no se lea de mas: mira la FUENTE. Que el RPC devuelva hay_lugar
 * correcto en la base no se verifica aca (eso vive en la migracion); lo que se verifica es que la app
 * consulte, degrade y muestre el estado.
 */
describe("la invitacion con el cupo completo: estado terminal y aceptacion limitada", () => {
  const previewFuente = read("lib/invite-preview.ts");
  const codigoPreview = codigo(previewFuente);
  const pantallaFuente = read("app/i/[code]/page.tsx");
  const codigoPantalla = codigo(pantallaFuente);

  it("la resolucion le pregunta el cupo a la base, que es la fuente unica", () => {
    assert.match(
      codigoPreview,
      /\.rpc\(\s*"cupo_de_la_invitacion"/,
      "desaparecio la consulta a `cupo_de_la_invitacion`: la pantalla volveria a no saber si la copa o el plantel estan completos"
    );
    assert.match(
      codigoPreview,
      /const cupo = await readCupoDeLaInvitacion\(supabase, code\);/,
      "la resolucion no lee el cupo antes de armar la vista previa: `preview.cupo` no viajaria nunca"
    );
  });

  it("la lectura del cupo esta protegida: si la base no contesta, se sigue como hoy", () => {
    assert.match(
      codigoPreview,
      /try \{[\s\S]*?\.rpc\(\s*"cupo_de_la_invitacion"[\s\S]*?\} catch \{/,
      "la lectura quedo FUERA de un try/catch: un RPC que no existe todavia o un permiso denegado romperia la invitacion entera"
    );
    assert.match(
      codigoPreview,
      /\} catch \{\s*return null;\s*\}/,
      "el `catch` no degrada devolviendo `null`: un fallo de lectura tiene que dejar la pantalla como estaba, sin estado de cupo"
    );
  });

  it("el estado de cupo es ADITIVO: opcional, para que sin el la pantalla sea la de siempre", () => {
    assert.match(
      codigoPreview,
      /cupo\?:\s*InviteCupoState \| null;/,
      "el campo de cupo dejo de ser opcional: cualquier consumidor que no lo reciba se rompe"
    );
    /* La vista previa de reserva (invitacion que no sirve) no inventa un estado de cupo. */
    assert.match(
      codigoPreview,
      /function fallbackPreview\(code: string\): InvitePreview \{/,
      "se toco la vista previa de reserva: el caso 'la invitacion no sirve' tiene que quedar igual que antes"
    );
  });

  it("la pantalla muestra el estado terminal SIN ofrecer aceptar cuando no hay lugar", () => {
    assert.match(
      codigoPantalla,
      /preview\.cupo && !preview\.cupo\.hayLugar/,
      "la pantalla no deriva el estado terminal de `preview.cupo.hayLugar`: no mostraria 'Torneo/Equipo completo'"
    );
    assert.match(
      codigoPantalla,
      /tituloDeCupoCompleto\(cupoTerminal\)/,
      "desaparecio el titulo terminal: la invitacion llena no dice 'Torneo completo' ni 'Equipo completo'"
    );
    assert.match(
      codigoPantalla,
      /\{cupoTerminal \? null : \(\s*<InviteLandingRedirect/,
      "con el cupo lleno la pantalla sigue ofreciendo el boton de aceptar: se entra a algo que ya no tiene lugar"
    );
    assert.match(
      codigoPantalla,
      /\{cupoTerminal \? \(\s*<div className="invite-landing__media">/,
      "la placa sigue siendo un enlace cuando esta llena: ofrece la misma entrada que el estado terminal cierra"
    );
  });

  it("el mensaje terminal dice los numeros reales y no es un volcado tecnico", () => {
    assert.match(
      codigoPreview,
      /`Esta copa ya completó sus \$\{cupo\.cupo\} equipos/,
      "el cartel de copa llena no dice cuantos equipos entran: el usuario no puede saber el cupo real"
    );
    assert.match(
      codigoPreview,
      /`Este plantel ya completó sus \$\{cupo\.cupo\} jugadores/,
      "el cartel de plantel lleno no dice cuantos jugadores entran"
    );
    assert.doesNotMatch(
      codigoPreview,
      /hay_lugar=false|hay_lugar = false|ocupados=/,
      "el mensaje que ve el usuario es el volcado tecnico del RPC y no una frase de producto"
    );
  });
});
