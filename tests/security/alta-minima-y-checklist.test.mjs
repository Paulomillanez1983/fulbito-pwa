import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8").replace(/\r\n/g, "\n");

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
describe("el alta arranca por las PUERTAS, y la ficha nace completa", () => {
  it("el TIPO es la primera pregunta, antes que el nombre", () => {
    /*
     * Antes el tipo vivia en el paso 2 y las dos primeras pantallas hablaban de profesores: la
     * tarjeta decia "Anotate como profesor" y el campo pedia "Nombre y apellido del profesor". Un
     * club pasaba dos pantallas siendo tratado de profesor antes de poder decir que era un club.
     *
     * EL 14/10/2026 LAS PUERTAS CAMBIARON DE FORMA, Y ESTA PRUEBA CAMBIO CON ELLAS. Dejaron de ser
     * cuatro palabras sueltas y pasaron a ser cuatro botones con icono, color y bajada (ver
     * `KIND_DOOR_CARA` en la pantalla). Lo que se custodia NO es el dibujo —un dibujo cambia— sino
     * que sigan siendo esas cuatro, que salgan del vocabulario compartido y que el toque siga
     * eligiendo el tipo. Un `assert` clavado en el markup viejo no protege nada: solo obliga a
     * borrarlo cuando la pantalla mejora, que es lo contrario de una prueba util.
     */
    assert.match(pantalla, /const KIND_DOORS = \["institucion", "federacion", "profe", "escuela"\] as const;/);
    assert.match(pantalla, /className="professor-doors/);
    assert.match(pantalla, /KIND_DOORS\.map\(\(puerta\) => \{/);
    assert.match(pantalla, /onClick=\{\(\) => setKind\(puerta\)\}/);
    /* Y que las cuatro se lean como una eleccion y no como una lista: cada una con su cara. */
    assert.match(pantalla, /KIND_DOOR_CARA\[puerta\]/, "las puertas volvieron a ser cuatro palabras sin cara");
    assert.match(
      pantalla,
      /professorKindDoorBajada\[puerta\]/,
      "las puertas perdieron la bajada: el que no sabe cual de las cuatro es la suya volvio a quedar sin respuesta"
    );
  });

  it("el alta no convive con el directorio: mientras se carga la ficha no se ofrece buscar", () => {
    /*
     * LO REPORTO EL DUENO CON UNA CAPTURA, el 14/10/2026: el alta abierta arriba —las cuatro
     * puertas, el "Siguiente"— y en la MISMA pantalla, abajo, el buscador "Buscar por nombre o
     * barrio" con los filtros y las 23 fichas del directorio. Dos pantallas pegadas sin nada que
     * las separe.
     *
     * Y no es solo desorden: se estorban. El que esta escribiendo su ficha no esta buscando a otro,
     * y ponerle delante la lista de los que ya estan anotados es ofrecerle irse justo cuando empezo.
     *
     * SE CUSTODIA COMO CONDICION, NO COMO AUSENCIA. El buscador TIENE que seguir existiendo: lo que
     * no puede es dibujarse con el alta abierta. Por eso la prueba pide la misma condicion que ya
     * escondia el mapa (`showForm ? null`), en vez de pedir que la cadena no aparezca —que seria
     * pedir que se borre la pantalla en vez de que se esconda—.
     */
    assert.match(
      pantalla,
      /showForm \? null : \(\s*<section className="professors-directory"/,
      "el directorio volvio a dibujarse debajo del alta: dos pantallas pegadas otra vez"
    );
    assert.match(
      pantalla,
      /className="professors-directory"/,
      "desaparecio el directorio: al cerrar el alta no habria nada que mostrar"
    );
  });

  it("LIGA no es una puerta: es algo que cualquiera de los cuatro puede CREAR", () => {
    /*
     * Una liga no es una forma de SER. Un profe arma una liga, un club arma una liga, una escuela y
     * una federacion tambien: es el mismo eje que "torneo". Pero el tipo NO se borro del modelo: las
     * fichas que ya existen siguen ahi y el directorio las sigue filtrando con `professorKindDoors`.
     */
    assert.doesNotMatch(
      pantalla,
      /const KIND_DOORS = \[[^\]]*"liga"/,
      "liga volvio a la lista de puertas: no es una forma de ser, es algo que se crea"
    );
    assert.match(pantalla, /professorKindDoors/, "se borro el vocabulario del directorio que si tiene liga");
  });

  it("la ficha se crea COMPLETA: no hay atajo para crearla a medias", () => {
    /*
     * Decision del dueno (14/10/2026): nombre, foto, WhatsApp y disciplina, y no antes. Revierte a
     * proposito el "crear con el nombre solo" de la manana del mismo dia.
     *
     * LA UBICACION QUEDA AFUERA, Y ESTA ESCRITO ARRIBA DE `formReady` EN LA PANTALLA: exigirla
     * revierte una decision que `professor-location.test.mjs` cuida aparte. Si algun dia entra, se
     * cambian las dos cosas juntas y a proposito.
     */
    assert.match(
      pantalla,
      /const formReady = Boolean\(\s*\n\s*kind && name\.trim\(\) && \(photo \|\| photoUrl\) && phoneNational\.trim\(\) && disciplines\.length\s*\n\s*\);/
    );
    assert.doesNotMatch(pantalla, /professor-flow__now/, "volvio el atajo de crear antes de terminar los pasos");
    assert.doesNotMatch(pantalla, /"Crear ahora"/);
  });

  it("las puertas se destraban eligiendo el tipo, y el tipo NO viene puesto", () => {
    /* Con "profe" por defecto, quien no eligiera terminaba con una ficha de profe por apurado. */
    assert.match(pantalla, /const identityReady = Boolean\(kind\);/);
    assert.match(pantalla, /const \[kind, setKind\] = useState\(""\);/);
    assert.doesNotMatch(pantalla, /const \[kind, setKind\] = useState\("profe"\);/);
  });

  it("el campo del nombre cambia segun quien sos", () => {
    /* Esto es lo que compra preguntar el tipo primero: el campo puede hablar en su idioma. */
    assert.match(pantalla, /placeholder=\{NAME_PLACEHOLDER\[kind\] \?\? "Nombre"\}/);
    assert.match(pantalla, /institucion: "Nombre del club"/);
    assert.match(pantalla, /profe: "Nombre y apellido"/);
  });

  it("la presentacion tiene su limite a la vista: 200 caracteres", () => {
    assert.match(pantalla, /maxLength=\{200\}/);
    assert.match(pantalla, /hasta 200 caracteres/);
  });

  it("la disciplina hace falta para los CUATRO, y el flag solo cambia el TEXTO del aviso", () => {
    /*
     * `disciplinaObligatoria` se llama asi desde que la disciplina se le pedia solo al profe. Hoy
     * `formReady` la pide para los cuatro tipos, asi que el nombre quedo corto: lo unico que hace es
     * elegir el texto del aviso. Esta prueba esta para que nadie lo lea como si todavia decidiera si
     * la disciplina hace falta — que es exactamente el error que tenia el comentario viejo.
     */
    assert.match(pantalla, /const disciplinaObligatoria = kind === "profe";/);
    assert.match(
      pantalla,
      /&& phoneNational\.trim\(\) && disciplines\.length/,
      "formReady dejo de pedir la disciplina: el aviso diria una cosa y la regla otra"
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
