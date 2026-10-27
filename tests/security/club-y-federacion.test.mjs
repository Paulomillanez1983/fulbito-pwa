import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8").replace(/\r\n/g, "\n");

const apiEquipos = leer("app/api/teams/route.ts");
/* La validacion de la categoria vive en un modulo propio porque hay DOS puertas que la usan. */
const entradaCategoria = leer("lib/team-category-input.ts");
const camposCategoria = leer("components/category-fields.tsx");
const selector = leer("components/team-category-picker.tsx");
const panelClub = leer("components/club-panel.tsx");
const panelFederacion = leer("components/federation-panel.tsx");
const paginaClub = leer("app/club/page.tsx");
const paginaFederacion = leer("app/federacion/page.tsx");
const acciones = leer("components/arena-actions.tsx");
const categorias = leer("lib/categories.ts");
const equiposDeClub = leer("lib/club-teams.ts");
const migracion = leer("supabase/migrations/20260929160000_federacion_lee_sus_clubes.sql");
const css = leer("app/club-ui.css");

/**
 * EL CLUB CON SUS CATEGORIAS Y LA FEDERACION CON SUS CLUBES.
 *
 * QUE CUBRE ESTE ARCHIVO
 *
 * Las etapas 1 a 4 de la entrega del 29/09/2026: que la categoria se pueda guardar, que se elija en
 * tres pasos y solo para equipos de un club, que el panel del club agrupe por banda de anos y que el de
 * la federacion cruce clubes sin equivocarse de categoria.
 *
 * Y cubre tres cosas que NO son obvias y que por eso mismo se romperian sin que nadie se entere:
 *
 *   1) QUE EL EQUIPO DE AMIGOS SIGA SIENDO EL MISMO EQUIPO DE AMIGOS. Es el camino por el que entra
 *      todo el mundo y el unico que hoy tiene datos. Si el alta le agrega una columna de mas, deja de
 *      ser el mismo insert.
 *   2) QUE LA PANTALLA NUEVA NO ATERRICE EN `arena-experience.tsx`. Ese archivo esta a menos de 600
 *      bytes de los 270.000 que aguanta el navegador del telefono: lo que se le sume no se nota al
 *      leerlo y se nota en la cancha, cuando la pantalla se queda sin memoria.
 *   3) QUE LA CATEGORIA NUNCA SE COMPARE POR SU NOMBRE. "7ma" y "Decima" son los mismos nacidos en
 *      2013, y la "4ta" de futsal son 16/17 anos mientras la de futbol 11 son 19/20.
 */
