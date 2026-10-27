import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  cuerpoDeResena,
  enlaceDeWhatsApp,
  esPuntajeValido,
  haceCuanto,
  inicialDeAutor,
  esResenaVisible,
  fechaDeResena,
  largoMaximoDeResena,
  promedioDe,
  puntajeEnLetras,
  puntajesValidos,
  resenasVisibles,
  resumenDeCalificacion,
  textoDePuntaje,
  textoParaCompartir,
  urlDeOpiniones,
  tituloDeCalificacion
} from "../../lib/reviews.ts";

const read = (ruta) => readFileSync(ruta, "utf8").replace(/\r\n/g, "\n");

const migracion = read("supabase/migrations/20260926130000_calificacion_publica.sql");
const pagina = read("app/opiniones/page.tsx");
const formulario = read("components/review-stars.tsx");
const layout = read("app/opiniones/layout.tsx");
const estilos = read("app/opiniones/opiniones.css");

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

  it("la antiguedad se dice como la dice la gente", () => {
    // "Hace 3 dias" prueba mucho mas que "24/09/2026": la fecha exacta obliga a hacer la cuenta.
    const ahora = new Date("2026-09-26T12:00:00.000Z");
    const antes = (dias) => new Date(ahora.getTime() - dias * 86400000).toISOString();
    assert.equal(haceCuanto(antes(0), ahora), "recien");
    assert.equal(haceCuanto(antes(2), ahora), "hace 2 dias");
    assert.equal(haceCuanto(antes(1), ahora), "hace 1 dia");
    assert.equal(haceCuanto(antes(21), ahora), "hace 3 semanas");
    assert.equal(haceCuanto(antes(90), ahora), "hace 3 meses");
    // A partir del año vuelve a la fecha: "hace 14 meses" tampoco dice nada.
    assert.match(haceCuanto(antes(800), ahora), /2024/);
    assert.equal(haceCuanto("no es una fecha", ahora), "");
  });

  it("la inicial del autor, para el circulo de la lista", () => {
    assert.equal(inicialDeAutor("paula"), "P");
    assert.equal(inicialDeAutor("  Rayo"), "R");
    assert.equal(inicialDeAutor(""), "J");
    assert.equal(inicialDeAutor(null), "J");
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
    assert.match(pagina, /Todavia no hay opiniones publicadas/);
  });
});

