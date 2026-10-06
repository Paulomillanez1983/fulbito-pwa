/**
 * EL ARRANQUE NO PUEDE AFIRMAR UNA SESION QUE NO EXISTE.
 *
 * POR QUE ESTA PRUEBA
 *
 * Medido el 06/10/2026 en produccion, sin sesion: el HTML servido de
 * `/?join=...&team=...&puesto=delantero` —el enlace con el que entra cada invitado a un plantel— le
 * decia a la persona que su sesion seguia activa. No rompia el flujo (en menos de un segundo aparecia
 * la invitacion), pero era lo primero que veia cada invitado, era falso, y era lo unico que leia quien
 * no tiene JavaScript: un buscador, el previsualizador de WhatsApp, o un telefono recien instalado.
 *
 * QUE SE PRUEBA ACA
 *
 *   1. Que el arranque por defecto —el que va en el HTML— no afirme nada sobre la sesion ni prometa una
 *      invitacion.
 *   2. Que la frase "restaurando sesion" siga existiendo, pero SOLO para quien de verdad tiene sesion.
 *   3. Que con una invitacion esperando se hable de la invitacion, y no se le pida entrar de nuevo.
 *   4. Que la sesion se reconozca por la cookie de Supabase y por ninguna otra.
 *
 * Se corre con `npm run test:logic`. `lib/arranque-honesto.ts` no importa nada en tiempo de ejecucion
 * (su unico import es de tipos, y los tipos se borran), asi que se lee tal cual, sin base ni navegador.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  arranqueConInvitacion,
  arranqueConSesion,
  arranqueNeutro,
  haySesionDeclarada,
  varianteDelArranque,
  type VarianteDeArranque
} from "../../lib/arranque-honesto.ts";

const CAMPOS: Array<keyof VarianteDeArranque> = ["ceja", "titulo", "detalle"];

function textoDe(variante: VarianteDeArranque): string {
  return CAMPOS.map((campo) => variante[campo]).join(" ");
}

test("el arranque por defecto no afirma que hay una sesion", () => {
  const neutro = arranqueNeutro();
  for (const campo of CAMPOS) {
    // Ni "sesion", ni "sigue activa": el servidor no sabe si hay sesion, asi que no puede decir nada.
    assert.doesNotMatch(neutro[campo], /sesion/i, `${campo} afirma una sesion`);
    assert.doesNotMatch(neutro[campo], /restaurando/i, `${campo} dice que esta restaurando`);
  }
});

test("el arranque por defecto tampoco promete una invitacion", () => {
  // Prometer una invitacion a quien no la tiene es el mismo defecto con otra ropa.
  assert.doesNotMatch(textoDe(arranqueNeutro()), /invitacion/i);
});

test("el arranque por defecto dice algo: no es un hueco", () => {
  // El arreglo no puede ser dejar la pantalla muda.
  const neutro = arranqueNeutro();
  for (const campo of CAMPOS) {
    assert.ok(neutro[campo].trim().length > 0, `${campo} quedo vacio`);
  }
});

test("con sesion declarada si se puede decir que se esta restaurando", () => {
  // Es verdad, y es lo que la persona que vuelve espera leer: la frase no se borro, se gano.
  const conSesion = arranqueConSesion();
  assert.match(conSesion.ceja, /restaurando/i);
  assert.match(conSesion.detalle, /sesion sigue activa/i);
});

test("con una invitacion esperando, la invitacion manda sobre la sesion", () => {
  /*
    El caso real: la persona instala la app y la abre DESDE EL ICONO. El telefono abre la direccion de
    arranque, no el enlace, y sin esta linea no tendria forma de saber que su invitacion no se perdio.
    Vale con o sin sesion: la invitacion es la noticia, y es cierta en los dos casos.
  */
  const variante = varianteDelArranque({ haySesion: true, invitacionPendiente: { join: "prueba-ko-8" } });
  assert.match(textoDe(variante), /invitacion/i);
  assert.doesNotMatch(textoDe(variante), /sigue activa/i);
  assert.deepEqual(variante, arranqueConInvitacion());
});

test("al invitado no se le pide entrar de nuevo", () => {
  /*
    El texto de la invitacion lo puede leer alguien que YA tiene sesion (por ejemplo, un jugador del
    club). Pedirle "entra con Google" seria pedirle algo que ya hizo.
  */
  assert.doesNotMatch(textoDe(arranqueConInvitacion()), /google|inicia sesion|entra con|entrar con/i);
});

test("sin sesion y sin invitacion, el arranque es el neutro", () => {
  assert.deepEqual(
    varianteDelArranque({ haySesion: false, invitacionPendiente: null }),
    arranqueNeutro()
  );
});

test("la sesion se reconoce por la cookie de Supabase, y por ninguna otra", () => {
  // La cookie de Supabase es `sb-<ref>-auth-token`, y cuando no entra en una va partida en `.0`, `.1`...
  assert.equal(haySesionDeclarada("sb-tlggovsdkeptwsyytbsz-auth-token=base64-abc"), true);
  assert.equal(haySesionDeclarada("sb-otroref-auth-token.0=base64-abc"), true);
  assert.equal(haySesionDeclarada("tema=oscuro; sb-ref-auth-token=xyz; otra=1"), true);

  // Y nada mas: una cookie parecida no alcanza.
  assert.equal(haySesionDeclarada(""), false);
  assert.equal(haySesionDeclarada("tema=oscuro"), false);
  assert.equal(haySesionDeclarada("no-auth-tokenx=1"), false);
  assert.equal(haySesionDeclarada("auth-token=1"), false);
});

test("una cookie que no declara sesion no cambia el arranque", () => {
  assert.deepEqual(
    varianteDelArranque({ haySesion: haySesionDeclarada("tema=oscuro"), invitacionPendiente: null }),
    arranqueNeutro()
  );
});
