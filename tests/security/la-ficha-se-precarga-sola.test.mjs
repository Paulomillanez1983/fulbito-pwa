import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, readFileSync } from "node:fs";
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
 * LA FICHA SE PRECARGA SOLA (16/10/2026).
 *
 * PEDIDO DEL DUENO, textual: "la ficha del jugador queda siempre en la app... para que si otro equipo lo
 * invita a jugar no necesite estar cargando siempre su ficha".
 *
 * EL DEFECTO. Todo eso ya se guardaba, pero se guardaba SOLO en `team_members`, que es una fila por equipo
 * y cuelga del equipo (`on delete cascade`). Cuando el club se borraba -o el jugador se iba-, se iba la
 * identidad con el, y la proxima invitacion obligaba a cargar nombre, apodo, dorsal, puesto y foto de cero.
 * La cuenta era el unico lugar donde esos datos podian sobrevivir, y ahi solo vivia el puesto.
 *
 * QUE MIRA ESTA PRUEBA, y que NO. Mira las tres piezas que sostienen esto, y sobre todo los DOS detalles
 * que mas facil es romper sin que nada falle:
 *
 *   1. La lectura del perfil va con `select("*")`, NO con columnas nombradas. La migracion
 *      `20261016190000` agrega `alias` y `jersey_number`; pedirlas antes de que existan haria fallar la
 *      consulta ENTERA -el nombre incluido-, que es justo lo que hoy funciona.
 *   2. La escritura del apodo y el dorsal va en un `update` APARTE del nombre y el puesto, y tolera el
 *      `42703` ("columna inexistente"). En un solo `update`, una migracion sin aplicar tumbaria la
 *      escritura de la identidad entera.
 *
 * NO prueba comportamiento en el telefono: eso necesita la captura.
 */