describe("la hoja de estilos llega a la pantalla", () => {
  it("la ruta trae globals.css en su propio layout", () => {
    // El mismo error que tuvo Contacto: en Next los estilos globales se cargan en un LAYOUT, no en
    // la pagina, y el layout raiz NO importa globals.css a proposito. Sin este archivo, /opiniones
    // se desplego sin un solo estilo: link azul subrayado y cajas grises.
    assert.match(layout, /import "\.\.\/globals\.css";/);
    assert.match(layout, /import "\.\/opiniones\.css";/);
    assert.match(layout, /export default function OpinionesLayout/);
  });

  it("los estilos de esta pantalla no viven en globals.css", () => {
    // globals.css lo carga toda la app: lo de una pantalla publica va en su propia hoja.
    assert.match(estilos, /\.opiniones \{/);
    assert.match(estilos, /\.opiniones__tocar button \{/);
  });
});

describe("calificar es un toque, no un formulario", () => {
  it("no hay formulario en ningun lado", () => {
    // Cada campo entre la intencion y el hecho es gente que se pierde: el gesto completo es tocar
    // una estrella.
    assert.doesNotMatch(formulario, /<form/);
    assert.doesNotMatch(formulario, /<textarea/);
    assert.doesNotMatch(formulario, /type="submit"/);
  });

  it("tocar una estrella publica en ese momento", () => {
    assert.match(formulario, /onClick=\{\(\) => calificar\(valor\)\}/);
    assert.match(formulario, /await escribir\(\{ rating: valor \}\)/);
    // Y no hay estado intermedio de "confirmar": una sola accion.
    assert.doesNotMatch(formulario, /Confirmar|Estas seguro/);
  });

  it("la estrella se pinta antes de que la base conteste, y vuelve si falla", () => {
    // Tocar y que quede pintado en el mismo instante es la mitad de la sensacion.
    const antesDeEscribir = formulario.slice(formulario.indexOf("async function calificar"));
    assert.ok(antesDeEscribir.indexOf("setPuntaje(valor);") < antesDeEscribir.indexOf("await escribir({ rating: valor })"));
    assert.match(antesDeEscribir, /setPuntaje\(anterior\);/);
    assert.match(antesDeEscribir, /const anterior = puntaje;/);
  });

  it("las estrellas son botones de verdad, con su nombre y su estado", () => {
    assert.match(formulario, /aria-label=\{textoDePuntaje\(valor\)\}/);
    assert.match(formulario, /aria-pressed=\{puntaje === valor\}/);
    assert.match(formulario, /role="group" aria-label="Tu puntaje de 1 a 5 estrellas"/);
  });

  it("el objetivo del toque es el boton, no el dibujo", () => {
    // Se tocan con el dedo gordo en un telefono: el dibujo mide 34 y el boton 56.
    const regla = estilos.slice(
      estilos.indexOf(".opiniones__tocar button {"),
      estilos.indexOf(".opiniones__tocar button.is-active")
    );
    assert.match(regla, /inline-size: 56px/);
    assert.match(regla, /block-size: 56px/);
    assert.match(estilos, /\.opiniones__tocar button:active \{\s*transform: scale\(\.92\)/);
  });

  it("la frase va despues, y es un renglon de chat", () => {
    // Primero el micro-compromiso -la estrella, un toque-, despues la explicacion. Al reves se pide
    // trabajo antes de haber conseguido nada.
    assert.match(formulario, /\{puntaje \? \(/);
    assert.match(formulario, /Conta por que \(si queres\)/);
    assert.match(formulario, /if \(event\.key !== "Enter"\) return;/);
    assert.match(formulario, /aria-label="Guardar la frase"/);
    // Sin contador en vivo ni etiqueta de campo: no es un formulario.
    assert.doesNotMatch(formulario, /\.length\} \/ \{largoMaximoDeResena\}/);
    assert.doesNotMatch(formulario, /<label className="opiniones__campo">/);
  });

  it("edita la propia en vez de intentar escribir una segunda", () => {
    // La base permite una sola: ofrecer algo que la base va a rechazar es un error de pantalla.
    assert.match(formulario, /\.eq\("author_id", usuario\.id\)/);
    assert.match(formulario, /onConflict: "author_id"/);
    assert.match(formulario, /aria-pressed=\{puntaje === valor\}/);
  });

  it("a quien no tiene cuenta se le dice como entrar", () => {
    assert.match(formulario, /Entrar y calificar/);
    assert.match(formulario, /href="\/app"/);
  });

  it("la lista de abajo se refresca sin que nadie recargue", () => {
    assert.match(formulario, /router\.refresh\(\)/);
    assert.match(pagina, /export const dynamic = "force-dynamic"/);
  });
});

describe("la pantalla esta pensada para convencer", () => {
  it("el orden cambia segun haya o no opiniones", () => {
    // Con cero opiniones no hay prueba social que mostrar: la invitacion pasa a ser lo primero,
    // porque una tarjeta vacia arriba deja una pagina que parece abandonada.
    assert.match(pagina, /\{hay \? \(\s*<>\s*<section className="opiniones__dato"/);
    assert.match(pagina, /\) : \(\s*<>\s*<ReviewStars resumen=\{resumen\} \/>/);
    assert.match(pagina, /const hay = resumen\.cantidad > 0;/);
  });

  it("no inventa opiniones para llenar el espacio", () => {
    assert.match(pagina, /No hay opiniones inventadas/);
  });

  it("el link se comparte por WhatsApp, que es por donde viaja esto", () => {
    assert.match(pagina, /const compartir = enlaceDeWhatsApp\(textoParaCompartir\(resumen\)\);/);
    assert.match(pagina, /Compartir/);
    assert.match(pagina, /openGraph: \{/);
  });

  it("lo que se comparte es sobre la OPINION, no sobre la app", () => {
    // Un link pelado no dice nada y se pierde entre los mensajes del chat.
    const sinNada = { cantidad: 0, promedio: null, porPuntaje: [] };
    assert.match(textoParaCompartir(sinNada), /Mira lo que dicen los que juegan a Fulbito/);

    // Con opiniones sale el promedio REAL. Si un dia baja a 3, el mensaje dice 3: un texto que
    // dijera siempre "5 estrellas" seria publicidad, y eso es justo lo que esta pantalla no hace.
    assert.match(textoParaCompartir({ cantidad: 2, promedio: 3, porPuntaje: [] }), /3,0 de 5 con 2 opiniones/);
    assert.match(textoParaCompartir({ cantidad: 1, promedio: 5, porPuntaje: [] }), /5,0 de 5 con 1 opinion/);
  });

  it("cuando alguien ya califico, el mensaje lleva SU puntaje", () => {
    // No lo dice la app de si misma: lo dice una persona que firma, y eso es lo mas persuasivo que
    // puede llegar a un chat.
    const resumen = { cantidad: 12, promedio: 4.5, porPuntaje: [] };
    const mio = textoParaCompartir(resumen, 5);
    assert.match(mio, /^Le puse 5 de 5 a Fulbito\./);
    assert.doesNotMatch(mio, /4,5/);
    assert.match(textoParaCompartir(resumen, null), /4,5 de 5/);
  });

  it("el enlace lleva el texto y la direccion de la pagina", () => {
    const enlace = enlaceDeWhatsApp(textoParaCompartir({ cantidad: 0, promedio: null, porPuntaje: [] }));
    assert.match(enlace, /^https:\/\/wa\.me\/\?text=/);
    assert.ok(enlace.includes(encodeURIComponent(urlDeOpiniones)));
    assert.ok(enlace.includes(encodeURIComponent("Mira lo que dicen")));
  });

  it("despues de calificar aparece el compartir, con el puntaje propio", () => {
    assert.match(formulario, /\{gracias \? \(\s*<a/);
    assert.match(formulario, /href=\{enlaceDeWhatsApp\(textoParaCompartir\(resumen, puntaje\)\)\}/);
    assert.match(formulario, /Contaselo a alguien/);
  });

  it("termina diciendole que hacer a quien todavia no es usuario", () => {
    // Quien leyo todas las opiniones y no es usuario es el mejor candidato que hay.
    const cierre = pagina.slice(pagina.indexOf("opiniones__cierre"));
    assert.match(cierre, /Organiza tu torneo gratis/);
    assert.match(cierre, /<Link href="\/">Empezar gratis<\/Link>/);
  });

  it("la fecha se dice como la dice la gente", () => {
    assert.match(pagina, /haceCuanto\(resena\.created_at\)/);
  });

  it("no promete estrellas en Google, porque no puede", () => {
    // La politica de datos estructurados no deja publicar la calificacion propia para mostrarla en
    // los resultados. La pagina se indexa igual.
    //
    // Se afirma sobre el MARCADO y no sobre la palabra: si se buscara la palabra, el dia que un
    // comentario la nombre para explicar por que no esta, el test fallaria por su propia
    // documentacion. Ya paso tres veces en este proyecto.
    assert.doesNotMatch(pagina, /application\/ld\+json/);
    assert.doesNotMatch(pagina, /"@type": "AggregateRating"/);
    assert.doesNotMatch(pagina, /itemProp=/);
    assert.match(pagina, /robots: \{ index: true, follow: true \}/);
  });
});
