/**
 * BORRAR LA CUENTA: lo que Google Play exige, y lo que no se puede romper sin darse cuenta
 *
 * POR QUE ESTAS PRUEBAS
 *
 * Play no acepta una app que deja crear cuenta si no deja borrarla. Son dos requisitos a la vez:
 * una ruta adentro de la app y una direccion publica que explique el proceso. Los dos son
 * faciles de romper sin que nada chille: alcanza con agregar una tabla nueva que apunte a
 * `profiles` sin cascada, y el borrado empieza a fallar solo para las cuentas que la usaron.
 * Eso no se ve en el desarrollo, se ve cuando alguien pide borrarse.
 *
 * La primera prueba es la que importa: verifica la invariante de la que depende todo lo demas.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function leer(rel) {
  return readFileSync(path.join(root, rel), "utf8").replace(/\r\n/g, "\n");
}

function leerMigraciones() {
  const dir = path.join(root, "supabase", "migrations");
  return readdirSync(dir)
    .filter((nombre) => nombre.endsWith(".sql"))
    .map((nombre) => ({ nombre, sql: readFileSync(path.join(dir, nombre), "utf8").replace(/\r\n/g, "\n") }));
}

/**
 * Saca los comentarios del SQL antes de buscarlo.
 *
 * No es un detalle: las migraciones de este proyecto explican las decisiones en comentarios largos,
 * y esos comentarios nombran justamente lo que esta prueba busca -`references auth.users (id)`,
 * `NO ACTION`-. Sin sacarlos, la prueba se dispara sola por su propia documentacion. Paso al
 * escribir la migracion de app_reviews.
 */
function sinComentarios(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

test("ninguna clave foranea a una persona se queda sin accion al borrarla", () => {
  /*
    El borrado de la cuenta es UN DELETE en `auth.users`. Todo lo que cuelga reacciona de una de
    tres formas: se va con la persona (CASCADE), sobrevive sin el vinculo (SET NULL), o BLOQUEA el
    borrado (NO ACTION, que es lo que queda cuando no se escribe nada).

    Esa tercera forma es la que hay que impedir, porque falla en silencio: nadie borra cuentas
    mientras programa, y aparece recien cuando alguien de verdad pide borrarse. El DELETE no se
    lleva nada y devuelve un error de clave foranea.

    Ya paso. `app_reviews.hidden_by` y `replied_by` estaban sin accion, y con eso alcanzaba para
    que un administrador que hubiera moderado una opinion no pudiera borrar su cuenta. Se corrigio
    en 20260926140000_borrado_de_cuenta.sql.

    No se exige CASCADE en todas: conservar un torneo cuando su organizador se va es una decision
    deliberada, y el esquema ya la toma en decenas de claves. Lo que se exige es que la decision
    este escrita en vez de omitida.
  */
  /*
    La captura NO puede cortar en el salto de linea: la clausula se escribe de las dos formas,
    `references public.profiles(id) on delete cascade` en una linea, y `references
    public.profiles(id)` con el `on delete cascade` en la de abajo. Cortar en el salto hacia
    que la segunda forma pareciera un error de la base cuando es solo como esta escrita. Se
    captura hasta la coma que cierra la columna, que si delimita la clausula de verdad.
  */
  const patron = /references\s+(?:public\.)?(?:profiles|auth\.users)\s*\([^)]*\)([^,]*)/gi;
  const sinAccion = [];
  let conCascada = 0;
  let conSetNull = 0;

  for (const { nombre, sql } of leerMigraciones()) {
    for (const coincidencia of sinComentarios(sql).matchAll(patron)) {
      const cola = coincidencia[1] ?? "";
      if (/on\s+delete\s+cascade/i.test(cola)) conCascada += 1;
      else if (/on\s+delete\s+set\s+null/i.test(cola)) conSetNull += 1;
      else sinAccion.push(`${nombre}: references ... ${cola.replace(/\s+/g, " ").trim().slice(0, 50) || "(sin nada)"}`);
    }
  }

  assert.equal(
    sinAccion.length,
    0,
    `Hay claves foraneas a personas sin accion explicita. En Postgres eso es NO ACTION y hace fallar el borrado de la cuenta entero:\n${sinAccion.join("\n")}`
  );
  assert.ok(conCascada >= 20, `Se esperaban al menos 20 claves en cascada y se encontraron ${conCascada}`);
  assert.ok(conSetNull >= 40, `Se esperaban al menos 40 claves que sueltan el vinculo y se encontraron ${conSetNull}`);
});

