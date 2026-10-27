import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { destinoDeAviso } from "../../lib/notifications/destination.ts";
import { notificationRouteOf } from "../../lib/notifications/registry.ts";
import { supportReplyForUser } from "../../lib/notifications/templates.ts";

const read = (ruta) => readFileSync(ruta, "utf8").replace(/\r\n/g, "\n");

const vivo = read("lib/support/live.ts");
const modal = read("components/account-modals.tsx");
const panel = read("components/admin-payments-panel.tsx");
const menu = read("components/user-menu.tsx");
const migracion = read("supabase/migrations/20260926120000_soporte_en_vivo.sql");
const registro = read("lib/notifications/registry.ts");

describe("el hilo de soporte se actualiza solo", () => {
  it("las dos tablas del hilo estan en la publicacion de Realtime", () => {
    // Sin esto, Realtime no entrega nada y el canal queda mudo sin ningun error para mirar.
    assert.match(migracion, /alter publication supabase_realtime add table public\.support_messages;/);
    assert.match(migracion, /alter publication supabase_realtime add table public\.support_tickets;/);
    // Y no se agrega dos veces si ya estaba.
    assert.match(migracion, /where pubname = 'supabase_realtime'/);
  });

  it("el canal se abre CON la sesion puesta, antes de suscribirse", () => {
    // La leccion de `lib/notifications/live.ts`: un canal abierto sin token evalua las politicas
    // como `anon`, descarta cada fila en silencio y no hay error que mirar. Tiene que ser antes
    // de `subscribe()`.
    const autenticacion = vivo.indexOf("await autenticar(supabase)");
    const suscripcion = vivo.indexOf(".subscribe()");
    assert.ok(autenticacion > 0 && suscripcion > 0);
    assert.ok(autenticacion < suscripcion, "el token va antes de suscribirse");
    assert.match(vivo, /await cliente\.realtime\.setAuth\(token\)/);
  });

  it("hay un dueño por clave, no un canal por componente", () => {
    // Dos componentes escuchando lo mismo abrian dos canales identicos, y Realtime deduplicaba uno.
    assert.match(vivo, /const registros = new Map<string, Registro>\(\);/);
    assert.match(vivo, /if \(actual\.avisos\.size > 0\) return;/);
    assert.match(vivo, /void cliente\.removeChannel\(canal as never\)/);
  });

  it("escucha los mensajes sin filtro, y el recorte lo hace la politica de fila", () => {
    // Un filtro por ticket obligaria a un canal por ticket: tres consultas abiertas serian tres
    // canales para lo mismo. `support_messages` ya deja ver solo los tickets propios -o todos,
    // para un administrador-.
    assert.match(vivo, /\{ event: "\*", schema: "public", table: "support_messages" \}/);
    assert.ok(!/filter: `ticket_id/.test(vivo), "no se filtra por ticket");
  });

  it("ademas de Realtime hay un repaso, porque el canal puede no estar disponible", () => {
    // El piso: si la tabla no esta en la publicacion o el canal no abre, igual se sincroniza.
    assert.match(vivo, /export const segundosDeRepasoDeSoporte = 25;/);
    assert.match(vivo, /setInterval\(\(\) => repartir\(registro\), segundosDeRepasoDeSoporte \* 1000\)/);
    assert.match(vivo, /clearInterval\(actual\.reloj\)/);
  });

  it("un evento no se fusiona a mano: se vuelve a leer el hilo", () => {
    // Fusionar el payload obligaria a la pantalla a decidir si esa fila ya estaba, si llego antes
    // o despues, y que hacer con una baja sin cuerpo. Una consulta ya sabe todo eso.
    assert.match(vivo, /\(\) => repartir\(registro\)/);
  });
});

describe("el usuario puede responder, siempre", () => {
  it("el formulario de respuesta no se esconde cuando la consulta esta cerrada", () => {
    // Un cierre no es un punto final, y el trigger de la base ya reabre el ticket cuando el
    // mensaje no es de un administrador. Esconder el formulario obligaba a abrir una consulta
    // nueva por cada respuesta y el equipo perdia el hilo.
    const formularios = modal.match(/<form onSubmit=\{\(event\) => sendReply\(event, ticket\)\}>/g) ?? [];
    assert.equal(formularios.length, 1, "tiene que haber un solo formulario de respuesta");
    assert.doesNotMatch(
      modal,
      /\{ticket\.status !== "closed" \? \(\s*<form onSubmit=\{\(event\) => sendReply/,
      "el formulario no puede quedar detras del estado"
    );
    // Y dice que va a reabrir: responder a algo cerrado no puede ser una sorpresa.
    assert.match(modal, /ticket\.status === "closed" \? "Responder y reabrir la consulta" : "Agregar respuesta"/);
    assert.match(modal, /aria-label=\{ticket\.status === "closed" \? "Responder y reabrir la consulta" : "Responder soporte"\}/);
  });

  it("cerrar sigue siendo del usuario, y solo con la consulta abierta", () => {
    assert.match(modal, /\{ticket\.status !== "closed" \? \(\s*<button className="support-ticket__close"/);
  });

  it("el panel del usuario relee el hilo con cada cambio", () => {
    assert.match(modal, /import \{ subscribeToSupportChanges \} from "@\/lib\/support\/live";/);
    assert.match(modal, /subscribeToSupportChanges\(`persona:\$\{userId\}`, \(\) => void refrescar\(\)\)/);
    // El id y no el objeto: con el objeto, cada render del padre cerraria y reabriria el canal.
    assert.match(modal, /const userId = user\?\.id \?\? "";/);
    assert.match(modal, /\}, \[userId\]\);/);
    // Lee las dos tablas: los mensajes traen el texto y los tickets el estado.
    assert.match(modal, /supabase\.from\("support_tickets"\)\.select\("\*"\)\.order\("last_message_at"/);
    assert.match(modal, /supabase\.from\("support_messages"\)\.select\("\*"\)\.order\("created_at"/);
  });

  it("el panel del administrador tambien, con su propia clave", () => {
    // Son dos pantallas distintas mirando la misma tabla: no pueden compartir canal.
    assert.match(panel, /subscribeToSupportChanges\(`admin:\$\{adminId\}`, \(\) => void refrescar\(\)\)/);
    assert.match(panel, /const refrescar = useCallback\(async \(\) => \{/);
  });
});

describe("el aviso de respuesta lleva a la conversacion", () => {
  it("el contrato declara un destino, y no es la pantalla donde la persona ya esta", () => {
    assert.equal(notificationRouteOf("support_reply"), "/app#soporte");
    assert.notEqual(notificationRouteOf("support_reply"), "/app");
    assert.doesNotMatch(registro, /sinDestinoPor: "El hilo de soporte se lee en el panel de cuenta/);
  });

  it("el destino que declara el contrato sobrevive el filtro que decide si se muestra el boton", () => {
    // Es la prueba de verdad: `destinoDeAviso` es lo que la campanita usa para decidir si hay
    // boton. Si devolviera null, el aviso llegaria sin forma de ir a leerlo.
    assert.equal(destinoDeAviso("/app#soporte", "/app"), "/app#soporte");
    // Y sigue descartando lo que no lleva a ningun lado.
    assert.equal(destinoDeAviso("/app", "/app"), null);
    assert.equal(destinoDeAviso("/", "/app"), "/");
  });

  it("el emisor manda la misma ruta que el contrato", () => {
    assert.equal(supportReplyForUser({ reply: "Listo", ticketId: "t1", title: "Cancha" }).actionUrl, "/app#soporte");
  });

  it("el emisor de la base tambien, y los avisos ya guardados se arreglan", () => {
    // La campanita navega con el `action_url` guardado, no con el contrato: si el trigger siguiera
    // escribiendo `/`, el arreglo del contrato no llegaria a nadie.
    const trigger = migracion.slice(migracion.indexOf("create or replace function app_private.notify_support_message"));
    assert.match(trigger, /'\/app#soporte',/);
    assert.doesNotMatch(trigger, /^\s*'\/',$/m);
    assert.match(migracion, /update public\.user_notifications\s*\nset action_url = '\/app#soporte'\s*\nwhere notification_type = 'support_reply'/);
  });

  it("la app abre el panel cuando llega con el ancla", () => {
    // El aviso lleva a `/app#soporte`: sin esta mitad, la persona aterriza en la app y tiene que
    // buscar el boton de soporte para encontrar la respuesta que el aviso le anuncio.
    assert.match(menu, /if \(window\.location\.hash !== "#soporte"\) return;/);
    assert.match(menu, /setSupportOpen\(true\);/);
    // Y el ancla se limpia: si quedara, recargar volveria a abrir el panel.
    assert.match(menu, /window\.history\.replaceState\(null, "", `\$\{window\.location\.pathname\}\$\{window\.location\.search\}`\)/);
  });
});
