import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8").replace(/\r\n/g, "\n");

const RUTA_CARGA = "supabase/seed/2026-09-29_replica_federacion_cordobesa.sql";
const RUTA_PRUEBAS = "supabase/seed/2026-09-29_replica_federacion_cordobesa_pruebas.sql";

const carga = leer(RUTA_CARGA);
const pruebas = leer(RUTA_PRUEBAS);
const paginaFederacion = leer("app/federacion/page.tsx");
const panelFederacion = leer("components/federation-panel.tsx");

/**
 * LA REPLICA DE LA FEDERACION CORDOBESA DE FUTBOL, Y EL DEFECTO QUE DEJO A LA VISTA.
 *
 * El campeonato que se replica —el Provincial de Selecciones de Ligas Sub 13 y Sub 15, del 29/09 al
 * 04/10/2026— no lo juegan los clubes: lo juegan las SELECCIONES DE LAS LIGAS. Cada una es un
 * equipo de `teams` cuyo `organization_id` es la liga.
 *
 * Con eso a la vista quedo un defecto real del panel: la pantalla armaba el nodo de una liga con
 * `hijosDelNodo.length ? [] : equiposPorClub.get(...)`, o sea que una liga que ADEMAS tiene clubes
 * afiliados perdia sus equipos propios. La seleccion desaparecia de su ficha y —lo caro— no entraba
 * en el cruce por categoria, asi que la copa se armaba con un equipo menos del que despues se
 * inscribia.
 *
 * Nada de esto es un cambio de esquema: son datos y una pantalla. Las pruebas lo fijan.
 */
