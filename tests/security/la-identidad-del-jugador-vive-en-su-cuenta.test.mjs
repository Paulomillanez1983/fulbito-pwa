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
 * LA IDENTIDAD DEL JUGADOR VIVE EN SU CUENTA, NO EN EL EQUIPO (16/10/2026).
 *
 * REGLA DEL DUENO, textual: "la ficha del jugador queda siempre en la app... para que si otro equipo lo
 * invita a jugar no necesite estar cargando siempre su ficha". La ficha deportiva -nombre, apodo, posicion,
 * foto- tiene que sobrevivir a que el jugador deje el equipo o el club se borre.
 *
 * EL DEFECTO QUE ESTO CIERRA, medido en produccion: la pantalla escribia la identidad con
 * `from("profiles").upsert(...)`, y el `upsert` de PostgREST viaja como `insert ... on conflict do update`.
 * `public.profiles` NO tiene politica de INSERT -solo de select y de update-, asi que el servidor devolvia
 * **403** y la identidad nunca llegaba a la cuenta. La ficha del equipo se guardaba igual (201), y como
 * supabase-js NO lanza sino que devuelve `{ error }`, el `try/catch` no veia nada: el fallo era invisible.
 * Se comprobo con la red abierta -`POST /rest/v1/profiles` 403- y releyendo el perfil, que quedaba intacto.
 *
 * QUE MIRA ESTA PRUEBA, y que NO. Mira la FUENTE: que la escritura sea `update` sobre la propia fila -la
 * fila existe siempre, la crea el trigger `handle_new_user`-; que este limitada al jugador que carga su
 * PROPIA ficha; y que el error se mire y se registre en vez de desaparecer. NO prueba comportamiento en el
 * telefono: eso necesita la captura.
 */
describe("la identidad del jugador vive en su cuenta", () => {
  const codigoAcciones = codigo(read("components/arena-actions.tsx"));

  const cuerpo = codigoAcciones.match(/async function createPlayer\(formData: FormData\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(cuerpo, "no se encontro `createPlayer`: si se renombro, esta prueba tiene que seguirle el rastro");

  const posicionDelPerfil = cuerpo.indexOf('from("profiles")');
  const escrituraDelPerfil = posicionDelPerfil === -1 ? "" : cuerpo.slice(posicionDelPerfil, posicionDelPerfil + 420);

  it("la ficha propia guarda la identidad en el perfil de la cuenta", () => {
    assert.ok(
      posicionDelPerfil !== -1,
      "createPlayer dejo de guardar la identidad en `profiles`: la ficha volveria a morir con el equipo"
    );
    assert.match(
      escrituraDelPerfil,
      /\.update\(/,
      "la identidad del perfil dejo de escribirse con `update`"
    );
    assert.match(
      escrituraDelPerfil,
      /\.eq\("id", userId\)/,
      "la escritura del perfil perdio el filtro por la propia fila: podria tocar el perfil de otra persona"
    );
  });

  it("NO se hace upsert contra profiles: no hay politica de INSERT y el servidor responde 403", () => {
    assert.doesNotMatch(
      escrituraDelPerfil,
      /\.upsert\(/,
      "volvio el `upsert` sobre `profiles`: es un `insert ... on conflict`, la tabla no tiene politica de " +
        "INSERT, y el servidor lo rechaza con 403 en silencio. La fila ya existe -la crea el trigger " +
        "`app_private.handle_new_user`-, asi que corresponde `update`"
    );
  });

  it("la identidad solo la escribe el jugador que carga su PROPIA ficha", () => {
    const guarda = cuerpo.indexOf("if (!error && selfRegister)");
    assert.ok(guarda !== -1, "desaparecio la guarda `selfRegister`: una ficha cargada por el club podria reescribir un perfil ajeno");
    assert.ok(
      guarda < posicionDelPerfil,
      "la escritura del perfil quedo ANTES de la guarda `selfRegister`: una ficha cargada por el club " +
        "podria escribir la identidad de otra persona"
    );
  });

  it("el error de la escritura se mira y se registra, no se traga", () => {
    assert.match(
      escrituraDelPerfil,
      /perfilError/,
      "la escritura del perfil volvio a ignorar su resultado: supabase-js devuelve `{ error }` en vez de " +
        "lanzar, asi que sin mirarlo un 403 queda invisible"
    );
  });

  it("asegurar el perfil en los endpoints usa la clave de servicio y registra el error", () => {
    for (const [ruta, etiqueta] of [
      ["app/api/invite-links/route.ts", "la invitacion"],
      ["app/api/tournaments/route.ts", "el torneo"]
    ]) {
      const fuente = codigo(read(ruta));
      const desde = fuente.indexOf('from("profiles")');
      assert.ok(desde !== -1, `${etiqueta} dejo de asegurar el perfil`);
      /* La ventana arranca ANTES de `from("profiles")`: el cliente con el que se escribe se elige en la
         linea previa (`const clienteDePerfil = createSupabaseServiceClient() ?? supabase`). */
      const bloque = fuente.slice(Math.max(0, desde - 260), desde + 420);
      assert.match(
        bloque,
        /createSupabaseServiceClient\(\)/,
        `${etiqueta} volvio a asegurar el perfil con el cliente del usuario: el upsert contra \`profiles\` ` +
          "no tiene politica de INSERT y el servidor responde 403"
      );
      assert.match(
        bloque,
        /ignoreDuplicates: true/,
        `${etiqueta} volvio a reescribir el perfil: asegurar la fila es insertarla si falta, NO pisar el ` +
          "nombre que el jugador eligio en su ficha"
      );
      assert.match(bloque, /perfilError/, `${etiqueta} volvio a ignorar el error al asegurar el perfil`);
    }
  });
});
