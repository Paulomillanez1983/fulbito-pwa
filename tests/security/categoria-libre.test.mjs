import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8").replace(/\r\n/g, "\n");

/**
 * Se le pregunta al CODIGO, no a los comentarios.
 *
 * El formulario explica en comentarios por que "Categoria libre" es la opcion que siempre existio sin
 * poder elegirse, y el trigger de la base explica lo mismo del otro lado. Mirar el texto crudo daria un
 * falso positivo: la prueba pasaria por el comentario que describe la opcion aunque el codigo no la
 * ofreciera. Es la misma precaucion de `alta-equipo-cuatro-pasos.test.mjs` y `guardar-sin-recargar.test.mjs`.
 */
const sinComentarios = (texto) => texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const formulario = leer("components/torneo-form.tsx");
const formularioSin = sinComentarios(formulario);
const campos = leer("components/category-fields.tsx");
const camposSin = sinComentarios(campos);
const migracion = leer("supabase/migrations/20260929200000_torneo_de_la_institucion_y_su_categoria.sql");
const altaDeLaApp = leer("components/payment-plan-forms.tsx");

const crear = formularioSin.match(/async function crear\(\)[\s\S]*?\n  \}/)?.[0] ?? "";

/*
 * ---------------------------------------------------------------------------
 * EL PEDIDO DEL DUENO
 * ---------------------------------------------------------------------------
 *
 * "Si un equipo sin categoria puede inscribirse a una copa que si tiene categoria, el torneo deberia
 *  crearse con la opcion de categoria libre o categoria de alguna de las existentes."
 *
 * La respuesta de negocio: la copa puede nacer LIBRE (sin banda de anos) o CON una categoria del catalogo.
 * Y la categoria NO es obligatoria para un equipo: un equipo de amigos sin banda sigue siendo valido y
 * entra a una copa libre.
 */