describe("la replica de la Federacion Cordobesa de Futbol", () => {
  it("los dos archivos de la replica existen", () => {
    assert.ok(existsSync(join(root, RUTA_CARGA)), `falta ${RUTA_CARGA}`);
    assert.ok(existsSync(join(root, RUTA_PRUEBAS)), `falta ${RUTA_PRUEBAS}`);
  });

  it("la federacion queda con sus 18 ligas afiliadas, ni una inventada de mas", () => {
    const ligas = carga.match(/^\s*'Liga [^']*\|/gm) ?? [];
    assert.equal(ligas.length, 18, "la FCF publica 18 ligas afiliadas");

    // Y no puede haber dos ligas con el mismo slug: `professors.slug` es unico y el script se
    // apoya en eso para ser idempotente.
    const slugs = [...carga.matchAll(/^\s*'Liga [^|]*\|([a-z0-9-]+)\|/gm)].map((m) => m[1]);
    assert.equal(new Set(slugs).size, 18, "hay slugs de liga repetidos");
  });

  it("el Provincial lo juegan 16 de las 18: las cuatro zonas de cuatro", () => {
    const zonas = [...carga.matchAll(/^\s*'(Zona \d)\|(\d)\|([a-z0-9-]+)'/gm)];
    assert.equal(zonas.length, 16, "el sorteo del 7/9/2026 armo cuatro zonas de cuatro");

    for (const zona of ["Zona 1", "Zona 2", "Zona 3", "Zona 4"]) {
      assert.equal(
        zonas.filter((fila) => fila[1] === zona).length,
        4,
        `${zona} no tiene cuatro selecciones`
      );
    }

    // Cada zona nombra ligas que existen, y el orden dentro de la zona es 1..4 sin repetir.
    const slugsDeLigas = new Set(
      [...carga.matchAll(/^\s*'Liga [^|]*\|([a-z0-9-]+)\|/gm)].map((m) => m[1])
    );
    for (const zona of ["Zona 1", "Zona 2", "Zona 3", "Zona 4"]) {
      const filas = zonas.filter((fila) => fila[1] === zona);
      assert.deepEqual(
        filas.map((fila) => Number(fila[2])).sort(),
        [1, 2, 3, 4],
        `${zona} no tiene los ordenes 1 a 4`
      );
      for (const fila of filas) {
        assert.ok(slugsDeLigas.has(fila[3]), `${zona} nombra una liga que no existe: ${fila[3]}`);
      }
    }

    /*
     * Y las dos que NO juegan: son las unicas ausencias que la FCF informo, y tienen que quedar
     * afuera del sorteo. Si alguna entrara a una zona, el torneo tendria 17 equipos.
     */
    const juegan = new Set(zonas.map((fila) => fila[3]));
    const noJuegan = [...slugsDeLigas].filter((slug) => !juegan.has(slug)).sort();
    assert.deepEqual(noJuegan, ["liga-de-futbol-de-punilla", "liga-regional-de-futbol-general-roca"]);
  });

  it("las copas son el modelo real: copa con zonas, 16 equipos, y la banda de cada categoria", () => {
    assert.match(carga, /'copa_con_zonas'/);
    assert.match(carga, /'world_cup', 'active', '11v11', 16,/);
    // La banda sale del catalogo (`lib/categories.ts`): Sub 13 son 2013-2014 y Sub 15 son 2011-2012.
    assert.match(carga, /\('Sub 13', '13', 'juvenil-sub-13', 2013, 2014\)/);
    assert.match(carga, /\('Sub 15', '15', 'juvenil-sub-15', 2011, 2012\)/);
    // Y el arranque es el del campeonato real.
    assert.match(carga, /date '2026-09-29'/);
    assert.match(carga, /date '2026-10-04'/);
    // Las dos copas, con el slug que despues se usa para buscarlas.
    assert.ok(carga.includes("provincial-selecciones-sub-13-2026"));
    assert.ok(carga.includes("provincial-selecciones-sub-15-2026"));
    assert.match(carga, /'provincial-selecciones-' \|\| v_sigla \|\| '-2026'/);
  });

  it("una liga tiene equipo propio: la seleccion", () => {
    // El equipo de la seleccion cuelga de la LIGA, no de un club.
    assert.match(carga, /'seleccion-' \|\| v_cat_clave \|\| '-' \|\| v_slug/);
    assert.match(carga, /select id into v_liga_id from public\.professors where slug = v_slug;/);
    assert.match(carga, /Las 36 selecciones: dos por liga, Sub 13 y Sub 15/);
    assert.match(carga, /Esperaba 36 selecciones \(18 ligas x 2 categorias\)/);
  });

  it("es una carga de datos y no una migracion: no toca el esquema", () => {
    /*
     * Dos razones, y la segunda es de operacion: cualquier DDL frena el SQL Editor de Supabase
     * detras de un modal ("destructive operations / creates tables without enabling RLS") que hay
     * que confirmar a mano. Los datos no necesitan eso.
     */
    for (const prohibido of [
      /\bcreate\s+(or\s+replace\s+)?(table|index|type|function|policy|trigger|schema)\b/i,
      /\balter\s+table\b/i,
      /\bdrop\s+(table|index|type|policy|trigger)\b/i,
      /\btruncate\b/i,
      /\badd\s+column\b/i
    ]) {
      assert.ok(!prohibido.test(carga), `la carga toca el esquema: ${prohibido}`);
    }
  });

  it("es idempotente: cada insert de la carga sabe que hacer si la fila ya esta", () => {
    /*
     * Solo los de la CARGA. Los dos inserts de las pruebas negativas —mas abajo, adentro de bloques
     * `begin ... exception`— van a proposito SIN `on conflict`: tienen que chocar con el trigger y
     * fallar, que es la unica forma de probar que el trigger esta.
     */
    const cargaHastaLasPruebas = carga.slice(0, carga.indexOf("-- PRUEBA 1"));
    const inserts = [...cargaHastaLasPruebas.matchAll(/insert into public\.[a-z_]+/g)];
    assert.equal(inserts.length, 6, `esperaba 6 inserts de carga y hay ${inserts.length}`);
    for (let i = 0; i < inserts.length; i++) {
      const desde = inserts[i].index;
      const hasta = i + 1 < inserts.length ? inserts[i + 1].index : cargaHastaLasPruebas.length;
      assert.match(
        cargaHastaLasPruebas.slice(desde, hasta),
        /on conflict/,
        `el ${inserts[i][0]} no tiene on conflict: correrlo dos veces duplicaria`
      );
    }
  });

  it("las pruebas negativas insertan SIN on conflict: tienen que fallar de verdad", () => {
    const bloque = carga.slice(carga.indexOf("-- PRUEBA 1"));
    assert.equal((bloque.match(/insert into public\.tournament_teams/g) ?? []).length, 2);
    assert.ok(
      !/on conflict/.test(bloque),
      "un on conflict en una prueba negativa la volveria un update silencioso y no probaria nada"
    );
  });

  it("no se apoya en un id escrito a mano: reconoce la federacion por slug", () => {
    assert.match(carga, /p\.slug in \('federacion-de-futbol-del-centro-de-cordoba', 'federacion-cordobesa-de-futbol'\)/);
    // Y si no la encuentra, corta con un mensaje que dice que correr para averiguarlo.
    assert.match(carga, /No encontre la federacion de la cuenta del telefono/);
    assert.match(carga, /select id,name,slug,kind,owner_id from public\.professors where kind = ''federacion'';/);
  });
});

describe("las dos pruebas negativas: lo que la base TIENE que rechazar", () => {
  it("el veredicto se lee en una grilla, no en un NOTICE", () => {
    /*
     * Medido: el SQL Editor de Supabase no dibuja los NOTICE. Un veredicto que no se ve no prueba
     * nada, asi que las dos pruebas atrapan el error con `exception when others` y guardan el
     * resultado con `set_config`, y la ultima consulta lo lee con `current_setting`.
     */
    assert.equal((carga.match(/exception when others/g) ?? []).length, 2);
    assert.match(carga, /perform set_config\('replica\.prueba1', 'OK: ' \|\| sqlerrm \|\| ' \[' \|\| sqlstate \|\| '\]', false\);/);
    assert.match(carga, /perform set_config\('replica\.prueba2', 'OK: ' \|\| sqlerrm \|\| ' \[' \|\| sqlstate \|\| '\]', false\);/);
    assert.match(carga, /select 'PRUEBA categoria', current_setting\('replica\.prueba1', true\)/);
    assert.match(carga, /select 'PRUEBA cupo', current_setting\('replica\.prueba2', true\)/);
  });

  it("cada prueba ataca la regla que dice atacar", () => {
    // Prueba 1: categoria. Un Sub 15 (2011-2012) en la copa Sub 13 (2013-2014).
    const bloque1 = carga.slice(carga.indexOf("-- PRUEBA 1"), carga.indexOf("-- PRUEBA 2"));
    assert.match(bloque1, /liga-cordobesa-de-futbol/);
    assert.match(bloque1, /age_group_key = 'juvenil-sub-15'/);
    assert.match(bloque1, /values \(v_t13, v_prueba\)/);

    // Prueba 2: cupo. La 17ma, y es una seleccion real: Punilla no juega el Provincial.
    const bloque2 = carga.slice(carga.indexOf("-- PRUEBA 2"));
    assert.match(bloque2, /liga-de-futbol-de-punilla/);
    assert.match(bloque2, /age_group_key = 'juvenil-sub-13'/);
    assert.match(bloque2, /values \(v_t13, v_prueba\)/);

    // Y ninguna de las dos va ANTES de que el cupo este lleno: se corren despues de inscribir 16.
    assert.ok(
      carga.indexOf("-- PRUEBA 1") > carga.indexOf("count(*) into v_anotados13"),
      "la prueba de cupo se correria sin la copa llena"
    );
  });

  it("afuera del script van crudas, una por una, porque el error es la prueba", () => {
    // Dos statements, cada uno de una sola fila.
    const statements = pruebas.split(";").filter((t) => /insert into public\.tournament_teams/.test(t));
    assert.equal(statements.length, 2, "tienen que ser dos statements");
    for (const statement of statements) {
      assert.match(statement, /join public\.teams s on true/);
      assert.match(statement, /join public\.professors l on l\.id = s\.organization_id/);
      assert.match(statement, /t\.slug = 'provincial-selecciones-sub-13-2026'/);
    }
    // Una es por categoria (Sub 15 contra copa Sub 13) y la otra por cupo (Punilla, que no juega).
    assert.match(pruebas, /l\.slug = 'liga-cordobesa-de-futbol'\s*\n\s*and s\.age_group_key = 'juvenil-sub-15';/);
    assert.match(pruebas, /l\.slug = 'liga-de-futbol-de-punilla'\s*\n\s*and s\.age_group_key = 'juvenil-sub-13';/);
    // Y dice que las dos tienen que fallar, para que nadie lea un "Success" como una buena noticia.
    assert.match(pruebas, /LAS DOS TIENEN QUE FALLAR/);
  });
});

describe("el defecto que la replica dejo a la vista, arreglado", () => {
  it("la pantalla ya no descarta los equipos propios de una liga", () => {
    assert.match(paginaFederacion, /equipos: equiposPorClub\.get\(ficha\.id\) \?\? \[\]/);
    // La ASIGNACION ya no puede depender de si la ficha tiene hijos. (El comentario de al lado si
    // puede nombrar la regla vieja: la cita para explicar por que se fue.)
    assert.ok(
      !/equipos:\s*hijosDelNodo/.test(paginaFederacion),
      "volvio la regla que escondia la seleccion de una liga con clubes"
    );
    // El motivo tiene que estar escrito, que es lo que evita que vuelva.
    assert.match(paginaFederacion, /LOS EQUIPOS PROPIOS DE LA FICHA, SIEMPRE/);
  });

  it("la consulta de equipos incluye a las LIGAS, no solo a los clubes", () => {
    /*
     * La otra mitad del mismo defecto, y la que costo una vuelta mas: arreglar el armado del nodo no
     * alcanza si la consulta de `teams` nunca pide los equipos de una liga. Las 18 ligas de la FCF
     * quedaban en "Sin equipos cargados" y el cruce armaba 2 equipos en vez de 36.
     */
    assert.match(paginaFederacion, /const fichasConEquipos = \[\.\.\.ligas, \.\.\.clubesDirectos, \.\.\.clubesDeLigas\];/);
    assert.match(paginaFederacion, /\.in\("organization_id", fichasConEquipos\.map\(\(ficha\) => ficha\.id\)\)/);
    assert.ok(
      !/\.in\("organization_id", clubes\.map/.test(paginaFederacion),
      "la consulta de equipos volvio a dejar afuera a las ligas"
    );
  });

  it("el panel dibuja las dos cosas: los clubes de la liga y sus equipos propios", () => {
    assert.match(panelFederacion, /Una liga tiene los suyos: la seleccion/);
    assert.match(panelFederacion, /\{afiliado\.equipos\.length \? \(/);
    // Los dos bloques se dibujan por separado y ninguno tapa al otro.
    assert.match(panelFederacion, /\{afiliado\.hijos\.length \? \([\s\S]*?\n\s*\) : null\}/);
    assert.match(
      panelFederacion,
      /\.filter\(Boolean\)\s*\n\s*\.join\(" · "\) \|\| "Sin equipos cargados"/
    );
  });

  it("nada de esto entro en la pantalla que esta contra el tope de peso", () => {
    assert.ok(statSync(join(root, "components/arena-experience.tsx")).size < 270000);
  });
});

/**
 * LO QUE LA REPLICA ROMPIO AL MIRARLA EN EL CELULAR.
 *
 * Los dos defectos de abajo no los encontro la lectura del codigo: los encontro abrir la pantalla
 * del torneo con 16 equipos de verdad. Son de la pagina publica del torneo (`/t/[slug]`), que no
 * tiene nada que ver con la federacion, y quedan fijados aca para que no vuelvan.
 *
 *   1) LA FECHA. `starts_on` es una columna `date`, no un instante. `new Date("2026-09-29")` la lee
 *      como medianoche UTC y, formateada en Buenos Aires, cae el dia anterior: el torneo que
 *      arrancaba el 29 se anunciaba el 28. Le pasaba a todos los torneos de la app.
 *
 *   2) EL ANCHO. Medido en el celular: 779 px de pagina sobre una pantalla de 384, el doble, con el
 *      texto cortado a la derecha y 73 elementos fuera de la pantalla. La cadena empieza en el ancho
 *      minimo de la tabla de posiciones (ocho columnas, 760 px) y termina en el navegador agrandando
 *      la pantalla para que entre.
 */
describe("los defectos que la replica dejo a la vista en la pagina del torneo", () => {
  const paginaTorneo = leer("app/t/[slug]/page.tsx");
  const cssTorneo = leer("app/t/[slug]/torneo-vivo.css");

  it("una fecha sin hora se lee como el dia que dice, no como el anterior", () => {
    assert.match(paginaTorneo, /const SOLO_FECHA = \/\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$\//);
    assert.match(paginaTorneo, /new Date\(SOLO_FECHA\.test\(limpio\) \? `\$\{limpio\}T12:00:00-03:00` : limpio\)/);
    // Y la explicacion tiene que estar, que es lo que evita que alguien la "simplifique" de nuevo.
    assert.match(paginaTorneo, /UNA FECHA SIN HORA NO ES UN INSTANTE/);
    // El instante real de un comunicado no se toca: sigue formateandose tal cual.
    assert.match(paginaTorneo, /formatDate\(featuredPost\.published_at \|\| featuredPost\.created_at\)/);
  });

  it("la tabla de posiciones no puede ensanchar la pantalla", () => {
    // Las tres reglas, y la primera es la que hace posible las otras dos.
    assert.match(cssTorneo, /\.tv-seccion > \* \{\s*\n\s*min-width: 0;/);
    assert.match(cssTorneo, /\.tv-tabla \{\s*\n\s*table-layout: fixed;/);
    assert.match(cssTorneo, /\.tv-tabla thead th,\s*\n\.tv-tabla tbody td \{\s*\n\s*overflow: hidden;\s*\n\s*text-overflow: ellipsis;\s*\n\s*white-space: nowrap;/);
    // Medido en el celular: sin `min-width: 0` en los hijos de la seccion, la pagina seguia en 779.
    assert.match(cssTorneo, /LA TABLA DE POSICIONES NO PUEDE ENSANCHAR LA PANTALLA/);
  });

  it("el encabezado del torneo tampoco manda el ancho", () => {
    // El segundo tramo del mismo defecto: la columna del hero medía 387,35 px adentro de 364.
    assert.match(
      cssTorneo,
      /\.public-tournament-hero > \*,\s*\n\.public-tournament-hero__copy > \* \{\s*\n\s*min-width: 0;/
    );
    assert.match(cssTorneo, /NINGUNA PIEZA DE GRILLA MANDA EL ANCHO/);
  });
});

/**
 * LO QUE FALTABA PARA PODER OPERAR LA FEDERACION.
 *
 * La replica dejo dos cosas sin lugar donde vivir: las dos copas provinciales estaban cargadas —con
 * sus 16 inscriptas y sus zonas— y no habia NINGUNA pantalla donde verlas. El panel de la federacion
 * las lista ahora, y el vocabulario de la lista es el mismo que usa el panel del club.
 */
describe("las copas de la institucion, en el panel de la federacion", () => {
  const paginaFederacion = leer("app/federacion/page.tsx");
  const paginaClub = leer("app/club/page.tsx");
  const componente = leer("components/club-tournaments.tsx");
  const modelos = leer("lib/tournament-models.ts");

  it("la federacion lee sus copas por organization_id", () => {
    // Es la columna que hace que un torneo sea de la INSTITUCION y no de la persona que lo creo.
    assert.match(paginaFederacion, /\.eq\("organization_id", cabeza\.id\)/);
    assert.match(paginaFederacion, /const torneos: TorneoDelClub\[\] = \[\];/);
    // Y cuenta los inscriptos, que es lo que hace que una copa se pueda leer de un vistazo.
    assert.match(paginaFederacion, /equiposPorTorneo\.set\(fila\.tournament_id, \(equiposPorTorneo\.get\(fila\.tournament_id\) \?\? 0\) \+ 1\)/);
    assert.match(paginaFederacion, /cupo: fila\.max_teams \?\? 0,/);
    assert.match(paginaFederacion, /pagoPendiente: \(fila\.commercial_status \?\? ""\) === "pending_payment"/);
  });

  it("las lista con el componente del club, diciendo de quien son", () => {
    // El mismo componente, con el sujeto dicho: una federacion no es un club.
    assert.match(paginaFederacion, /<ClubTournaments[\s\S]*?sujeto=\{esLiga \? "la liga" : "la federacion"\}/);
    assert.match(paginaFederacion, /titulo=\{esLiga \? "Copas de la liga" : "Copas de la federacion"\}/);
    assert.match(paginaFederacion, /const esLiga = String\(cabeza\.kind\) === "liga";/);
    // Y en el componente, el club sigue siendo el que manda cuando nadie dice otra cosa.
    assert.match(componente, /titulo = "Copas del club",/);
    assert.match(componente, /sujeto = "el club"/);
    assert.match(componente, /Las copas las organiza \{sujeto\}/);
  });

  it("el formato en palabras vive en un solo lugar", () => {
    /*
     * Estaba adentro del panel del club. La federacion necesitaba lo mismo, y la regla del proyecto
     * es una sola implementacion: si estuviera dos veces, un formato nuevo se agregaria en una y no
     * en la otra, y las dos pantallas dirian cosas distintas del mismo torneo.
     */
    assert.match(modelos, /export function formatoEnPalabras\(formato: string \| null\): string \{/);
    assert.match(paginaClub, /import \{ MODELOS_DE_TORNEO, formatoEnPalabras \} from "@\/lib\/tournament-models";/);
    assert.match(paginaFederacion, /import \{ MODELOS_DE_TORNEO, formatoEnPalabras \} from "@\/lib\/tournament-models";/);
    assert.ok(
      !/^function formatoEnPalabras/m.test(paginaClub),
      "volvio la copia local en el panel del club"
    );
  });

  it("la Copa de Plata queda escrita como deuda, no como promesa", () => {
    /*
     * El Provincial de la Federacion Cordobesa juega DOS copas con el mismo fixture: los dos
     * primeros de cada zona a la de Oro y los dos ultimos a la de Plata. El motor sabe una sola llave
     * por copa. La regla del proyecto es no ofrecer un formato que el motor no sabe jugar: el modelo
     * no entra en `MODELOS_DE_TORNEO`, entra en `MODELOS_EN_CAMINO` con lo que falta dicho.
     */
    assert.match(modelos, /id: "copa_con_zonas_y_plata",/);
    assert.match(modelos, /los dos primeros de cada zona van a la Copa de Oro y los dos ultimos a la Copa de/);
    assert.ok(
      !/id: "copa_con_zonas_y_plata",[\s\S]{0,800}?pisoParaCrear/.test(modelos),
      "la Copa de Plata no puede estar en MODELOS_DE_TORNEO: el motor no sabe jugarla"
    );
  });
});
