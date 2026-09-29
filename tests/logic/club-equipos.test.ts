/**
 * LOS EQUIPOS DE UN CLUB Y DE UNA FEDERACION, PROBADOS DE VERDAD.
 *
 * POR QUE ESTAS PRUEBAS Y NO SOLO LAS DE TEXTO
 *
 * El resto de la suite mira el codigo como texto y verifica invariantes: que una migracion no borre
 * nada, que un archivo no pase cierto peso. Sirve, pero no prueba que las cuentas den bien. Y aca hay
 * una cuenta que decide cosas caras: si dos equipos entran al mismo grupo, entran al mismo torneo, y
 * un chico de 13 anos termina jugando contra uno de 20.
 *
 * LA TEMPORADA VA FIJADA A PROPOSITO
 *
 * Todas las llamadas pasan 2026 como temporada en vez de dejar que salga del reloj. Si no, la prueba
 * cambia de resultado el 1 de enero: los nacidos en 2013 son "Infantil 13" en 2026 y "Infantil 14" en
 * 2027. La regla del proyecto es que la banda se guarda y la etiqueta se calcula; probar la regla
 * exige fijar la temporada.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  agruparPorCategoria,
  agruparPorClub,
  equiposQueCompitenJuntos,
  etiquetasLocales,
  type EquipoDeClub
} from "../../lib/club-teams.ts";
import { compitenEnLaMismaCategoria } from "../../lib/categories.ts";

const TEMPORADA = 2026;

/** Un club con sus categorias. Las bandas salen del catalogo para la temporada 2026. */
const VILLA_CORNU = "68ebe342-ad93-4403-b45c-a55cf3eca797";

function equipo(parcial: Partial<EquipoDeClub> & { id: string; name: string }): EquipoDeClub {
  return { organization_id: VILLA_CORNU, ...parcial };
}

/* Los 2013 son "7ma" en la Liga Pehuajense: banda 2013-2013, masculino, futbol. */
const los2013 = equipo({
  id: "t-2013",
  name: "Villa Cornu 2013",
  birth_year_from: 2013,
  birth_year_to: 2013,
  gender: "masculino",
  discipline: "futbol",
  category_label: "7ma"
});

/* Los mismos 2013, pero el club de la vuelta los llama "Decima". */
const los2013DelOtro = equipo({
  id: "t-2013-b",
  name: "Otro Club Decima",
  organization_id: "otro-club",
  birth_year_from: 2013,
  birth_year_to: 2013,
  gender: "masculino",
  discipline: "futbol",
  category_label: "Decima"
});

/* La trampa del deporte: la "4ta" de futsal son 16/17 y la de futbol 11 son 19/20. */
const cuartaDeFutsal = equipo({
  id: "t-futsal-4ta",
  name: "Villa Cornu Futsal",
  birth_year_from: 2009,
  birth_year_to: 2010,
  gender: "masculino",
  discipline: "futsal",
  category_label: "4ta"
});

const cuartaDeFutbol = equipo({
  id: "t-futbol-4ta",
  name: "Villa Cornu Cuarta",
  birth_year_from: 2006,
  birth_year_to: 2007,
  gender: "masculino",
  discipline: "futbol",
  category_label: "4ta"
});

/* Misma banda (2011-2012), distinta disciplina: Sub 15 de futbol y 5ta de futsal. */
const sub15Futbol = equipo({
  id: "t-sub15",
  name: "Villa Cornu Sub 15",
  birth_year_from: 2011,
  birth_year_to: 2012,
  gender: "masculino",
  discipline: "futbol",
  category_label: "Sub 15"
});

const quintaDeFutsal = equipo({
  id: "t-futsal-5ta",
  name: "Villa Cornu Futsal 5ta",
  birth_year_from: 2011,
  birth_year_to: 2012,
  gender: "masculino",
  discipline: "futsal",
  category_label: "5ta"
});

test("un club con tres categorias se ve como tres categorias, del mas chico al mas grande", () => {
  const grupos = agruparPorCategoria([los2013, cuartaDeFutbol, sub15Futbol], TEMPORADA);
  assert.equal(grupos.length, 3, "tres categorias distintas tienen que ser tres grupos");
  /* Del mas chico al mas grande: 2013, despues 2011-2012, despues 2006-2007. */
  assert.deepEqual(
    grupos.map((grupo) => grupo.titulo),
    ["2013 · Infantil 13", "2011-2012 · Juvenil Sub 15", "2006-2007 · 4ta division"]
  );
});

test("la etiqueta local no separa ni junta: manda la banda", () => {
  /* Dos clubes, la misma banda, dos nombres. Es el requisito central del panel de la federacion. */
  const grupos = agruparPorCategoria([los2013, los2013DelOtro], TEMPORADA);
  assert.equal(grupos.length, 1, '"7ma" y "Decima" son la misma categoria: los dos son los nacidos en 2013');
  assert.equal(grupos[0].equipos.length, 2);
  /* Y las dos formas de nombrarla se conservan, porque cada club tiene derecho a su palabra. */
  assert.deepEqual(etiquetasLocales(grupos[0], TEMPORADA).sort(), ["7ma", "Decima"]);
});