describe("etapa 1 — la categoria se puede guardar por la API", () => {
  it("acepta los campos de categoria como opcionales", () => {
    for (const campo of [
      "organizationId",
      "ageGroupKey",
      "birthYearFrom",
      "birthYearTo",
      "gender",
      "discipline",
      "categoryLabel"
    ]) {
      assert.match(
        entradaCategoria,
        new RegExp(`formData\\.get\\("${campo}"\\)`),
        `no se lee "${campo}": el formulario lo manda y se pierde`
      );
    }
  });

  it("valida la banda contra el catalogo y guarda la clave canonica", () => {
    // La banda no se cree: se calcula desde la entrada del catalogo.
    assert.match(entradaCategoria, /bandForEntry\(entrada, seasonYear\(\)\)/);
    // Y si el formulario manda ademas los anos, tienen que coincidir con la categoria elegida.
    assert.match(entradaCategoria, /if \(!banda \|\| !sameBand\(banda, dicha\)\)/);
    // La clave canonica sale de la entrada elegida o se deduce de la banda. Nunca se inventa.
    assert.match(
      entradaCategoria,
      /const clave = entrada\?\.key \?\? entryForTeam\(forma, seasonYear\(\)\)\?\.key \?\? null;/
    );
    // Una clave del catalogo que no existe se rechaza.
    assert.match(entradaCategoria, /if \(ageGroupKey && !entrada\)/);
  });

  it("el club tiene que ser de quien carga el equipo", () => {
    /* Sin este control, cualquiera cuelga equipos de un club ajeno y le inventa categorias. */
    assert.match(entradaCategoria, /if \(club\.owner_id !== userId\)/);
    assert.match(entradaCategoria, /Solo el dueno del club puede elegir la categoria del equipo\./);
    /* Y UNA FICHA QUE NO AGRUPA EQUIPOS SE RECHAZA NOMBRANDOLA.
       El mensaje decia "Un profe no agrupa equipos" y eso dejo de ser cierto el 25/10/2026 (commit
       `63b1264`): un profe dirige su equipo y lo inscribe, asi que entra en `TIPOS_CON_EQUIPOS`. Lo que
       sigue afuera es la federacion y la liga -organizan competencia, no planteles-, y el mensaje actual
       enumera lo que SI se puede elegir. */
    assert.match(entradaCategoria, /Esa ficha no agrupa equipos: elegi un club, una escuela o un profesor\./);
    assert.match(
      entradaCategoria,
      /export const TIPOS_CON_EQUIPOS = \["institucion", "escuela", "club", "profesor"\];/,
      "la lista de fichas que agrupan equipos tiene que incluir al profe y dejar afuera a la federacion"
    );
  });

  it("sin club y sin categoria, el alta devuelve CERO columnas nuevas", () => {
    /*
     * Es la regla que protege al equipo de amigos. Si esta linea cambia, el alta de un equipo suelto
     * empieza a escribir columnas de categoria en NULL y deja de ser el mismo insert de siempre.
     */
    assert.match(entradaCategoria, /if \(!organizationId && !traeCategoria\) return \{ campos: \{\} \};/);
    // El insert sigue teniendo las mismas columnas de siempre, y la categoria entra al final.
    for (const columna of [
      "owner_id: auth.user.id",
      "name,",
      "slug,",
      "short_name: shortName",
      "neighborhood: neighborhood || null",
      'primary_color: primaryColor || "#eec15c"'
    ]) {
      assert.ok(
        apiEquipos.includes(columna),
        `el insert perdio "${columna}": el alta de siempre no puede cambiar`
      );
    }
    assert.match(apiEquipos, /\.\.\.categoria\.campos/);
  });

  it("el alta usa la misma puerta de validacion que la correccion", () => {
    /* Una sola puerta: si cada endpoint validara por su cuenta, una aceptaria lo que la otra rechaza. */
    assert.match(apiEquipos, /import \{ readCategoria \} from "@\/lib\/team-category-input";/);
    assert.match(entradaCategoria, /export async function readCategoria\(/);
  });
});

describe("etapa 2 — el selector de categoria, en tres pasos y solo para un club", () => {
  it("vive en archivos nuevos y no en la pantalla de la app", () => {
    assert.ok(statSync(join(root, "components/team-category-picker.tsx")).size > 1000);
    assert.ok(statSync(join(root, "components/category-fields.tsx")).size > 1000);
    /* El tope que importa: que la pantalla pesada no haya crecido por esto. */
    assert.ok(
      statSync(join(root, "components/arena-experience.tsx")).size < 270000,
      "arena-experience.tsx paso el tope de 270.000 bytes"
    );
    assert.ok(
      !leer("components/arena-experience.tsx").includes("TeamCategoryPicker"),
      "el selector de categoria entro en arena-experience.tsx, que esta contra el tope de peso"
    );
  });

  it("el equipo de amigos no ve el selector", () => {
    /* Sin club en la cuenta, no se dibuja nada: el formulario queda exactamente como estaba. */
    assert.match(selector, /if \(!clubes \|\| clubes\.length === 0\) return null;/);
    // Y la opcion por defecto del club es la vacia, o sea el equipo suelto.
    assert.match(selector, /<option value="">Equipo de amigos \(sin club\)<\/option>/);
  });

  it("los tres pasos son etapa, categoria y etiqueta local", () => {
    assert.match(camposCategoria, /1\. Etapa/);
    assert.match(camposCategoria, /2\. Categoria/);
    assert.match(camposCategoria, /3\. Como la llama tu club/);
    // La etapa sale de las etapas del catalogo y la categoria de las etapas que tienen categorias.
    assert.match(camposCategoria, /CATEGORY_ETAPAS\.filter\(\(item\) => categoriesForEtapa\(item\.key\)\.length > 0\)/);
    assert.match(camposCategoria, /categoriesForEtapa\(etapa\)/);
  });

  it("manda el dato duro y muestra la banda junto a la etiqueta", () => {
    for (const campo of ["organizationId", "ageGroupKey", "birthYearFrom", "birthYearTo", "gender", "discipline", "categoryLabel"]) {
      assert.ok(
        selector.includes(`name="${campo}"`),
        `el selector no manda "${campo}": la API lo lee y no llega`
      );
    }
    // "2013 · 7ma" y nunca "7ma" solo: la banda es lo que hace entenderse a dos clubes.
    assert.match(camposCategoria, /teamCategoryLabel\(/);
    // Y dice a que nacidos corresponde la categoria ESTA temporada, no un ano escrito a mano.
    assert.match(camposCategoria, /export function nacidosLabel\(/);
  });

  it("el selector esta enchufado en el formulario de equipo", () => {
    assert.match(acciones, /import \{ TeamCategoryPicker \} from "@\/components\/team-category-picker";/);
    assert.match(acciones, /<TeamCategoryPicker \/>/);
  });
});

describe("etapa 3 — el panel del club", () => {
  it("es un componente nuevo con las tres pestanas", () => {
    assert.ok(statSync(join(root, "components/club-panel.tsx")).size > 1000);
    assert.ok(!leer("components/arena-experience.tsx").includes("ClubPanel"));
    for (const pestana of ["Equipos", "Cuerpo tecnico", "Inscripciones"]) {
      assert.ok(panelClub.includes(pestana), `el panel no tiene la pestana "${pestana}"`);
    }
  });

  it("agrupa por categoria y muestra la banda con la etiqueta", () => {
    assert.match(panelClub, /agruparPorCategoria\(equipos, temporada\)/);
    assert.match(panelClub, /teamCategoryLabel\(equipo, temporada\)/);
    /* Un grupo fuera del catalogo se avisa: la banda se guardo, pero no cruza con el catalogo. */
    assert.match(panelClub, /!grupo\.enCatalogo/);
  });

  it("distingue quien tiene la ficha de quien dirige la categoria", () => {
    /*
     * Son dos cosas distintas y confundirlas es un error de producto: el responsable de la ficha es
     * quien la administra en la app; el cuerpo tecnico es quien dirige la categoria en la cancha, y
     * puede no tener cuenta. El panel tiene que poder decir las dos.
     */
    assert.match(panelClub, /Responsable de la ficha:/);
    assert.match(panelClub, /<ClubStaffEditor/);
    assert.match(panelClub, /cuerpo tecnico es de la CATEGORIA, no del club/);
  });

  it("la ruta lee el club propio, sus equipos y sus inscripciones", () => {
    assert.match(paginaClub, /\.eq\("organization_id", club\.id\)/);
    assert.match(paginaClub, /\.eq\("owner_id", user\.id\)/);
    assert.match(paginaClub, /from\("tournament_teams"\)/);
    // Un club que no es de la cuenta no se puede mirar como panel: es el de otro.
    assert.match(paginaClub, /TIPOS_CON_EQUIPOS\.includes\(String\(ficha\.kind\)\)/);
  });
});

describe("etapa 4 — el panel de la federacion", () => {
  it("arriba a los clubes por `parent_id` y los cruza por categoria", () => {
    assert.ok(statSync(join(root, "components/federation-panel.tsx")).size > 1000);
    /* La cabeza puede ser una federacion O una liga: el panel sirve para las dos. */
    assert.match(paginaFederacion, /\.eq\("parent_id", cabeza\.id\)/);
    assert.match(panelFederacion, /equiposQueCompitenJuntos\(/);
  });

  it("la excepcion de un ano es para los clubes de pueblo y existe en la pantalla", () => {
    assert.match(panelFederacion, /permitirExcepcionDeUnAno: excepcionDeUnAno/);
    assert.match(panelFederacion, /Clubes de pueblo: aceptar la categoria que se toca por un ano/);
  });

  it("la federacion agrupa, no administra", () => {
    /*
     * La decision de fondo: la afiliacion es una relacion (una columna), no una pertenencia. El dia que
     * se le de permiso de escritura sobre los equipos de sus clubes, esta prueba tiene que fallar y
     * alguien tiene que decidirlo a proposito.
     */
    assert.match(panelFederacion, /no administra sus equipos ni carga sus/);
    assert.ok(
      !panelFederacion.includes('.from("teams").insert'),
      "el panel de la federacion no puede escribir equipos ajenos"
    );
  });
});

describe("la excepcion de un ano funciona de verdad", () => {
  it("dos bandas de un ano que se tocan entran, y a dos anos no", () => {
    /*
     * El bug que encontro la prueba de comportamiento: `bandsOverlap` solo aceptaba bandas que COMPARTEN
     * un ano, y en el masculino la banda es de un ano. Con esa regla, la excepcion de un ano no servia
     * justo donde se usa: el club de 2012 completando el torneo de 2013.
     */
    assert.match(categorias, /export function bandsSeTocan\(a: YearBand, b: YearBand\): boolean/);
    assert.match(categorias, /return permitirExcepcionDeUnAno \? bandsSeTocan\(bandaA, bandaB\) : sameBand\(bandaA, bandaB\);/);
    // Se resuelve ensanchando una banda un ano y preguntando si ahora se cruzan.
    assert.match(categorias, /a\.from === null \? null : a\.from - 1/);
    assert.match(categorias, /a\.to === null \? null : a\.to \+ 1/);
    // Y la excepcion es sobre la EDAD, nunca sobre el deporte.
    assert.match(categorias, /if \(disciplinaA && disciplinaB && disciplinaA !== disciplinaB\) return false;/);
  });
});

describe("el permiso que la federacion necesita es aditivo y sin recursion", () => {
  it("no borra ni cambia una sola fila", () => {
    const sinComentarios = migracion
      .split("\n")
      .filter((linea) => !linea.trim().startsWith("--"))
      .join("\n")
      .toLowerCase();
    for (const prohibido of ["drop table", "drop policy", "delete from", "update public", "truncate", "alter column", "rename "]) {
      assert.ok(
        !sinComentarios.includes(prohibido),
        `la migracion contiene "${prohibido.trim()}": tiene que ser solo aditiva`
      );
    }
  });

  it("usa una funcion security definer con search_path vacio, que es lo que evita la recursion", () => {
    /*
     * La politica se evalua sobre `professors` y necesita consultar `professors`: sin la funcion,
     * Postgres corta con "infinite recursion detected in policy for relation".
     */
    assert.match(migracion, /create or replace function app_private\.es_mi_federacion\(padre uuid\)/);
    assert.match(migracion, /security definer/);
    assert.match(migracion, /set search_path = ''/);
    // Y los permisos, como el resto de las funciones privadas: nada para el publico ni para anon.
    assert.match(migracion, /revoke all on function app_private\.es_mi_federacion\(uuid\) from anon;/);
    assert.match(migracion, /grant execute on function app_private\.es_mi_federacion\(uuid\) to authenticated;/);
  });

  it("agrega una politica de lectura y solo lectura", () => {
    assert.match(migracion, /create policy "federations can read their affiliates"/);
    assert.match(migracion, /on public\.professors for select/);
    assert.match(migracion, /using \(app_private\.es_mi_federacion\(parent_id\)\)/);
    assert.ok(!migracion.includes("for all"), "una politica FOR ALL deja escribir: tiene que ser solo select");
    // Idempotente: se puede correr dos veces.
    assert.match(migracion, /if not exists \(\s*select 1\s*from pg_policies/);
  });
});

describe("el CSS nuevo compila y no toca el de siempre", () => {
  it("los comentarios abren y cierran la misma cantidad de veces", () => {
    /* Esta es la regla que nacio de un build muerto: el typecheck y las 900 pruebas en verde, y el
       deploy sin publicar. Vale para toda hoja nueva, no solo para globals.css. */
    const abre = css.match(/\/\*/g)?.length ?? 0;
    const cierra = css.match(/\*\//g)?.length ?? 0;
    assert.equal(abre, cierra, `hay ${abre} comentarios abiertos y ${cierra} cerrados en app/club-ui.css`);
  });

  it("postcss lo parsea igual que en el build", async () => {
    let postcss;
    try {
      postcss = (await import("postcss")).default;
    } catch {
      return;
    }
    assert.doesNotThrow(() => postcss.parse(css), "postcss no puede parsear app/club-ui.css");
  });

  it("no usa selectores por substring, que es lo que dibujo el ovalo gigante", () => {
    /* Los comentarios se vacian primero: esta hoja NOMBRA `[class*="tag"]` para explicar por que no se
       usa, y sin recortarlos la prueba se acusaria a si misma. */
    const sinComentarios = css.replace(/\/\*[\s\S]*?\*\//g, "");
    assert.ok(
      !sinComentarios.includes("[class*="),
      "un selector por substring agarra clases que no se buscaban: el ovalo gigante fue [class*=\"tag\"]"
    );
  });

  it("va en su archivo y no en globals.css", () => {
    const globals = leer("app/globals.css");
    assert.ok(!globals.includes(".equipo-categoria"), "el selector de categoria entro en globals.css");
    assert.ok(!globals.includes(".club-panel"), "el panel del club entro en globals.css");
    // Y las tres pantallas que la usan la importan: sin eso la hoja no llega y sale sin estilos.
    assert.match(leer("app/club/layout.tsx"), /import "\.\.\/club-ui\.css";/);
    assert.match(leer("app/federacion/layout.tsx"), /import "\.\.\/club-ui\.css";/);
    assert.match(leer("app/app/layout.tsx"), /import "\.\.\/club-ui\.css";/);
  });
});

describe("la logica del club es pura y se puede probar", () => {
  it("agrupa por banda y nunca por etiqueta", () => {
    assert.match(equiposDeClub, /export function agruparPorCategoria\(/);
    assert.match(equiposDeClub, /export function agruparPorClub\(/);
    assert.match(equiposDeClub, /export function equiposQueCompitenJuntos\(/);
    // La clave del grupo lleva la banda, el genero y la disciplina: sin la disciplina, la "4ta" de
    // futsal (16/17) y la de futbol 11 (19/20) caerian en el mismo grupo.
    assert.match(equiposDeClub, /return `\$\{desde\}-\$\{hasta\}\|\$\{dato\(equipo\.gender\) \?\? "\*"\}\|\$\{dato\(equipo\.discipline\) \?\? "\*"\}`;/);
    // Y la etiqueta local es cosmetica: se muestra, nunca se compara.
    assert.ok(
      !/claveDeCategoria[\s\S]{0,400}category_label/.test(equiposDeClub),
      "la etiqueta local entro en la clave del grupo: dos clubes que la nombran distinto dejarian de encontrarse"
    );
  });
});