describe("el alta institucional ofrece 'Categoria libre' y la pone por defecto", () => {
  it("'Categoria libre' es una opcion VISIBLE del formulario, con su texto", () => {
    /* Antes era la ausencia de categoria: el organizador no tenia como enterarse de que existia. */
    assert.match(
      formularioSin,
      /<option value="libre">Categoria libre<\/option>/,
      "el formulario no ofrece 'Categoria libre' como opcion elegible"
    );
    assert.match(
      formularioSin,
      /<strong>Categoria libre<\/strong>: puede jugar cualquier equipo, tenga o no categoria\./,
      "falta el texto que explica que la categoria libre acepta a cualquier equipo, tenga o no categoria"
    );
    /* La opcion por edad tambien esta: es "o categoria de alguna de las existentes". */
    assert.match(
      formularioSin,
      /<option value="categoria">Categoria por edad \(elegir del catalogo\)<\/option>/,
      "falta la opcion de categoria por edad, la otra mitad del pedido"
    );
  });

  it("es la opcion por DEFECTO cuando no hay una categoria real precargada", () => {
    /*
     * La federacion que cruzo una banda precarga `categoriaInicial`; el club que organiza una copa abierta
     * no. Sin categoria real, el modo arranca en libre: el resultado de siempre, ahora con su rotulo.
     */
    assert.match(
      formularioSin,
      /useState<ModoDeCategoria>\(\(\) =>\s*\n?\s*traeBanda\(categoriaInicial\) \? "categoria" : "libre"/,
      "el formulario no arranca en 'Categoria libre' cuando no se eligio una categoria"
    );
    assert.match(formularioSin, /function traeBanda\(categoria: CategoriaElegida\): boolean \{/, "falta la regla de 'categoria real = trae banda'");
  });
});

describe("elegir 'Categoria libre' guarda la copa SIN banda (y no toca la base)", () => {
  it("la copa libre viaja con CERO categoria: la banda va en blanco", () => {
    /* En modo libre, `CATEGORIA_VACIA` es lo unico que se manda: no hay chance de mandar media banda. */
    assert.match(
      formularioSin,
      /const categoriaDeLaCopa: CategoriaElegida = modoDeCategoria === "libre" \? CATEGORIA_VACIA : categoria;/,
      "no se resuelve en un solo lugar lo que se manda: 'libre' podria viajar con un ano pegado"
    );
    /* Y `CATEGORIA_VACIA` es, literalmente, la ausencia de banda. */
    assert.match(
      camposSin,
      /export const CATEGORIA_VACIA: CategoriaElegida = \{\s*ageGroupKey: "",\s*birthYearFrom: null,\s*birthYearTo: null,/,
      "CATEGORIA_VACIA dejo de ser la banda en blanco: 'Categoria libre' mandaria una categoria"
    );
    assert.match(
      crear,
      /birthYearFrom: categoriaDeLaCopa\.birthYearFrom === null \? "" : String\(categoriaDeLaCopa\.birthYearFrom\)/,
      "el envio no manda la banda en blanco cuando la categoria es libre"
    );
    assert.match(
      crear,
      /birthYearTo: categoriaDeLaCopa\.birthYearTo === null \? "" : String\(categoriaDeLaCopa\.birthYearTo\)/,
      "el envio no manda la banda en blanco cuando la categoria es libre"
    );
  });

  it("'Categoria libre' YA funciona por debajo: el trigger no valida nada sin banda (no se toco)", () => {
    /* La migracion no se toca: el trigger acepta una copa sin banda desde el primer dia. */
    assert.match(
      migracion,
      /if la_copa\.id is null\s*\n\s*or \(la_copa\.birth_year_from is null and la_copa\.birth_year_to is null\) then/,
      "se toco el trigger: la copa sin banda tiene que seguir sin validar nada"
    );
  });
});

describe("el camino de una categoria real sigue mandando su banda", () => {
  it("con el modo de edad, el catalogo sigue eligiendo la banda", () => {
    /* El camino que ya existia (federacion que cruza una categoria) no puede haberse roto. */
    assert.match(
      formularioSin,
      /import \{ CATEGORIA_VACIA, CategoryFields, type CategoriaElegida \} from "@\/components\/category-fields";/,
      "se perdio el import de CategoryFields: la federacion no podria elegir la categoria"
    );
    assert.match(
      formularioSin,
      /<CategoryFields onChange=\{setCategoria\} titulo="La categoria de la copa" valor=\{categoria\} \/>/,
      "el modo de categoria por edad no monta el selector del catalogo"
    );
    /* Solo se dibuja cuando el modo NO es libre (si no, no tendria sentido). */
    assert.match(
      formularioSin,
      /modoDeCategoria === "libre" \? \(/,
      "el selector del catalogo no esta detras del modo: se veria con la categoria libre elegida"
    );
  });

  it("la excepcion de un ano solo viaja con una categoria puesta", () => {
    assert.match(
      crear,
      /allowOneYearException: modoDeCategoria === "categoria" && excepcion \? "true" : "false"/,
      "la excepcion de un ano viaja tambien en la copa libre, donde no hay banda que excepcionar"
    );
  });
});

/*
 * ---------------------------------------------------------------------------
 * LA DECISION SOBRE EL ALTA DE LA APP (NO SE TOCO)
 * ---------------------------------------------------------------------------
 *
 * El alta de la app (Torneo Pro, asistente de 4 pasos) NO tiene control de categoria, asi que sus torneos
 * nacen sin banda, o sea LIBRES. Agregarle el control pide tocar el asistente y el cobro a la vez, y la
 * decision de si la categoria es del club/federacion y no de la persona es del dueno. Por eso este pedido
 * se resolvio SOLO en el formulario institucional y esta prueba lo deja anotado.
 */
describe("el alta de la app crea la copa libre, y no se le agrego el control de categoria", () => {
  it("el alta de la app no manda ninguna categoria: su torneo nace libre", () => {
    const envioDeLaApp = altaDeLaApp.match(/body: JSON\.stringify\(\{[\s\S]*?\}\)/)?.[0] ?? "";
    assert.ok(envioDeLaApp, "no se pudo leer el envio del alta de la app");
    for (const campo of ["ageGroupKey", "birthYearFrom", "birthYearTo", "categoryLabel"]) {
      assert.ok(
        !envioDeLaApp.includes(campo),
        `el alta de la app ahora manda ${campo}: era una decision aparte la de ofrecer la categoria ahi`
      );
    }
  });
});

/*
 * ---------------------------------------------------------------------------
 * EL RETROCESO: LA ETIQUETA DE LA COPA NO PUEDE VIAJAR VACIA
 * ---------------------------------------------------------------------------
 *
 * Medido en el telefono del dueno: "Crear una copa" fallaba SIEMPRE con
 *
 *   null value in column "category_label" of relation "tournaments" violates not-null constraint
 *
 * porque el alta mandaba `categoryLabel: ""` en los DOS modos (en "libre" por `CATEGORIA_VACIA`, en "por
 * edad" porque el paso 3 arranca vacio) y `readCategoria` convierte el texto vacio en `null`.
 * `tournaments.category_label` es NOT NULL (migracion 20260626123000, linea 3). El DEFAULT no se aplica
 * cuando el INSERT manda la columna explicita. Estas pruebas fijan que el rotulo que sale del formulario
 * nunca es vacio, en ninguno de los dos modos, y que la copa libre se muestra con su nombre.
 */
describe("la etiqueta de la copa no viaja vacia: 'Categoria libre' es un texto, no un null", () => {
  const helper = leer("lib/tournament-category.ts");
  const helperSin = sinComentarios(helper);

  it("el formulario resuelve el rotulo por un solo lugar y lo manda", () => {
    assert.match(
      helperSin,
      /export const CATEGORIA_LIBRE_LABEL = "Categoria libre";/,
      "no existe el rotulo real de la copa libre"
    );
    /* En modo libre la etiqueta NO es la de CATEGORIA_VACIA (que es ""): es "Categoria libre". */
    assert.match(
      helperSin,
      /if \(modo === "libre"\) return CATEGORIA_LIBRE_LABEL;/,
      "en modo libre la etiqueta no es un texto real: vuelve el null de la columna"
    );
    /* El formulario la calcula una sola vez... */
    assert.match(
      formularioSin,
      /const categoryLabel = etiquetaDeLaCopa\(modoDeCategoria, categoriaDeLaCopa\);/,
      "el formulario no resuelve la etiqueta con `etiquetaDeLaCopa`"
    );
    /* ...y la manda TAL CUAL (no la vieja `categoriaDeLaCopa.categoryLabel`, que en libre es ""). */
    assert.match(crear, /\n\s*categoryLabel,/, "el alta no manda el rotulo resuelto");
    assert.ok(
      !crear.includes("categoryLabel: categoriaDeLaCopa.categoryLabel"),
      "el alta volvio a mandar la etiqueta cruda (vacia en modo libre): es el null que rompe la columna"
    );
  });

  it("el modo por edad manda su banda Y su etiqueta (nunca una sola)", () => {
    /* La banda sigue viajando como siempre... */
    assert.match(crear, /birthYearFrom: categoriaDeLaCopa\.birthYearFrom === null \? "" : String\(categoriaDeLaCopa\.birthYearFrom\)/);
    assert.match(crear, /birthYearTo: categoriaDeLaCopa\.birthYearTo === null \? "" : String\(categoriaDeLaCopa\.birthYearTo\)/);
    /* ...y la etiqueta de edad cae al catalogo (o a la banda en palabras) si el club no la escribio. */
    assert.match(
      helperSin,
      /const delCatalogo = categoria\.ageGroupKey \? categoryByKey\(categoria\.ageGroupKey\)\?\.label \?\? "" : "";/,
      "el modo por edad no tiene de donde sacar el nombre si el club no escribio la etiqueta"
    );
    assert.match(
      helperSin,
      /return delCatalogo \|\| bandaEnPalabras\(categoria\) \|\| CATEGORIA_LIBRE_LABEL;/,
      "el modo por edad podria terminar con la etiqueta vacia"
    );
  });

  it("la columna del torneo es NOT NULL y la API normaliza el vacio a null", () => {
    const migracionEtiqueta = leer("supabase/migrations/20260626123000_add_competition_portal_sponsor_ops.sql");
    assert.match(
      migracionEtiqueta,
      /add column if not exists category_label text not null default 'Libre',/,
      "la columna dejo de ser NOT NULL: la prueba perdio su razon de ser"
    );
    const rutaTorneos = leer("app/api/tournaments/route.ts");
    assert.match(
      rutaTorneos,
      /category_label: campos\.category_label \?\? null,/,
      "la API dejo de leer/normalizar el campo de la categoria del torneo"
    );
  });

  it("una copa de club libre se muestra con su rotulo, no 'sin categoria'", () => {
    const paginaClub = leer("app/club/page.tsx");
    assert.match(
      paginaClub,
      /: \(fila\.category_label \?\? ""\)\.trim\(\) \|\| null,/,
      "la lista del club deja en null la categoria de una copa libre: se leeria 'sin categoria'"
    );
  });
});
