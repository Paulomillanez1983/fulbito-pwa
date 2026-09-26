import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  cuerpoDeResena,
  esPuntajeValido,
  esResenaVisible,
  fechaDeResena,
  largoMaximoDeResena,
  promedioDe,
  puntajeEnLetras,
  puntajesValidos,
  resenasVisibles,
  resumenDeCalificacion,
  textoDePuntaje,
  tituloDeCalificacion
} from "../../lib/reviews.ts";

const read = (ruta) => readFileSync(ruta, "utf8");

const migracion = read("supabase/migrations/20260926130000_calificacion_publica.sql");
const pagina = read("app/opiniones/page.tsx");
const formulario = read("components/review-form.tsx");
const globals = read("app/globals.css");

const resena = (extra) => ({
  id: extra.id ?? "r1",
  rating: extra.rating,
  created_at: extra.created_at ?? "2026-09-26T12:00:00.000Z",
  hidden_at: extra.hidden_at ?? null,
  body: extra.body ?? null,
  author_name: extra.author_name ?? "Paula"
});

describe("el puntaje", () => {
  it("son cinco y nada mas", () => {
    assert.deepEqual([...puntajesValidos], [1, 2, 3, 4, 5]);
    for (const valor of [1, 2, 3, 4, 5]) assert.equal(esPuntajeValido(valor), true);
    for (const otro of [0, 6, -1, 3.5, "4", null, undefined, ""]) assert.equal(esPuntajeValido(otro), false);
  });

  it("la estrella dibujada se le explica al lector de pantalla", () => {
    assert.equal(textoDePuntaje(4), "4 de 5 estrellas");
  });
});

describe("el promedio", () => {
  it("sin opiniones no hay promedio, y no es cero", () => {
    // Un cero se dibuja como "0,0 de 5", y eso no es "sin opiniones": es "malisimo".
    assert.equal(promedioDe([]), null);
    assert.equal(puntajeEnLetras(null), "sin puntaje");
  });

  it("promedia solo las visibles", () => {
    assert.equal(promedioDe([resena({ rating: 5 }), resena({ id: "r2", rating: 4 })]), 4.5);
    // Una oculta no empuja el promedio.
    assert.equal(promedioDe([resena({ rating: 5 }), resena({ id: "r2", rating: 1, hidden_at: "2026-09-26T13:00:00.000Z" })]), 5);
  });

  it("redondea a un decimal y se lee con coma", () => {
    assert.equal(promedioDe([resena({ rating: 5 }), resena({ id: "r2", rating: 4 }), resena({ id: "r3", rating: 4 })]), 4.3);
    assert.equal(puntajeEnLetras(4.5), "4,5");
    assert.equal(puntajeEnLetras(5), "5,0");
  });
});

describe("el resumen", () => {
  it("cuenta por puntaje de cinco a uno", () => {
    const resumen = resumenDeCalificacion([
      resena({ rating: 5 }),
      resena({ id: "r2", rating: 5 }),
      resena({ id: "r3", rating: 3 }),
      resena({ id: "r4", rating: 1, hidden_at: "2026-09-26T13:00:00.000Z" })
    ]);
    assert.equal(resumen.cantidad, 3);
    assert.deepEqual(resumen.porPuntaje.map((fila) => fila.puntaje), [5, 4, 3, 2, 1]);
    assert.deepEqual(resumen.porPuntaje.map((fila) => fila.cantidad), [2, 0, 1, 0, 0]);
  });

  it("la frase no dice uno opiniones", () => {
    assert.equal(tituloDeCalificacion({ cantidad: 0, promedio: null, porPuntaje: [] }), "Todavia no hay opiniones");
    assert.match(tituloDeCalificacion({ cantidad: 1, promedio: 5, porPuntaje: [] }), /con 1 opinion$/);
    assert.match(tituloDeCalificacion({ cantidad: 4, promedio: 4.5, porPuntaje: [] }), /4,5 de 5, con 4 opiniones/);
  });

  it("una resena sin palabras sigue siendo una resena", () => {
    // Como en Play Store: exigir texto baja la cantidad de puntajes, y lo que se mide es el puntaje.
    assert.equal(esResenaVisible(resena({ rating: 4, body: null })), true);
    assert.equal(promedioDe([resena({ rating: 4, body: null })]), 4);
  });
});