test("el endpoint borra al usuario de la sesion, nunca a uno que llegue por el cuerpo", () => {
  const ruta = leer("app/api/account/delete/route.ts");

  assert.match(ruta, /createSupabaseServerClient/, "tiene que resolver la sesion con las cookies de quien llama");
  assert.match(ruta, /auth\.getUser\(\)/, "tiene que exigir sesion");
  assert.match(ruta, /401/, "tiene que rechazar a quien no entro");

  assert.match(ruta, /const userId = auth\.user\.id;/, "el id sale de la sesion, no del pedido");
  assert.doesNotMatch(
    ruta,
    /payload\.(id|user_id|userId)/,
    "el id NUNCA puede llegar por el cuerpo: seria poder borrar la cuenta de otro"
  );
});

test("el endpoint exige una confirmacion escrita, porque no se puede deshacer", () => {
  const ruta = leer("app/api/account/delete/route.ts");

  assert.match(ruta, /const CONFIRMACION = "ELIMINAR";/, "la confirmacion es una palabra exacta");
  assert.match(ruta, /payload\.confirmacion !== CONFIRMACION/, "sin la palabra, el borrado no sigue");
  assert.match(ruta, /400/, "una confirmacion faltante es un pedido invalido");
});

test("la clave de servicio se usa solo para borrar, despues de verificar la sesion", () => {
  const ruta = leer("app/api/account/delete/route.ts");

  const posicionSesion = ruta.indexOf("auth.getUser()");
  const posicionServicio = ruta.indexOf("createSupabaseServiceClient()");
  assert.ok(posicionSesion > -1 && posicionServicio > -1, "tienen que estar las dos");
  assert.ok(
    posicionSesion < posicionServicio,
    "la clave de servicio se crea DESPUES de verificar quien llama: nunca antes"
  );
  assert.match(ruta, /admin\.auth\.admin\.deleteUser\(userId\)/, "el borrado se hace sobre el id ya verificado");
});

test("los archivos se borran dentro de la carpeta de la persona, y no fuera", () => {
  const ruta = leer("app/api/account/delete/route.ts");

  assert.match(ruta, /\.storage\s*\.from\(bucket\)\s*\.list\(userId/, "solo se lista la carpeta propia");
  assert.match(ruta, /\$\{userId\}\/\$\{item\.name\}/, "solo se borran rutas adentro de esa carpeta");

  /*
    Los comprobantes de pago SI van: `payment_requests` y `payment_messages` caen en cascada, asi
    que la fila que referencia el archivo se va igual. Si alguien los saca de esta lista, quedan
    comprobantes sueltos en Storage que ya nadie puede explicar, y la pagina publica pasa a
    prometer un borrado que no ocurre.
  */
  assert.match(ruta, /BUCKETS_POR_USUARIO\s*=\s*\[[^\]]*payment-proofs/, "los comprobantes se borran con la cuenta");
});

test("la pantalla publica existe, es publica de verdad, y trae sus estilos", () => {
  const pagina = leer("app/eliminar-cuenta/page.tsx");
  const layout = leer("app/eliminar-cuenta/layout.tsx");

  assert.match(pagina, /export const metadata/, "necesita metadata propia");
  assert.match(pagina, /robots:\s*{\s*index:\s*true/, "tiene que poder encontrarse desde afuera");
  assert.match(pagina, /DeleteAccountPanel/, "el boton de borrar vive en esa pantalla");

  /*
    Y esta es la leccion que ya costo dos veces (Contacto y Opiniones): en Next los estilos
    globales se cargan en un layout, asi que una ruta publica nueva sale desplegada sin un solo
    estilo si no los importa. Acá se exige el import.
  */
  assert.match(layout, /import "\.\.\/globals\.css";/, "sin esto la pantalla sale sin estilos");
});

test("se llega al borrado desde adentro de la app y desde la politica de privacidad", () => {
  const menu = leer("components/user-menu.tsx");
  const privacidad = leer("app/privacidad/page.tsx");

  assert.match(menu, /\/eliminar-cuenta/, "tiene que estar en el menu de la cuenta");
  assert.match(menu, /Eliminar mi cuenta/, "con esa etiqueta");
  assert.match(privacidad, /\/eliminar-cuenta/, "la politica de privacidad tiene que apuntar al proceso real");
});

test("el boton de la app no se aprieta sin querer", () => {
  const panel = leer("components/delete-account-panel.tsx");

  assert.match(panel, /const CONFIRMACION = "ELIMINAR";/, "la confirmacion tambien del lado del navegador");
  assert.match(panel, /texto\.trim\(\)\.toUpperCase\(\) === CONFIRMACION/, "el boton se habilita solo con la palabra");
  assert.match(panel, /disabled=/, "tiene que arrancar deshabilitado");
  assert.match(panel, /\/api\/account\/delete/, "tiene que llamar al endpoint de borrado");
});
