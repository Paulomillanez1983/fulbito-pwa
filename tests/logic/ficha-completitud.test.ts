/**
 * QUE LE FALTA A UNA FICHA, PROBADO DE VERDAD.
 *
 * POR QUE ESTAS PRUEBAS Y NO SOLO LAS DE TEXTO
 *
 * El resto de la suite mira el codigo como texto y verifica invariantes. Sirve para custodiarlo,
 * pero no prueba que la cuenta de bien, y aca la cuenta decide que lee una persona: una ficha a la
 * que le falta el WhatsApp y el sistema no lo dice queda publicada sin que nadie sepa como
 * escribirle, y el que la mira le echa la culpa a la app.
 *
 * LA MARCA DEL BARRIO ES EL CASO INTERESANTE
 *
 * `professors.neighborhood` no acepta nulo y su default es "Barrio a confirmar", asi que una ficha
 * sin barrio tiene la columna LLENA. Una cuenta que pregunte "hay texto?" da por completo algo que
 * no lo esta. Estas pruebas fijan que el marcador cuenta como faltante: es la diferencia entre una
 * lista util y una lista que miente.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { BARRIO_A_CONFIRMAR, TOTAL_DE_FICHA, faltantesDeFicha, resumenDeFicha } from "../../lib/ficha-completitud.ts";
import type { FichaMedida } from "../../lib/ficha-completitud.ts";

/** Asi queda una ficha recien creada con el nombre solo: es el punto de partida del checklist. */
const VACIA: FichaMedida = {
  bio: null,
  disciplines: [],
  latitude: null,
  longitude: null,
  neighborhood: null,
  phone: null,
  photoUrl: null
};

const COMPLETA: FichaMedida = {
  bio: "Clases para chicos de 6 a 12.",
  disciplines: ["futbol"],
  latitude: -34.6,
  longitude: -58.4,
  neighborhood: "Villa Cornu",
  phone: "+5491100000000",
  photoUrl: "https://ejemplo.test/foto.jpg"
};

const ids = (ficha: FichaMedida) => faltantesDeFicha(ficha).map((pendiente) => pendiente.id);

test("una ficha creada con el nombre solo arranca con TODOS los pendientes", () => {
  assert.equal(faltantesDeFicha(VACIA).length, TOTAL_DE_FICHA);
  assert.equal(resumenDeFicha(faltantesDeFicha(VACIA)).texto, `0 de ${TOTAL_DE_FICHA}`);
});

test("una ficha con todo cargado no tiene ningun pendiente", () => {
  assert.deepEqual(faltantesDeFicha(COMPLETA), []);
  assert.equal(resumenDeFicha(faltantesDeFicha(COMPLETA)).texto, "Ficha completa");
});

test("el marcador 'Barrio a confirmar' cuenta como FALTANTE, no como dato", () => {
  /* Es el corazon de esta cuenta: la columna esta llena y el dato no existe. */
  assert.equal(BARRIO_A_CONFIRMAR, "Barrio a confirmar");
  assert.ok(ids({ ...COMPLETA, neighborhood: BARRIO_A_CONFIRMAR }).includes("barrio"));
  /* Y el barrio en blanco tambien: es lo que llega mientras nadie lo escribio. */
  assert.ok(ids({ ...COMPLETA, neighborhood: "   " }).includes("barrio"));
  /* Pero un barrio de verdad NO es un pendiente. */
  assert.ok(!ids(COMPLETA).includes("barrio"));
});

test("cada pendiente dice que falta, por que, y a que paso del alta va", () => {
  for (const pendiente of faltantesDeFicha(VACIA)) {
    assert.ok(pendiente.titulo.length > 0, `${pendiente.id} sin titulo`);
    assert.ok(pendiente.motivo.length > 0, `${pendiente.id} sin motivo`);
    assert.ok([0, 1, 2].includes(pendiente.paso), `${pendiente.id} apunta a un paso que no existe`);
  }
});

test("los pendientes estan agrupados por paso: recorrer el checklist no salta de panel", () => {
  /*
   * Se rompe solo: alcanza con agregar un pendiente nuevo al final de la lista con un paso menor.
   * Y el efecto es el peor de todos los de esta pantalla —el usuario abriendo el paso 1 y volviendo
   * al 0— porque no se nota mirando el codigo, solo usandolo.
   */
  const pasos = faltantesDeFicha(VACIA).map((pendiente) => pendiente.paso);
  assert.deepEqual(pasos, [...pasos].sort((a, b) => a - b), "los pasos del checklist no van en orden");
});

test("el resumen no mueve el denominador: siempre son los mismos seis", () => {
  assert.deepEqual(resumenDeFicha(faltantesDeFicha(VACIA)), {
    hechos: 0,
    total: TOTAL_DE_FICHA,
    texto: `0 de ${TOTAL_DE_FICHA}`
  });
  const conUno = resumenDeFicha(faltantesDeFicha({ ...COMPLETA, phone: null }));
  assert.equal(conUno.total, TOTAL_DE_FICHA);
  assert.equal(conUno.texto, `${TOTAL_DE_FICHA - 1} de ${TOTAL_DE_FICHA}`);
});

test("completar un pendiente baja la cuenta exactamente uno", () => {
  const antes = faltantesDeFicha(VACIA).length;
  const despues = faltantesDeFicha({ ...VACIA, phone: "+5491100000000" }).length;
  assert.equal(despues, antes - 1);
});

test("la disciplina sola no alcanza: sin WhatsApp no hay como escribirle", () => {
  const soloDisciplina = ids({ ...VACIA, disciplines: ["futbol"] });
  assert.ok(!soloDisciplina.includes("disciplina"), "la disciplina cargada sigue figurando como pendiente");
  assert.ok(soloDisciplina.includes("whatsapp"), "una ficha sin telefono no puede darse por contactable");
});

test("media ubicacion no es una ubicacion: el mapa necesita las dos coordenadas", () => {
  assert.ok(ids({ ...COMPLETA, longitude: null }).includes("ubicacion"));
  assert.ok(ids({ ...COMPLETA, latitude: null }).includes("ubicacion"));
  /* Con las dos, deja de ser pendiente. */
  assert.ok(!ids(COMPLETA).includes("ubicacion"));
});