describe("el texto de la resena", () => {
  it("se limpia y se recorta al largo maximo", () => {
    assert.equal(cuerpoDeResena("  muy   buena  "), "muy buena");
    assert.equal(cuerpoDeResena("x".repeat(largoMaximoDeResena + 50)).length, largoMaximoDeResena);
    assert.equal(largoMaximoDeResena, 600);
  });

  it("las ocultas no se dibujan nunca", () => {
    const lista = [
      resena({ rating: 5 }),
      resena({ id: "r2", rating: 3, hidden_at: "2026-09-26T13:00:00.000Z" })
    ];
    assert.deepEqual(resenasVisibles(lista).map((item) => item.id), ["r1"]);
  });

  it("la fecha se escribe en castellano, y una fecha rota no rompe la pagina", () => {
    assert.match(fechaDeResena("2026-09-26T12:00:00.000Z"), /2026/);
    assert.equal(fechaDeResena("no es una fecha"), "");
  });
});

describe("la tabla y sus reglas", () => {
  it("una sola opinion por persona, garantizado por la base", () => {
    // Con el promedio publicado, dejar escribir varias pone el puntaje a un toque de quien quiera
    // inflarlo o hundirlo.
    assert.match(migracion, /constraint app_reviews_una_por_persona unique \(author_id\)/);
  });

  it("el puntaje y el largo los limita la base, no solo la pantalla", () => {
    assert.match(migracion, /rating smallint not null check \(rating between 1 and 5\)/);
    assert.match(migracion, /char_length\(body\) <= 600/);
  });

  it("el nombre publico lo escribe la base, no el navegador", () => {
    // Si lo mandara el cliente, cualquiera podria firmar una resena con el nombre de otro.
    assert.match(migracion, /create or replace function app_private\.fill_app_review_author\(\)/);
    assert.match(migracion, /new\.author_name := coalesce\(/);
    assert.match(migracion, /split_part\(coalesce\(nombre_visible, ''\), ' ', 1\)/);
    assert.doesNotMatch(formulario, /author_name/);
  });

  it("el rol anonimo lee sin llamar a has_role", () => {
    // `app_private.has_role` esta concedida solo a `authenticated`: evaluarla como anonimo haria
    // fallar la consulta entera, y la pagina publica dejaria de andar por una fila oculta.
    const politicaAnon = migracion.slice(
      migracion.indexOf('create policy "cualquiera lee las resenas visibles"'),
      migracion.indexOf('create policy "la persona ve la suya')
    );
    assert.match(politicaAnon, /to anon, authenticated/);
    assert.match(politicaAnon, /using \(hidden_at is null\);/);
    assert.doesNotMatch(politicaAnon, /has_role/);
  });

  it("el autor no puede revivir la que el admin oculto", () => {
    const politicaAutor = migracion.slice(migracion.indexOf('create policy "cada persona edita su propia resena"'));
    assert.match(politicaAutor, /with check \(author_id = \(select auth\.uid\(\)\) and hidden_at is null\)/);
  });

  it("moderar y responder es solo del administrador", () => {
    const politicaAdmin = migracion.slice(migracion.indexOf('create policy "el admin modera y responde"'));
    assert.match(politicaAdmin, /using \(\(select app_private\.has_role\('admin'\)\)\)/);
    assert.match(migracion, /reply text check \(reply is null or char_length\(reply\) <= 600\)/);
  });

  it("los permisos de tabla se conceden explicitamente", () => {
    assert.match(migracion, /grant select on public\.app_reviews to anon;/);
    assert.match(migracion, /grant select, insert, update on public\.app_reviews to authenticated;/);
  });
});

describe("la pagina publica", () => {
  it("se deja indexar y se lee sin cuenta", () => {
    assert.match(pagina, /robots: \{ index: true, follow: true \}/);
    assert.match(pagina, /title: "Opiniones de Fulbito/);
  });

  it("pide solo las visibles, y las vuelve a filtrar por las dudas", () => {
    // Quien tiene cuenta recibe tambien su propia resena oculta -para saber por que no aparece-,
    // y esa no tiene que terminar dibujada en una pagina publica.
    assert.match(pagina, /\.is\("hidden_at", null\)/);
    assert.match(pagina, /const resenas = resenasVisibles\(\(data \?\? \[\]\) as Resena\[\]\);/);
  });

  it("el promedio y la frase salen del modulo, no de una cuenta escrita acá", () => {
    assert.match(pagina, /resumenDeCalificacion\(resenas\)/);
    assert.match(pagina, /tituloDeCalificacion\(resumen\)/);
    assert.match(pagina, /puntajeEnLetras\(resumen\.promedio\)/);
  });

  it("la respuesta de la casa se dibuja distinta de la opinion", () => {
    assert.match(pagina, /className="opiniones__respuesta"/);
    assert.match(pagina, /<strong>Respuesta de Fulbito<\/strong>/);
  });

  it("sin opiniones dice que no hay, en vez de un cero", () => {
    assert.match(pagina, /Todavia no hay opiniones publicadas\./);
  });
});

describe("el formulario de opinion", () => {
  it("las estrellas son botones de verdad, con su nombre y su estado", () => {
    // El dibujo mide 26 pero el objetivo del toque es el boton: cinco estrellas apretadas en una
    // fila son cinco oportunidades de marcar la equivocada.
    assert.match(formulario, /aria-label=\{textoDePuntaje\(valor\)\}/);
    assert.match(formulario, /aria-pressed=\{puntaje === valor\}/);
    assert.match(formulario, /role="group" aria-label="Tu puntaje de 1 a 5 estrellas"/);
    const reglaEstrella = globals.slice(
      globals.indexOf(".opiniones__estrellas--elegir button {"),
      globals.indexOf(".opiniones__estrellas--elegir button.is-active")
    );
    assert.match(reglaEstrella, /inline-size: var\(--toque\)/);
    assert.match(reglaEstrella, /block-size: var\(--toque\)/);
  });

  it("no se publica sin puntaje, y se puede publicar sin escribir nada", () => {
    assert.match(formulario, /disabled=\{!esPuntajeValido\(puntaje\) \|\| guardando\}/);
    assert.match(formulario, /Contá cómo te fue \(opcional\)/);
  });

  it("edita la propia en vez de intentar escribir una segunda", () => {
    // La base permite una sola: ofrecer un boton que la base va a rechazar es un error de pantalla.
    assert.match(formulario, /\.eq\("author_id", usuario\.id\)/);
    assert.match(formulario, /onConflict: "author_id"/);
    assert.match(formulario, /yaOpino \? "Guardar cambios" : "Publicar opinion"/);
  });

  it("a quien no tiene cuenta se le dice como entrar", () => {
    assert.match(formulario, /Entrar para opinar/);
    assert.match(formulario, /href="\/app"/);
  });

  it("una opinion nueva no dice que actualizamos nada", () => {
    // `yaOpino` cambia al publicar: sin guardar el estado anterior, la primera opinion diria
    // "actualizamos tu opinion", que describe algo que no paso.
    assert.match(formulario, /setFueEdicion\(yaOpino\)/);
    assert.match(formulario, /\{fueEdicion \? "Actualizamos tu opinion\." : "Gracias por opinar\."\}/);
  });
});
