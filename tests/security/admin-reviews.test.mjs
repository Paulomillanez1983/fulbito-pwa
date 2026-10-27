import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (ruta) => readFileSync(ruta, "utf8").replace(/\r\n/g, "\n");

const moderacion = read("components/admin-reviews.tsx");
const panel = read("components/admin-payments-panel.tsx");
const paginaAdmin = read("app/admin/page.tsx");
const shell = read("app/admin/admin-shell.css");
const publica = read("app/opiniones/page.tsx");

describe("la lista del panel trae TODAS las opiniones", () => {
  it("pide tambien las ocultas", () => {
    // Es la trampa facil de esta pantalla: si el panel pidiera solo las visibles -como la pagina
    // publica-, la que se acaba de ocultar desapareceria de la pantalla y no habria forma de
    // desocultarla. La publica filtra; el panel no.
    const consultaAdmin = paginaAdmin.slice(
      paginaAdmin.indexOf('.from("app_reviews")'),
      paginaAdmin.indexOf("limit(200)")
    );
    assert.ok(consultaAdmin.length > 0, "falta la consulta de opiniones en el panel");
    assert.doesNotMatch(consultaAdmin, /hidden_at/);
    // Y la publica si filtra, para que la diferencia sea deliberada y no un olvido.
    assert.match(publica, /\.is\("hidden_at", null\)/);
  });

  it("pide las columnas de moderacion, no solo las visibles", () => {
    assert.match(paginaAdmin, /\.from\("app_reviews"\)\.select\("\*"\)/);
  });

  it("el panel recibe las opiniones", () => {
    assert.match(paginaAdmin, /const appReviews = \(appReviewsResult\.data \?\? \[\]\) as ResenaDePanel\[\];/);
    assert.match(panel, /appReviews: ResenaDePanel\[\];/);
    assert.match(panel, /<AdminReviews adminId=\{adminId\} reviews=\{appReviews\} \/>/);
  });
});

describe("ocultar y volver a mostrar", () => {
  it("ocultar escribe quien y cuando, y mostrar lo deshace", () => {
    assert.match(moderacion, /hidden_at: ocultar \? new Date\(\)\.toISOString\(\) : null/);
    assert.match(moderacion, /hidden_by: ocultar \? adminId : null/);
  });

  it("no borra nada: la opinion sigue guardada", () => {
    // Ocultar es reversible con el mismo boton. Si borrara, la moderacion seria irreversible y el
    // registro de lo que alguien dijo desapareceria.
    assert.doesNotMatch(moderacion, /\.delete\(\)/);
    assert.match(moderacion, /Ocultar no borra: la opinion sigue guardada/);
  });

  it("no pide confirmacion, porque se deshace en un toque", () => {
    assert.doesNotMatch(moderacion, /confirm\(/);
  });

  it("la oculta se marca, y se puede volver a mostrar", () => {
    assert.match(moderacion, /const oculta = Boolean\(resena\.hidden_at\);/);
    assert.match(moderacion, /\{oculta \? "Volver a mostrar" : "Ocultar"\}/);
    assert.match(moderacion, /className=\{oculta \? "is-hidden" : ""\}/);
    assert.match(shell, /\.admin-review-list > article\.is-hidden \{/);
  });

  it("el estado oculto no se pinta como una alarma", () => {
    // No es un error: es una opinion que se dejo de mostrar y que sigue estando.
    const regla = shell.slice(
      shell.indexOf(".admin-review-list > article.is-hidden {"),
      shell.indexOf(".admin-review-list > article > header")
    );
    assert.match(regla, /border-style: dashed/);
    assert.doesNotMatch(regla, /rgba\(255,100,117/);
  });
});

describe("la respuesta de la casa", () => {
  it("guarda el texto, cuando y quien", () => {
    assert.match(moderacion, /reply: texto, replied_at: new Date\(\)\.toISOString\(\), replied_by: adminId/);
  });

  it("se escribe como un renglon de chat, igual que en la pagina publica", () => {
    assert.match(moderacion, /if \(event\.key !== "Enter"\) return;/);
    assert.match(moderacion, /aria-label="Publicar la respuesta"/);
    assert.doesNotMatch(moderacion, /<form/);
  });

  it("no se publica una respuesta vacia", () => {
    assert.match(moderacion, /disabled=\{busyId === resena\.id \|\| !cuerpoDeResena\(respuesta\[resena\.id\] \?\? ""\)\}/);
  });

  it("el largo de la respuesta es el que acepta la base", () => {
    assert.match(moderacion, /const texto = cuerpoDeResena\(respuesta\[resena\.id\] \?\? ""\);/);
  });
});

describe("la pantalla del panel", () => {
  it("tiene su propia seccion, con el ancla que se usa en el panel", () => {
    assert.match(moderacion, /<section className="admin-team-audit" id="opiniones">/);
  });

  it("resume lo que hay que mirar", () => {
    assert.match(moderacion, /const ocultas = resenas\.filter\(\(resena\) => resena\.hidden_at\)\.length;/);
    assert.match(moderacion, /const sinResponder = resenas\.filter\(\(resena\) => !resena\.reply\)\.length;/);
    assert.match(moderacion, /<span>Sin responder<\/span>/);
  });

  it("una resena sin texto no se dibuja como vacia", () => {
    // Un puntaje sin palabras es una opinion valida: se explica, no se deja un hueco.
    assert.match(moderacion, /Solo el puntaje: no escribio nada\./);
  });

  it("no reusa las clases de la pagina publica", () => {
    // Viven en `app/opiniones/opiniones.css`, que solo se carga en esa ruta. Reusarlas aca daria
    // una lista sin estilo en el panel; cada hoja estiliza su pantalla.
    assert.doesNotMatch(moderacion, /className="opiniones__/);
    assert.match(moderacion, /className="admin-review-text"/);
    assert.match(moderacion, /className="admin-review-avatar"/);
    assert.match(moderacion, /className="admin-review-stars"/);
    assert.match(moderacion, /className="admin-review-shown"/);
  });

  it("y las clases que usa tienen su regla en la hoja del panel", () => {
    for (const clase of [".admin-review-list", ".admin-review-avatar", ".admin-review-stars", ".admin-review-text", ".admin-review-shown", ".admin-review-actions", ".admin-review-toggle", ".admin-review-reply"]) {
      assert.ok(shell.includes(`${clase} {`), `falta la regla ${clase}`);
    }
  });

  it("todo lo que se toca llega al piso de 44", () => {
    for (const selector of [".admin-review-toggle", ".admin-review-reply input"]) {
      const cuerpo = shell.slice(shell.indexOf(`${selector} {`), shell.indexOf("}", shell.indexOf(`${selector} {`)));
      assert.match(cuerpo, /min-height: var\(--toque\)/, `${selector} sin piso`);
    }
  });

  it("va justo despues del soporte", () => {
    // Son las dos bandejas de "alguien dijo algo y hay que contestarle o decidir que hacer".
    const posicion = panel.indexOf("<AdminReviews");
    const soporte = panel.indexOf("<AdminSupportPanel");
    const legal = panel.indexOf("<AdminLegalAuditPanel");
    assert.ok(soporte > 0 && posicion > soporte && posicion < legal);
  });
});
