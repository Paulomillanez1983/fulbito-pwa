import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

/*
  El fin de linea se normaliza a proposito: en Windows el working copy es CRLF, y una regex multilinea
  sin normalizar no encuentra nada —o encuentra por casualidad—, asi que el veredicto dependeria del
  sistema operativo. Ver `scripts/revisar-tests-crlf.mjs`.
*/
function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  EL TEXTO DEL ARRANQUE NO PUEDE AFIRMAR UNA SESION QUE NO EXISTE.

  Medido el 2026-10-06 en produccion, sin sesion: el HTML servido de `/?join=...` —el enlace con el que
  entra cada invitado a un plantel— le decia a la persona que su sesion seguia activa. La pantalla de
  arranque es el respaldo que se sirve mientras baja el modulo de la app, asi que ese texto es lo unico
  que lee quien no tiene JavaScript.

  QUE PROTEGE ESTA PRUEBA, Y POR QUE NO ALCANZA CON LA PRUEBA DE LOGICA

  La de logica (`tests/logic/arranque-honesto.test.ts`) comprueba que la funcion devuelve el texto
  correcto. Esta comprueba lo otro: que el componente no tenga el texto falso escrito a mano en ningun
  lado. Sin esto, alguien puede volver a poner la frase en el JSX y las dos pantallas conviven —que es
  exactamente como este defecto llego a produccion.

  Y comprueba de donde salen las dos senales: la cookie de sesion y la invitacion guardada en el
  telefono. Si alguien cambia una de las dos por una suposicion, esto lo dice.
*/

describe("el texto del arranque", () => {
  const loader = read("components/arena-experience-loader.tsx");
  const lib = read("lib/arranque-honesto.ts");

  it("no afirma una sesion en ninguna parte del componente", () => {
    // La frase que estaba en produccion no puede volver, ni en el JSX ni en un comentario.
    assert.doesNotMatch(loader, /sigue activa/i, "volvio la frase que afirma una sesion");
    assert.doesNotMatch(loader, /restaurando/i, "el componente no decide esto: lo decide la lib");
    assert.doesNotMatch(loader, /volviendo a tu jugada/i, "volvio el titulo que solo sirve con sesion");
  });

  it("arranca neutro, y eso es el estado inicial del componente", () => {
    /*
      El primer dibujado del servidor y el del navegador tienen que ser el mismo, y ninguno puede afirmar
      nada. Si el estado inicial pasara a ser el de sesion, el HTML volveria a mentir.
    */
    assert.match(
      loader,
      /useState<VarianteDeArranque>\(\(\) =>\s*varianteDelArranque\(\{ haySesion: false, invitacionPendiente: null \}\)\s*\)/,
      "el estado inicial tiene que ser la variante neutra"
    );
  });

  it("las dos senales se leen de verdad: la cookie y la invitacion guardada", () => {
    assert.match(loader, /haySesionDeclarada\(document\.cookie\)/, "no se lee la cookie de sesion");
    assert.match(
      loader,
      /leerInvitacionPendiente\(window\.localStorage/,
      "no se lee la invitacion que quedo esperando en el telefono"
    );
    // Y se lee DESPUES de montar: en el servidor no hay cookie ni almacen que leer.
    assert.match(loader, /useEffect\(\(\) => \{[\s\S]{0,600}setVariante\(/, "la variante no se cambia tras montar");
  });

  it("los tres textos se dibujan desde la variante, no escritos a mano", () => {
    for (const campo of ["ceja", "titulo", "detalle"]) {
      assert.match(loader, new RegExp(`\\{variante\\.${campo}\\}`), `el ${campo} no sale de la variante`);
    }
  });

  it("la lib es la unica dueña de la frase, y sigue existiendo para quien si tiene sesion", () => {
    assert.match(lib, /export function varianteDelArranque/, "falta la funcion que decide");
    assert.match(lib, /Tu sesion sigue activa/, "se perdio la frase honesta de quien vuelve con sesion");
    // La invitacion manda sobre la sesion: es la noticia, y es cierta en los dos casos.
    assert.match(
      lib,
      /if \(entrada\.invitacionPendiente\) return arranqueConInvitacion\(\);/,
      "la invitacion tiene que ganarle a la sesion"
    );
  });
});
