import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const migraciones = join(root, "supabase", "migrations");

/*
  P0.2 · LA TABLA DE PERSONAS NO SE SIRVE SIN SESION (11/10/2026)

  Lo que se vigila: que la politica de lectura de `profiles` siga acotada al rol autenticado, y que la
  migracion diga como se revierte. El defecto que esto evita es concreto: la politica original se creo
  SIN clausula `to` (`using (true)` = `to public`), asi que con la clave publica que viaja en el
  navegador cualquiera podia descargar el directorio completo de personas sin tener cuenta.
*/

describe("P0.2 · profiles solo con sesion", () => {
  const archivo = readdirSync(migraciones).find((nombre) => nombre.includes("profiles_dejan_de_ser_publicas"));
  assert.ok(archivo, "tiene que existir la migracion que acota la lectura de profiles");
  assert.match(archivo, /^\d{14}_/, "el nombre tiene que empezar con la marca de tiempo, como el resto");

  const sql = readFileSync(join(migraciones, archivo), "utf8").replace(/\r\n/g, "\n");

  it("acota la politica de lectura al rol autenticado", () => {
    assert.match(sql, /alter policy "profiles are public arena cards"/);
    assert.match(sql, /on public\.profiles/);
    assert.match(sql, /to authenticated;/);
  });

  it("no deja ninguna parte ejecutable aplicando la politica a todos", () => {
    /* Ojo: los comentarios de esta migracion CITAN el SQL viejo (`using (true)`, `to public`) para
       explicar el defecto, asi que no se puede mirar el archivo entero. Se mira solo la parte que
       corre de verdad: lo que queda entre el cierre del encabezado y la apertura del comentario de
       reversion. */
    const cierreDelEncabezado = sql.indexOf("*/");
    const aperturaDeLaReversion = sql.indexOf("/*", cierreDelEncabezado + 2);
    const ejecutable = sql.slice(
      cierreDelEncabezado + 2,
      aperturaDeLaReversion === -1 ? undefined : aperturaDeLaReversion
    );
    assert.match(ejecutable, /alter policy/, "la parte ejecutable tiene que ser el cambio de alcance");
    assert.doesNotMatch(ejecutable, /to public/);
    assert.doesNotMatch(ejecutable, /using \(true\)/);
  });

  it("explica como revertirla", () => {
    assert.match(sql, /REVERSION/);
    assert.match(sql, /to public;/);
  });
});