test("la `4ta` de futsal y la `4ta` de futbol 11 no se mezclan", () => {
  const grupos = agruparPorCategoria([cuartaDeFutsal, cuartaDeFutbol], TEMPORADA);
  assert.equal(grupos.length, 2, "mismo nombre, edades distintas: no pueden quedar en el mismo grupo");
  /* Y el motor de comparacion que usa la federacion tiene que decir lo mismo. */
  assert.equal(compitenEnLaMismaCategoria(cuartaDeFutsal, cuartaDeFutbol, TEMPORADA), false);
});

test("la misma banda con otra disciplina tampoco se mezcla", () => {
  /* 2011-2012 es Sub 15 en futbol y 5ta en futsal: la banda sola no alcanza para agrupar. */
  const grupos = agruparPorCategoria([sub15Futbol, quintaDeFutsal], TEMPORADA);
  assert.equal(grupos.length, 2);
  assert.equal(compitenEnLaMismaCategoria(sub15Futbol, quintaDeFutsal, TEMPORADA), false);
  /* Con la excepcion de un ano tampoco: la disciplina es lo que no se puede perdonar. */
  assert.equal(
    compitenEnLaMismaCategoria(sub15Futbol, quintaDeFutsal, TEMPORADA, { permitirExcepcionDeUnAno: true }),
    false
  );
});

test("un equipo sin categoria no se mezcla con uno que la tiene", () => {
  const sinCategoria = equipo({ id: "t-suelto", name: "Villa Cornu Libre", birth_year_from: null, birth_year_to: null });
  const grupos = agruparPorCategoria([los2013, sinCategoria], TEMPORADA);
  assert.equal(grupos.length, 2);
  /* El grupo sin banda se dice con todas las letras y va al final, no arriba de todo. */
  const ultimo = grupos[grupos.length - 1];
  assert.equal(ultimo.banda, null);
  assert.match(ultimo.titulo, /sin categoria por edad/);
  assert.equal(ultimo.enCatalogo, false);
});

test("el torneo por categoria deja afuera a los grupos de un solo equipo", () => {
  const cruces = equiposQueCompitenJuntos([los2013, los2013DelOtro, cuartaDeFutbol], TEMPORADA);
  assert.equal(cruces.length, 1, "una categoria con un solo equipo no es un torneo");
  assert.equal(cruces[0].equipos.length, 2);
});

test("los clubes de pueblo: la banda que se toca por un ano entra, si se pide", () => {
  const los2012 = equipo({
    id: "t-2012",
    name: "Otro Club 2012",
    organization_id: "otro-club",
    birth_year_from: 2012,
    birth_year_to: 2012,
    gender: "masculino",
    discipline: "futbol",
    category_label: "Octava"
  });

  /* Sin el permiso, son dos categorias: 2013 y 2012. */
  assert.equal(agruparPorCategoria([los2013, los2012], TEMPORADA).length, 2);

  /* Con el permiso, el roce alcanza para armar el torneo. */
  const juntos = equiposQueCompitenJuntos([los2013, los2012], TEMPORADA, { permitirExcepcionDeUnAno: true });
  assert.equal(juntos.length, 1);
  assert.equal(juntos[0].equipos.length, 2);
});

test("la federacion mira club por club, del que mas equipos tiene al que menos", () => {
  const clubes = agruparPorClub(
    [
      los2013,
      cuartaDeFutbol,
      sub15Futbol,
      equipo({
        id: "t-otro-1",
        name: "Otro Club 2013",
        organization_id: "otro-club",
        birth_year_from: 2013,
        birth_year_to: 2013,
        gender: "masculino",
        discipline: "futbol"
      })
    ],
    TEMPORADA
  );

  assert.equal(clubes.length, 2, "dos clubes son dos bloques");
  assert.equal(clubes[0].organizationId, VILLA_CORNU, "primero el que mas equipos presenta");
  assert.equal(clubes[0].equipos.length, 3);
  assert.equal(clubes[0].grupos.length, 3, "y adentro, agrupado por categoria");
  assert.equal(clubes[1].organizationId, "otro-club");
});

test("la banda abierta se titula como es y no como un rango inventado", () => {
  /* Los Historicos de los veteranos: 56 anos o mas. No tiene techo, y el titulo tiene que decirlo. */
  const historicos = equipo({
    id: "t-hist",
    name: "Villa Cornu Historicos",
    birth_year_from: 1970,
    birth_year_to: null,
    gender: "masculino",
    discipline: "futbol",
    category_label: "Historicos"
  });
  const grupos = agruparPorCategoria([historicos], TEMPORADA);
  assert.equal(grupos.length, 1);
  assert.match(grupos[0].titulo, /^1970 en adelante/);
});
