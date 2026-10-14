import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8");

/**
 * Se le pregunta al CODIGO, no a los comentarios.
 *
 * Este archivo explica en comentarios por que el minimo bajo a un solo dato y por que la ficha se
 * guarda en vez de volver a crearse. Mirar el texto crudo daria un falso positivo: la prueba
 * pasaria por el comentario que describe la regla aunque el codigo hubiera vuelto atras. Es la
 * misma precaucion de `categoria-libre.test.mjs` y `guardar-sin-recargar.test.mjs`.
 */
const sinComentarios = (texto) => texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const pantalla = sinComentarios(leer("components/professors-screen.tsx"));
const completitud = sinComentarios(leer("lib/ficha-completitud.ts"));
const tabla = leer("supabase/migrations/20260918120002_add_professors_actor.sql");
const unicidad = leer("supabase/migrations/20260924120000_professors_una_por_tipo.sql");

/*
 * ---------------------------------------------------------------------------
 * EL PEDIDO DEL DUENO
 * ---------------------------------------------------------------------------
 *
 * "No queremos formularios extensos y largos. Queremos una tecnologia nueva: rapida, satisfactoria,
 *  confortable. Para todas las creaciones —torneo, liga, jugador, club, usuario."
 *
 * Y la decision de producto: la ficha NACE con el minimo y se completa con una lista. La sensacion
 * de rapidez no la da la latencia de la API, la da cuantas preguntas se hacen antes de que exista
 * la primera fila.
 */
describe("el alta de la ficha pide el MINIMO y no un formulario", () => {
  it("el minimo es el NOMBRE: el barrio, el WhatsApp y la foto se completan despues", () => {
    assert.match(
      pantalla,
      /const formReady = Boolean\(name\.trim\(\)\) && \(!disciplinaObligatoria \|\| disciplines\.length > 0\);/,
      "el minimo de la ficha dejo de ser el nombre"
    );
    assert.match(
      pantalla,
      /const identityReady = Boolean\(name\.trim\(\)\);/,
      "el primer paso volvio a exigir mas que el nombre"
    );
    /* La forma vieja, con sus tres condiciones, no puede volver por la puerta de atras. */
    assert.doesNotMatch(
      pantalla,
      /const formReady = [^;]*neighborhood\.trim\(\)[^;]*phoneNational\.trim\(\)/,
      "el alta volvio a exigir barrio y WhatsApp para que la ficha exista"
    );
  });

  it("la disciplina se le pide al PROFE y a nadie mas", () => {
    /*
     * Un profe ensena algo: sin disciplina su ficha no dice para que sirve. Un club existe antes de
     * haber decidido que ofrece, y obligarlo a elegir para poder crearse era pedirle un dato que
     * todavia no tiene.
     */
    assert.match(
      pantalla,
      /const disciplinaObligatoria = kind === "profe";/,
      "desaparecio la regla que distingue al profe del club"
    );
  });

  it("la disciplina arranca VACIA: no se le inventa un 'futbol' a la ficha", () => {
    /*
     * Venia premarcada. Un club creado sin pasar por ese paso quedaba afirmando que da futbol, un
     * dato que nadie eligio. Una ficha sin disciplina dice la verdad: todavia no lo dijo.
     */
    assert.match(pantalla, /const \[disciplines, setDisciplines\] = useState<string\[\]>\(\[\]\);/);
    assert.doesNotMatch(
      pantalla,
      /useState<string\[\]>\(\["futbol"\]\)/,
      "la disciplina volvio a venir premarcada: la ficha afirmaria un dato que el usuario no eligio"
    );
  });

  it("la ubicacion no entra en el minimo (sigue siendo opcional)", () => {
    /* La regla que ya custodiaba `professor-location.test.mjs`: el permiso de ubicacion no frena el alta. */
    assert.doesNotMatch(pantalla, /const formReady = [^;]*coordinates/);
    assert.doesNotMatch(pantalla, /const identityReady = [^;]*coordinates/);
  });
});

/*
 * ---------------------------------------------------------------------------
 * POR QUE ESTO NO NECESITO NINGUNA MIGRACION
 * ---------------------------------------------------------------------------
 *
 * Parece que "crear con el minimo" tuviera que ablandar la base, y no: la tabla ya soportaba nacer
 * incompleta desde el primer dia. Estas pruebas fijan ESE motivo, porque el dia que alguien cambie
 * un default por un NOT NULL sin default, el alta minima deja de funcionar y el error va a aparecer
 * en el telefono del usuario y no aca.
 */