describe("la ficha se precarga sola", () => {
  const tipos = codigo(read("lib/types.ts"));
  const datos = codigo(read("lib/arena-data.ts"));
  const demo = codigo(read("lib/demo.ts"));
  const acciones = codigo(read("components/arena-actions.tsx"));

  it("la ficha reutilizable existe como pieza de datos, con sus cuatro campos", () => {
    assert.match(tipos, /export type ArenaFichaReutilizable = \{/, "desaparecio el tipo de la ficha reutilizable");
    const tipo = tipos.match(/export type ArenaFichaReutilizable = \{[\s\S]*?\n\};/)?.[0] ?? "";
    for (const campo of ["alias", "displayName", "jerseyNumber", "position"]) {
      assert.match(tipo, new RegExp(`${campo}:`), `la ficha reutilizable perdio \`${campo}\``);
    }
    assert.match(tipos, /miFicha: ArenaFichaReutilizable \| null;/, "ArenaData dejo de exponer la ficha reutilizable");
  });

  it("el servidor la arma mezclando la ultima ficha con el perfil", () => {
    assert.match(
      datos,
      /supabase\.from\("profiles"\)\.select\("\*"\)/,
      "la lectura del perfil dejo de usar `select(\"*\")`: si nombra columnas que la migracion todavia no " +
        "agrego, falla la consulta ENTERA y se pierde hasta el nombre"
    );
    assert.match(datos, /miPerfilResult/, "arena-data dejo de leer el perfil");
    assert.match(datos, /const ultimaFicha =/, "arena-data dejo de buscar la ultima ficha del jugador");
    assert.match(datos, /const miFicha: ArenaFichaReutilizable \| null/, "arena-data dejo de armar la ficha reutilizable");
    /* La mezcla campo por campo es lo que evita dejar en blanco un dato que el perfil si tiene. */
    for (const [campo, respaldo] of [
      ["alias", "miPerfil\\?\\.alias"],
      ["displayName", "miPerfil\\?\\.display_name"],
      ["jerseyNumber", "miPerfil\\?\\.jersey_number"],
      ["position", "miPerfil\\?\\.favorite_position"]
    ]) {
      assert.match(
        datos,
        new RegExp(`${campo}: ultimaFicha\\?\\.\\w+ \\?\\? ${respaldo}`),
        `\`${campo}\` dejo de tener el perfil como respaldo: si no queda ninguna ficha, ese dato se pierde`
      );
    }
    assert.match(datos, /^\s+miFicha,$/m, "la ficha reutilizable no viaja en los datos de la app");
  });

  it("sin sesion y en la demo no hay nada que precargar", () => {
    assert.match(datos, /miFicha: null,/, "el caso sin datos del jugador dejo de declarar la ficha vacia");
    assert.match(demo, /miFicha: null/, "la demo dejo de declarar la ficha vacia");
  });

  it("el formulario la usa como ultimo recurso, sin pisar lo ya decidido", () => {
    assert.match(acciones, /const miFicha = data\.miFicha;/, "el formulario dejo de recibir la ficha guardada");
    /* El orden importa: manda la ficha de ESTE equipo, despues el puesto ofrecido, y recien despues lo
       que la persona traia de antes. */
    assert.match(
      acciones,
      /name: selfPlayerMode \? primerValorConContenido\(ownManagedPlayer\?\.display_name, miFicha\?\.displayName\) : ""/,
      "el nombre dejo de precargarse (o dejo de preferir la ficha de este equipo)"
    );
    assert.match(
      acciones,
      /alias: selfPlayerMode \? primerValorConContenido\(ownManagedPlayer\?\.alias, miFicha\?\.alias\) : ""/,
      "el apodo dejo de precargarse"
    );
    assert.match(
      acciones,
      /jersey: primerValorConContenido\(slotDraft\?\.jersey, ownManagedPlayer\?\.jersey_number, miFicha\?\.jerseyNumber\)/,
      "el dorsal dejo de precargarse"
    );
    /*
      EL PUESTO ES EL QUE MAS FACIL SE ROMPE, y ya se rompio una vez, medido en la app desplegada: el nombre,
      el apodo y el dorsal llegaban precargados y el puesto llegaba VACIO. La causa fue una cadena de `??`,
      que NO saltea los textos vacios: `puestoOfrecido` vale `""` cuando el enlace no ofrece puesto, asi que
      la cadena se frenaba ahi y `miFicha.position` no se leia nunca. Por eso se vigila que el puesto pase
      por el ayudante -que saltea lo vacio de verdad- y que haya UNA sola definicion del valor por defecto:
      tener dos cadenas parecidas, una aca y otra en el efecto que rearma la ficha, fue parte del defecto.
    */
    assert.match(
      acciones,
      /const defaultPlayerPosition = primerValorConContenido\(\s*slotDraft\?\.position,\s*ownManagedPlayer\?\.position,\s*puestoOfrecido,\s*miFicha\?\.position\s*\);/,
      "el puesto volvio a una cadena de `??` que se frena en el texto vacio de la oferta, o dejo de mirar la " +
        "ficha guardada: en los dos casos el puesto queda VACIO teniendolo"
    );
    assert.match(
      acciones,
      /position: defaultPlayerPosition,/,
      "la ficha rearmada dejo de usar la definicion unica del puesto por defecto"
    );
  });

  it("el apodo y el dorsal se guardan en la cuenta sin tumbar la identidad", () => {
    const escritura = acciones.replace(/\/\*[\s\S]*?\*\//g, "");
    const desde = escritura.indexOf('update({ alias: alias || null');
    assert.ok(desde !== -1, "el apodo y el dorsal dejaron de guardarse en el perfil de la cuenta");
    const bloque = escritura.slice(Math.max(0, desde - 320), desde + 320);
    assert.match(
      bloque,
      /from\("profiles"\)/,
      "el apodo y el dorsal dejaron de escribirse en `profiles`"
    );
    assert.match(
      bloque,
      /!COLUMNA_TODAVIA_INEXISTENTE\.has\(extraError\.code \?\? ""\)/,
      "se perdio la tolerancia al error de columna inexistente: sin la migracion aplicada, el apodo y el " +
        "dorsal tumbarian la escritura de la identidad entera"
    );
    assert.match(
      acciones,
      /const COLUMNA_TODAVIA_INEXISTENTE = new Set\(\["42703", "PGRST204"\]\);/,
      "la tolerancia dejo de cubrir `PGRST204`, que es el codigo que PostgREST devuelve DE VERDAD (HTTP 400, " +
        "\"Could not find the 'alias' column of 'profiles' in the schema cache\"): sin el, cada guardado " +
        "registra un error que no lo es"
    );
    assert.match(
      escritura,
      /jersey_number: jerseyRaw \? jerseyNumber : null/,
      "el dorsal vacio volveria a guardarse como 0: `Number(\"\")` es 0, y un 0 guardado como si fuera un " +
        "dorsal es un dato que nadie cargo"
    );
  });

  it("la migracion abre las dos columnas y no toca la seguridad ni las fichas de los equipos", () => {
    const ruta = "supabase/migrations/20261016190000_la_ficha_del_jugador_en_su_perfil.sql";
    assert.ok(existsSync(join(root, ruta)), "desaparecio la migracion que agrega el apodo y el dorsal al perfil");
    const migracion = read(ruta);
    assert.match(migracion, /add column if not exists alias text/, "la migracion dejo de agregar el apodo");
    assert.match(
      migracion,
      /add column if not exists jersey_number integer/,
      "la migracion dejo de agregar el dorsal"
    );
    assert.doesNotMatch(
      migracion,
      /(create|alter|drop)\s+policy|revoke |grant /i,
      "la migracion toco permisos: estos dos datos entran en la politica de UPDATE que ya existia " +
        "(`id = auth.uid()`), y no hace falta abrir nada mas"
    );
    assert.doesNotMatch(
      migracion,
      /alter table public\.team_members/,
      "la migracion toco `team_members`: esa tabla guarda la PARTICIPACION en el equipo y no se muda"
    );
  });
});
