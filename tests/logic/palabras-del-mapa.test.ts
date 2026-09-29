/**
 * LAS PALABRAS DEL MAPA SEGUN EL TIPO DE FICHA.
 *
 * EL BUG QUE ESTAS PRUEBAS FIJAN
 *
 * El mapa tenia el texto escrito para un profe particular: el encabezado decia "Donde dan las clases"
 * y el contador "N profe en el mapa", sin mirar de que ficha se trataba. En el perfil de una
 * federacion —que es una institucion, no una persona— eso se lee como que la app esta rota, y con
 * razon: el dueño lo reporto asi.
 *
 * El vocabulario por tipo ya existia en `lib/professors.ts` (`professorKindLabels`,
 * `professorKindPlural`): el mapa simplemente no lo usaba.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { palabrasDelMapa } from "../../lib/professors.ts";

test("una federacion no da clases: donde queda", () => {
  const palabras = palabrasDelMapa("federacion", false);
  assert.equal(palabras.titulo, "Donde queda");
  assert.ok(!palabras.titulo.toLowerCase().includes("clase"), "una federacion no da clases");
  assert.equal(palabras.singular, "federacion");
  assert.equal(palabras.plural, "federaciones");
  // Y el estado vacio tampoco habla de clases.
  assert.ok(!palabras.vacioTexto.toLowerCase().includes("das clases"));
  assert.match(palabras.vacioTitulo, /federaciones/);
});

test("un club y una escuela tampoco", () => {
  for (const [tipo, plural] of [["institucion", "clubes"], ["club", "clubes"], ["escuela", "escuelas"]] as const) {
    const palabras = palabrasDelMapa(tipo, false);
    assert.equal(palabras.titulo, "Donde queda", `${tipo} tiene que decir donde queda`);
    assert.equal(palabras.plural, plural);
  }
});

test("un profe si da clases, y sigue diciendo lo mismo que antes", () => {
  /* La ficha del profe no puede cambiar: es la que hoy tiene datos y la que el dueño ya vio. */
  for (const tipo of ["profe", null, undefined, ""] as const) {
    const palabras = palabrasDelMapa(tipo, false);
    assert.equal(palabras.titulo, "Donde dan las clases");
    assert.equal(palabras.plural, "profes");
    assert.equal(palabras.singular, "profe");
  }
});

test("con ubicacion desde donde mirar, el enunciado es el de la zona", () => {
  /* "Los que tenes cerca" cuando quien mira dio su ubicacion, sea la ficha que sea. */
  assert.equal(palabrasDelMapa("federacion", true).titulo, "Los que tenes cerca");
  assert.equal(palabrasDelMapa("profe", true).titulo, "Los que tenes cerca");
});
