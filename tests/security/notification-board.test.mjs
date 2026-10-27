import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";

import { armarBandeja, deduplicarSujetos, textoDeEdad, tiposDeTrabajoDelAdministrador } from "../../lib/notifications/aging.ts";
import { notificationFamilias, notificationFamiliasPanel } from "../../lib/notifications/icons.ts";
import { notificationRegistry, notificationSectionNames, notificationSections } from "../../lib/notifications/registry.ts";

const read = (ruta) => readFileSync(ruta, "utf8").replace(/\r\n/g, "\n");

/** El valor de una constante de texto exportada, o null si no esta. */
function constanteDe(texto, nombre) {
  const coincidencia = texto.match(new RegExp(`export const ${nombre} = "([^"]+)"`));
  return coincidencia ? coincidencia[1] : null;
}

const ahora = new Date("2026-09-25T12:00:00.000Z");

describe("la bandeja del panel", () => {
  it("cuenta asuntos y no filas, porque el mismo aviso le llega a cada administrador", () => {
    // El buzon guarda una fila por administrador. Contar filas mostraria el doble de trabajo
    // del que hay, y un numero que no es cierto deja de mirarse.
    const filas = [
      { id: "a", notification_type: "admin_venue_pending", title: "Cancha nueva", created_at: "2026-09-20T12:00:00.000Z" },
      { id: "b", notification_type: "admin_venue_pending", title: "Cancha nueva", created_at: "2026-09-20T12:00:00.000Z" },
      { id: "c", notification_type: "admin_venue_pending", title: "Otra cancha", created_at: "2026-09-20T12:00:00.000Z" }
    ];

    assert.equal(deduplicarSujetos(filas).length, 2, "dos administradores con el mismo aviso son un asunto");
    const bandeja = armarBandeja(notificationRegistry, notificationFamiliasPanel, filas, ahora);
    assert.equal(bandeja.total, 2);
  });

  it("dice hace cuanto espera como lo diria una persona", () => {
    assert.equal(textoDeEdad(0), "Entro hoy");
    assert.equal(textoDeEdad(1), "Espera desde ayer");
    assert.equal(textoDeEdad(4), "Espera hace 4 dias");
    assert.equal(textoDeEdad(Number.NaN), "Entro hoy");
    assert.equal(textoDeEdad(-3), "Entro hoy");
  });

  it("lista solo trabajo del panel: lo de la propia persona no entra", () => {
    const bandeja = armarBandeja(
      notificationRegistry,
      notificationFamiliasPanel,
      [
        { notification_type: "admin_payment_request", title: "Comprobante de Rayo", created_at: "2026-09-24T12:00:00.000Z" },
        { notification_type: "match_score", title: "Cambio el marcador", created_at: "2026-09-01T12:00:00.000Z" },
        { notification_type: "campaign", title: "Novedad de Fulbito", created_at: "2026-09-01T12:00:00.000Z" },
        // Un tipo que no esta en el contrato no puede inventarse: no se muestra.
        { notification_type: "tipo_que_no_existe", title: "Fantasma", created_at: "2026-09-01T12:00:00.000Z" }
      ],
      ahora
    );

    assert.equal(bandeja.total, 1);
    assert.equal(bandeja.grupos.length, 1);
    assert.equal(bandeja.grupos[0].seccion, "comercial");
    assert.equal(bandeja.grupos[0].filas[0].titulo, "Comprobante de Rayo");
  });

  it("ordena por antiguedad: lo que mas espero es lo que mas urge", () => {
    const bandeja = armarBandeja(
      notificationRegistry,
      notificationFamiliasPanel,
      [
        { notification_type: "admin_venue_pending", title: "Cancha de ayer", created_at: "2026-09-24T12:00:00.000Z" },
        { notification_type: "support_request", title: "Consulta vieja", created_at: "2026-09-05T12:00:00.000Z" },
        { notification_type: "admin_store_pending", title: "Comercio de la semana pasada", created_at: "2026-09-18T12:00:00.000Z" }
      ],
      ahora
    );

    // Adentro de cada grupo, del mas viejo al mas nuevo.
    for (const grupo of bandeja.grupos) {
      const edades = grupo.filas.map((fila) => fila.dias);
      assert.deepEqual(edades, [...edades].sort((a, b) => b - a), `${grupo.seccion}: los renglones van del mas viejo al mas nuevo`);
    }

    // Y los grupos, por su asunto mas viejo: agrupar no puede romper la promesa del titulo.
    // Con el orden por cantidad, contenido (dos asuntos de 1 y 7 dias) iria arriba de la
    // consulta de 20 dias, que es justo lo que la bandeja existe para evitar.
    const masViejos = bandeja.grupos.map((grupo) => grupo.filas[0].dias);
    assert.deepEqual(masViejos, [...masViejos].sort((a, b) => b - a));
    assert.equal(bandeja.grupos[0].seccion, "operacion");
    assert.equal(bandeja.grupos[0].filas[0].titulo, "Consulta vieja");
    assert.equal(bandeja.grupos[0].filas[0].edad, "Espera hace 20 dias");
  });

  it("no mezcla los mundos: cada seccion es un grupo y lo de plata no se junta con lo de fichas", () => {
    const bandeja = armarBandeja(
      notificationRegistry,
      notificationFamiliasPanel,
      [
        { notification_type: "admin_payment_request", title: "Comprobante", created_at: "2026-09-20T12:00:00.000Z" },
        { notification_type: "admin_professor_pending", title: "Ficha de Nico", created_at: "2026-09-20T12:00:00.000Z" },
        { notification_type: "admin_contact_message", title: "Consulta nueva en la web", created_at: "2026-09-20T12:00:00.000Z" }
      ],
      ahora
    );

    for (const grupo of bandeja.grupos) {
      for (const fila of grupo.filas) {
        assert.equal(fila.seccion, grupo.seccion, "un renglon no puede estar en el grupo de otra seccion");
        assert.notEqual(fila.seccion, "app", "un aviso de la app no es trabajo del panel");
      }
    }
    // Comercial (la plata) y contenido (las fichas) son grupos distintos, aunque tengan la
    // misma cantidad de asuntos.
    const secciones = bandeja.grupos.map((grupo) => grupo.seccion).sort();
    assert.deepEqual(secciones, ["comercial", "contenido", "operacion"]);
  });

  it("una bandeja de sesenta cosas no se usa: se recorta y dice cuanto hay en total", () => {
    const filas = Array.from({ length: 40 }, (_, indice) => ({
      id: `n-${indice}`,
      notification_type: "admin_venue_pending",
      title: `Cancha ${indice}`,
      created_at: new Date(ahora.getTime() - (indice + 1) * 24 * 60 * 60 * 1000).toISOString()
    }));

    const bandeja = armarBandeja(notificationRegistry, notificationFamiliasPanel, filas, ahora, 12);
    assert.equal(bandeja.total, 40);
    assert.equal(bandeja.mostradas, 12);
    assert.equal(bandeja.grupos[0].filas.length, 12);
    // El recorte se queda con los mas viejos: si recortara por otro criterio, lo urgente
    // seria justo lo que no se ve.
    assert.equal(bandeja.grupos[0].filas[0].titulo, "Cancha 39");
    assert.equal(bandeja.alDia, false);

    const todos = armarBandeja(notificationRegistry, notificationFamiliasPanel, filas, ahora, 100);
    assert.equal(todos.mostradas, 40);
    assert.equal(todos.total, 40);
  });

  it("distingue el vacio real del vacio por filtro", () => {
    const vacia = armarBandeja(notificationRegistry, notificationFamiliasPanel, [], ahora);
    assert.equal(vacia.alDia, true);
    assert.equal(vacia.total, 0);
    assert.deepEqual(vacia.grupos, []);

    // Avisos que existen pero no son trabajo del panel: no es "estas al dia", es que aca no
    // hay nada de esto. La pantalla lo dice con la lista vacia, y el contador dice 0.
    const soloDeLaApp = armarBandeja(
      notificationRegistry,
      notificationFamiliasPanel,
      [{ notification_type: "match_score", title: "Marcador", created_at: "2026-09-01T12:00:00.000Z" }],
      ahora
    );
    assert.equal(soloDeLaApp.alDia, true);
  });

  it("el rotulo y el boton salen de la tabla del panel, no de la de la persona", () => {
    const bandeja = armarBandeja(
      notificationRegistry,
      notificationFamiliasPanel,
      [{ notification_type: "admin_professor_pending", title: "Ficha de Nico", created_at: "2026-09-20T12:00:00.000Z" }],
      ahora
    );

    const fila = bandeja.grupos[0].filas[0];
    // La ficha de un profe es trabajo del panel: se dice "Fichas", no "Tu perfil".
    assert.equal(fila.etiqueta, "Fichas");
    assert.equal(fila.accion, "Ver la ficha");
    assert.notEqual(fila.etiqueta, notificationFamilias.perfil.etiqueta, "el rotulo de la persona no sirve en el panel");
  });

  it("el destino del renglon es el del contrato, no uno escrito de nuevo", () => {
    const bandeja = armarBandeja(
      notificationRegistry,
      notificationFamiliasPanel,
      [
        { notification_type: "admin_venue_pending", title: "Cancha", created_at: "2026-09-20T12:00:00.000Z" },
        { notification_type: "support_request", title: "Consulta", created_at: "2026-09-20T12:00:00.000Z" }
      ],
      ahora
    );

    for (const grupo of bandeja.grupos) {
      for (const fila of grupo.filas) {
        assert.equal(fila.destino, notificationRegistry[fila.tipo].ruta);
      }
    }
    // Y la vista lo pasa por el guardian que decide si ese destino sirve desde aca.
    const componente = read("components/admin-daily-board.tsx");
    assert.match(componente, /destinoDeAviso\(fila\.destino, rutaDeLaBandeja\)/);
    assert.match(componente, /const rutaDeLaBandeja = "\/admin";/);
    assert.doesNotMatch(componente, /href="\//, "la bandeja no puede escribir una ruta a mano");
  });
});

describe("las dos tablas de familias y los nombres de las secciones", () => {
  it("tienen exactamente las mismas familias, para que ninguna quede sin rotulo", () => {
    assert.deepEqual(Object.keys(notificationFamiliasPanel).sort(), Object.keys(notificationFamilias).sort());
  });

  it("cada familia del panel tiene rotulo y boton, y cada trabajo tiene familia con rotulo", () => {
    for (const [familia, textos] of Object.entries(notificationFamiliasPanel)) {
      assert.ok(textos.etiqueta.trim().length > 1, `${familia}: le falta el rotulo del panel`);
      assert.ok(textos.accion.trim().length > 1, `${familia}: le falta el texto del boton`);
    }

    // Ningun renglon puede caer al texto de emergencia: si un tipo de trabajo tiene una
    // familia sin rotulo en el panel, la bandeja mostraria el asunto crudo.
    const bandeja = armarBandeja(
      notificationRegistry,
      notificationFamiliasPanel,
      tiposDeTrabajoDelAdministrador(notificationRegistry).map((tipo, indice) => ({
        id: `t-${indice}`,
        notification_type: tipo,
        title: `Asunto ${indice}`,
        created_at: "2026-09-20T12:00:00.000Z"
      })),
      ahora,
      100
    );

    assert.equal(bandeja.total, tiposDeTrabajoDelAdministrador(notificationRegistry).length);
    for (const grupo of bandeja.grupos) {
      for (const fila of grupo.filas) {
        assert.notEqual(fila.etiqueta, notificationRegistry[fila.tipo].asunto, `${fila.tipo}: cayo al texto de emergencia`);
      }
    }
  });

  it("cada seccion tiene nombre, y la barra del panel usa el mismo", () => {
    for (const seccion of notificationSections) {
      assert.ok((notificationSectionNames[seccion] || "").trim().length > 1, `${seccion}: le falta el nombre`);
    }

    // La barra y la bandeja nombran las mismas secciones: con dos listas, una cambia y la otra
    // sigue diciendo lo viejo.
    const shell = read("components/admin-shell-nav.tsx");
    assert.match(shell, /notificationSectionNames\.operacion/);
    assert.match(shell, /notificationSectionNames\.comercial/);
    assert.match(shell, /notificationSectionNames\.contenido/);
    assert.doesNotMatch(shell, /grupo: "Operacion"/);
  });
});

describe("la sincronizacion entre el emisor, el contrato y la pantalla", () => {
  it("los destinos de los avisos de plata coinciden con los del emisor", () => {
    // Los tres avisos que emite `payment-fulfillment.ts` y el formulario de contacto tienen su
    // direccion escrita en `templates.ts`. Si el contrato y el emisor dicen cosas distintas,
    // el aviso lleva a un lugar y la bandeja a otro.
    const templates = read("lib/notifications/templates.ts");
    const pagos = constanteDe(templates, "adminPaymentsUrl");
    assert.ok(pagos, "no se encontro adminPaymentsUrl");
    assert.equal(notificationRegistry.admin_payment_amount_mismatch.ruta, pagos);
    assert.equal(notificationRegistry.admin_payment_activation_pending.ruta, pagos);
    assert.equal(notificationRegistry.admin_payment_request.ruta, pagos);

    assert.equal(notificationRegistry.admin_contact_message.ruta, constanteDe(templates, "adminContactUrl"));
    assert.equal(notificationRegistry.admin_professor_pending.ruta, constanteDe(templates, "adminProfessorsUrl"));
    assert.equal(notificationRegistry.admin_pendientes_sistema.ruta, constanteDe(templates, "adminPanelUrl"));
  });

  it("la consulta del panel sale del contrato y no de una lista escrita a mano", () => {
    const page = read("app/admin/page.tsx");
    assert.match(page, /\.in\("notification_type", tiposDeTrabajoDelAdministrador\(notificationRegistry\)\)/);
    // El candado: si alguien vuelve a escribir los tipos a mano, la lista se despega del
    // contrato y un tipo nuevo deja de llegar a la pantalla.
    assert.doesNotMatch(page, /\.in\("notification_type", \[\s*"admin_/);
  });

  it("los tres avisos que faltaban estan declarados, asi que no desaparecen de la bandeja", () => {
    // Los emite `payment-fulfillment.ts` y `app/contacto/actions.ts`. Sin contrato, la bandeja
    // los descarta en silencio: plata cobrada sin beneficio entregado, invisible.
    for (const tipo of ["admin_payment_amount_mismatch", "admin_payment_activation_pending", "admin_contact_message"]) {
      const contrato = notificationRegistry[tipo];
      assert.ok(contrato, `${tipo}: tiene que estar en el contrato`);
      assert.ok(contrato.asunto.trim().length > 3, `${tipo}: le falta el asunto`);
      assert.notEqual(contrato.seccion, "app", `${tipo}: es trabajo del panel`);
    }
  });

  it("la campanita no vuelve a rotular todo como pago", () => {
    const campanita = read("components/admin-realtime-notifications.tsx");
    assert.match(campanita, /etiquetaDeFamilia\(notification\)/);
    assert.match(campanita, /notificationFamiliasPanel\[notificationFamilyFor\(/);
    assert.doesNotMatch(campanita, /notification_type === "support_request" \? "Soporte" : "Pago"/);
    // El encabezado nombraba solo pagos y soporte, que eran los dos unicos tipos que llegaban.
    // Se mira el marcado y no el archivo: el comentario que explica el cambio lo nombra, y una
    // prueba que prohibe la palabra prohibiria tambien explicarla.
    assert.match(campanita, /<strong>Trabajo del panel<\/strong>/);
    assert.doesNotMatch(campanita, /<strong>Pagos y soporte<\/strong>/);
    assert.doesNotMatch(campanita, /Sin pagos ni soporte pendientes/);
  });

  it("el panel abre con la bandeja y no con la portada de secciones", () => {
    const panel = read("components/admin-payments-panel.tsx");
    assert.match(panel, /<AdminDailyBoard ahora=\{ahora\} filas=\{userNotifications\} \/>/);
    // La portada se fue: los cuatro destinos de sus botones siguen a un toque en la barra de
    // secciones de la misma pagina. Se mira el marcado, no el archivo: el comentario que deja
    // constancia de la mudanza nombra la portada, y eso esta bien que este.
    assert.doesNotMatch(panel, /admin-hero admin-hero--ops/);
    assert.doesNotMatch(panel, /<h1>Operaciones Fulbito<\/h1>/);
    assert.doesNotMatch(panel, /<span>Central de mando<\/span>/);

    const page = read("app/admin/page.tsx");
    assert.match(page, /ahora=\{new Date\(\)\.toISOString\(\)\}/);
  });

  it("los cuatro destinos de la portada siguen alcanzables desde la barra de la pagina", () => {
    // Sacar la portada no puede dejar nada inalcanzable: es la regla del contrato aplicada al
    // propio cambio.
    const panel = read("components/admin-payments-panel.tsx");
    for (const ancla of ["#monitor-pagos", "#pagos", "#soporte", "#resultados"]) {
      assert.ok(panel.includes(`href: "${ancla}"`), `${ancla} tiene que seguir en la barra de secciones`);
    }
  });

  it("la bandeja se ve como parte del panel: usa los tokens y no valores sueltos", () => {
    const css = read("app/admin/admin-shell.css");
    assert.match(css, /\.admin-board \{/);
    assert.match(css, /\.admin-board__fila \{/);
    assert.match(css, /\.admin-board__accion \{/);
    // El boton del renglon es alcanzable con el pulgar: el minimo de 24px de WCAG 2.2 se
    // cumple con margen, y en el telefono ocupa el ancho del renglon.
    const boton = css.slice(css.indexOf(".admin-board__accion {"), css.indexOf(".admin-board__accion {") + 320);
    assert.match(boton, /min-height: 42px/);
    assert.match(css, /"accion accion"/);
    // Con ancho suficiente los cuatro datos entran en una linea.
    assert.match(css, /grid-template-areas: "icono etiqueta titulo edad accion"/);
  });
});