describe("la tabla ya soporta una ficha incompleta, y por eso no hubo migracion", () => {
  it("el barrio tiene default, y el default es el marcador que el checklist sabe leer", () => {
    assert.match(
      tabla,
      /neighborhood text not null default 'Barrio a confirmar',/,
      "el barrio dejo de tener default: el alta minima no podria crear la ficha"
    );
    /*
     * La MISMA cadena escrita en dos lugares. Si una cambia, el checklist deja de reconocer el
     * marcador y da por completo un barrio que no existe — en silencio, que es lo peor.
     */
    assert.match(
      completitud,
      /export const BARRIO_A_CONFIRMAR = "Barrio a confirmar";/,
      "el marcador del checklist y el default de la tabla dejaron de coincidir"
    );
  });

  it("las disciplinas son una lista que puede venir vacia, y el telefono es opcional", () => {
    assert.match(
      tabla,
      /disciplines text\[\] not null default array\['futbol'\]::text\[\],/,
      "la columna de disciplinas dejo de aceptar la lista vacia"
    );
    assert.match(tabla, /\n  phone text,/, "el telefono dejo de ser opcional: la ficha no podria nacer sin WhatsApp");
    /* Lo unico que la base NO deja nulo es el nombre, que es exactamente el minimo elegido. */
    assert.match(tabla, /\n  name text not null,/, "el nombre dejo de ser obligatorio");
  });

  it("el barrio vacio se guarda con el marcador, no en blanco", () => {
    /*
     * Mandar la cadena vacia dejaria la ficha con un barrio en blanco: no se lee como "falta", se
     * lee como un dato roto. El marcador dice lo que sabemos.
     */
    assert.match(
      pantalla,
      /neighborhood: neighborhood\.trim\(\) \|\| BARRIO_A_CONFIRMAR,/,
      "el alta manda el barrio en blanco: la ficha queda con un dato roto en vez de un pendiente"
    );
  });
});

/*
 * ---------------------------------------------------------------------------
 * EL CHECKLIST: UNA SOLA CUENTA, Y CADA FILA REABRE UNA PREGUNTA
 * ---------------------------------------------------------------------------
 */
describe("despues de crear, la pantalla es una lista de lo que falta", () => {
  it("la cuenta la hace el modulo compartido y no el formulario", () => {
    /* Una sola pantalla para las ocho entidades pide una sola cuenta; escrita en el JSX se duplica. */
    assert.match(
      pantalla,
      /import \{ BARRIO_A_CONFIRMAR, faltantesDeFicha, resumenDeFicha \} from "@\/lib\/ficha-completitud";/,
      "el alta no usa la cuenta compartida de lo que falta"
    );
    assert.match(pantalla, /const pendientes = faltantesDeFicha\(\{/);
    assert.match(pantalla, /const resumen = resumenDeFicha\(pendientes\);/);
    assert.match(pantalla, /className="ficha-checklist"/, "no se dibuja el checklist despues de crear");
  });

  it("cada fila abre UN paso del alta, y no un formulario entero", () => {
    assert.match(pantalla, /setStep\(pendiente\.paso\);/);
    assert.match(pantalla, /setDone\(false\);/);
  });

  it("el pendiente lleva su motivo: una orden sin explicacion es el 'no entiendo'", () => {
    assert.match(completitud, /motivo: "Es lo que se lee al lado del nombre/);
    assert.match(pantalla, /<small>\{pendiente\.motivo\}<\/small>/);
  });

  it("el Instagram NO es un pendiente: una lista que no se puede terminar deja de ser una guia", () => {
    assert.doesNotMatch(completitud, /instagram/i, "el checklist empezo a pedir el Instagram: la ficha nunca llegaria a completa");
  });
});

/*
 * ---------------------------------------------------------------------------
 * LA OTRA MITAD: GUARDAR NO PUEDE CREAR OTRA FICHA
 * ---------------------------------------------------------------------------
 *
 * La restriccion `professors_una_por_tipo` es real y esta en la base. Sin el id guardado, el que
 * completa un pendiente manda un insert, choca con la restriccion, y lee "ya tenes una ficha
 * publicada" DESPUES de haber hecho exactamente lo que la pantalla le pidio.
 */
describe("el checklist guarda sobre la ficha creada en vez de crear otra", () => {
  it("se guarda el id que devuelve el insert", () => {
    assert.match(pantalla, /\.select\("id"\)\s*\n\s*\.single\(\);/);
    assert.match(pantalla, /setFichaId\(creada\?\.id \?\? null\);/);
  });

  it("con id, el envio ACTUALIZA; sin id, CREA", () => {
    assert.match(pantalla, /if \(fichaId\) \{/);
    assert.match(
      pantalla,
      /await supabase\.from\("professors"\)\.update\(campos\)\.eq\("id", fichaId\);/,
      "guardar un pendiente volvio a insertar: choca con la restriccion de una ficha por tipo"
    );
  });

  it("las dos mitades mandan las MISMAS columnas: la ficha no se guarda distinto segun por donde se entre", () => {
    assert.match(pantalla, /const campos = \{/);
    assert.match(pantalla, /owner_id: userId,\s*\n\s*slug: `\$\{slugify\(name\.trim\(\)\)\}-\$\{Date\.now\(\)\.toString\(36\)\}`,\s*\n\s*status: "pending_pro",\s*\n\s*\.\.\.campos/);
  });

  it("la ficha sigue naciendo 'pending_pro': la creacion no toca el estado que define Fulbito", () => {
    assert.match(pantalla, /status: "pending_pro"/);
  });

  it("la restriccion que obliga a actualizar sigue existiendo en la base", () => {
    /* Si alguien la borra, esta prueba avisa: es la que hace que 'guardar' no pueda crear otra. */
    assert.match(
      unicidad,
      /create unique index if not exists professors_una_por_tipo\s*\n\s*on public\.professors \(owner_id, kind\)/,
      "desaparecio la restriccion de una ficha por tipo"
    );
  });
});
