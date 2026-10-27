import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { destinoDeAviso, esTabDeAviso } from "../../lib/notifications/destination.ts";
import { notificationBadge, notificationIconFor, notificationIcons } from "../../lib/notifications/icons.ts";
import {
  buildPushPayload,
  isDeliverableNotification,
  isExpiredSubscription,
  pushBodyLimit,
  pushDiagnostic,
  pushScope,
  readablePushError,
  resolvePushConfig,
  safePushUrl,
  truncatePushBody
} from "../../lib/push-notifications.ts";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

describe("claves del push", () => {
  it("no habilita el envio sin las dos claves", () => {
    assert.equal(resolvePushConfig({}), null);
    assert.equal(resolvePushConfig({ VAPID_PUBLIC_KEY: "solo-la-publica" }), null);
    assert.equal(resolvePushConfig({ VAPID_PRIVATE_KEY: "solo-la-privada" }), null);
  });

  it("junta las dos claves y usa el buzon de Fulbito como contacto", () => {
    const config = resolvePushConfig({ VAPID_PUBLIC_KEY: "pub", VAPID_PRIVATE_KEY: "priv" });
    assert.equal(config.publicKey, "pub");
    assert.equal(config.privateKey, "priv");
    assert.match(config.subject, /^mailto:/);
  });

  it("reporta cual falta cuando no esta configurado", () => {
    const diagnostic = pushDiagnostic({ VAPID_PUBLIC_KEY: "pub" });
    assert.equal(diagnostic.configured, false);
    assert.deepEqual(diagnostic.missing, ["VAPID_PRIVATE_KEY"]);
    assert.equal(pushDiagnostic({ VAPID_PUBLIC_KEY: "p", VAPID_PRIVATE_KEY: "s" }).configured, true);
  });

  it("nunca expone la clave privada al navegador", () => {
    // La publica puede viajar al navegador (la necesita para suscribirse), pero
    // se la damos por API. Con un NEXT_PUBLIC_ las dos terminarian en el bundle.
    const sources = [
      "components/push-permission-button.tsx",
      "components/user-menu.tsx",
      "components/admin-emails-panel.tsx",
      "app/api/push/subscribe/route.ts"
    ];
    for (const file of sources) {
      assert.doesNotMatch(read(file), /NEXT_PUBLIC_VAPID/, `${file} publica una clave VAPID en el bundle`);
    }

    // La privada la lee un solo lugar, y es del servidor.
    const readers = ["lib/push-notifications.ts", "lib/push-server.ts", "app/api/push/dispatch/route.ts", "app/api/cron/push/route.ts"];
    const withPrivate = readers.filter((file) => /VAPID_PRIVATE_KEY/.test(read(file)));
    assert.deepEqual(withPrivate, ["lib/push-notifications.ts"]);
  });
});

describe("armado del aviso", () => {
  const message = { id: "abc-123", user_id: "user-1", title: "Tu partido arranca", body: "Hoy 19:30 en la cancha 3", action_url: "/torneos" };

  it("arma la forma exacta que lee el service worker", () => {
    const payload = buildPushPayload(message);
    // Si cambia una clave aca hay que cambiarla tambien en readPushPayload de
    // public/sw.js: por eso el test compara las dos puntas.
    // El contrato crecio a proposito: ademas de lo que se muestra, el payload lleva
    // como se muestra (prioridad, vibracion, si espera, botones). Sigue siendo un
    // contrato de dos puntas y esta prueba lo sigue comparando entero: si se agrega
    // una clave aca y no se lee alla, falla.
    assert.deepEqual(Object.keys(payload).sort(), [
      "actions",
      "badge",
      "body",
      "icon",
      "priority",
      "renotify",
      "requireInteraction",
      "tag",
      "title",
      "url",
      "vibrate"
    ]);
    const sw = read("public/sw.js");
    for (const key of [
      "title",
      "body",
      "icon",
      "badge",
      "tag",
      "url",
      "priority",
      "requireInteraction",
      "vibrate",
      "actions",
      "renotify"
    ]) {
      assert.match(sw, new RegExp(`payload\\.${key}`), `el service worker no lee payload.${key}`);
    }
  });

  it("le da presentacion de aviso importante a lo que pide accion", () => {
    // Sin vibracion ni "quedate en pantalla", un aviso urgente se pierde entre los
    // demas y parece que no llego.
    const urgent = buildPushPayload({ ...message, priority: "high" });
    assert.equal(urgent.priority, "high");
    assert.equal(urgent.requireInteraction, true);
    assert.ok(urgent.vibrate.length >= 3);
    assert.equal(urgent.renotify, true);
    assert.deepEqual(urgent.actions.map((item) => item.action), ["open", "later"]);

    const quiet = buildPushPayload({ ...message, priority: "low" });
    assert.equal(quiet.requireInteraction, false);
    assert.deepEqual(quiet.vibrate, []);
  });

  it("no le pone botones a un aviso que no lleva a ningun lado", () => {
    const payload = buildPushPayload({ id: "x", user_id: "u", title: "t", body: "b" });
    assert.equal(payload.url, "/");
    assert.deepEqual(payload.actions, []);
  });

  it("reemplaza lo informativo del mismo grupo en vez de apilarlo", () => {
    // Si todos los avisos se apilan, la bandeja se llena de ruido y la persona apaga
    // las notificaciones. Si todos se reemplazan, un aviso urgente desaparece cuando
    // llega el siguiente.
    const primero = buildPushPayload({ ...message, priority: "normal" }, { group: "professor_verified" });
    const segundo = buildPushPayload({ ...message, id: "otro", priority: "normal" }, { group: "professor_verified" });
    assert.equal(primero.tag, segundo.tag);

    const urgente = buildPushPayload({ ...message, id: "uno", priority: "high" }, { group: "professor_verified" });
    const otroUrgente = buildPushPayload({ ...message, id: "dos", priority: "high" }, { group: "professor_verified" });
    assert.notEqual(urgente.tag, otroUrgente.tag);
  });

  it("no deja que el aviso de una persona reemplace al de otra", () => {
    // La etiqueta de una notificacion se compara POR ORIGEN, no por cuenta. En un
    // dispositivo compartido (dos personas que usan el mismo navegador), dos avisos
    // con la misma etiqueta se pisan: la segunda persona termina viendo el aviso de
    // la primera. Por eso la etiqueta lleva la huella del destinatario.
    const deAna = buildPushPayload({ ...message, user_id: "ana-1", priority: "normal" }, { group: "professor_verified" });
    const deBeto = buildPushPayload({ ...message, user_id: "beto-2", priority: "normal" }, { group: "professor_verified" });
    assert.notEqual(deAna.tag, deBeto.tag, "dos personas distintas comparten etiqueta de aviso");

    // Y para la MISMA persona, si: lo informativo del mismo tipo se reemplaza.
    const deAnaOtro = buildPushPayload(
      { ...message, id: "otro-aviso", user_id: "ana-1", priority: "normal" },
      { group: "professor_verified" }
    );
    assert.equal(deAna.tag, deAnaOtro.tag);
  });

  it("no expone el identificador de la cuenta en la etiqueta", () => {
    const userId = "d4d46dea-1d2e-4123-8bf9-fb8ecd97c4c8";
    const payload = buildPushPayload({ ...message, user_id: userId, priority: "normal" }, { group: "account" });
    assert.doesNotMatch(payload.tag, /d4d46dea/);
    assert.doesNotMatch(payload.tag, /[^a-z0-9_-]/, "la etiqueta tiene caracteres que el sistema no espera");

    // Estable para la misma persona y distinta para otra: es lo unico que necesita.
    assert.equal(pushScope(userId), pushScope(userId));
    assert.notEqual(pushScope(userId), pushScope("otra-cuenta"));
    assert.equal(pushScope(""), "");
  });

  it("completa lo que falta en vez de mandar vacio", () => {
    const payload = buildPushPayload({ id: "x", user_id: "u", title: "  ", body: "" });
    assert.equal(payload.title, "Fulbito Arena");
    assert.ok(payload.body.length > 0);
    assert.equal(payload.icon, notificationIcons.pelota);
  });

  it("el aviso sale con la pelota, no con el icono cuadrado de la app", () => {
    // El icono de la app es un recuadro: en la notificacion se veia como un cuadro oscuro,
    // no como Fulbito. La pelota se lee a cualquier tamano.
    const payload = buildPushPayload(message);
    assert.equal(payload.icon, notificationIcons.pelota);

    // Y el globito de la barra de estado va aparte y en silueta: Android lo pinta de un
    // color plano usando solo la transparencia, asi que una pelota llena es una mancha.
    assert.equal(payload.badge, notificationBadge);
    assert.notEqual(payload.icon, payload.badge);

    // Los dos archivos tienen que existir de verdad: un aviso que apunta a una imagen que
    // no esta sale sin imagen.
    for (const archivo of ["public/assets/notification-pelota.png", "public/assets/notification-badge.png"]) {
      assert.ok(existsSync(join(root, archivo)), `falta ${archivo}`);
    }
  });

  it("cada tema tiene su icono, y el archivo existe de verdad", () => {
    // El icono tiene que decir de que se trata antes de leer. Si todos los temas comparten
    // un icono, un pago aprobado y una respuesta de soporte se ven iguales en la bandeja.
    const casos = {
      payment_approved: "notification-pago",
      admin_payment_amount_mismatch: "notification-pago",
      renewal_expiring: "notification-pago",
      professor_status_changed: "notification-perfil",
      support_reply: "notification-soporte",
      admin_contact_message: "notification-mensaje",
      venue_status_changed: "notification-cancha",
      store_status_changed: "notification-tienda",
      // Un amistoso es un partido: va la pelota, no la gente.
      friendly_accepted: "notification-pelota",
      player_suspended: "notification-recordatorio",
      campaign: "notification-novedad",
      result_submitted: "notification-pelota",
      tournament_team_registered: "notification-pelota"
    };
    for (const [tipo, esperado] of Object.entries(casos)) {
      const icono = notificationIconFor(tipo, null);
      // La direccion lleva version (`?v=`) para romper el cache viejo del telefono: aca se
      // compara el archivo, no la version.
      assert.equal(String(icono).split("?")[0], `/assets/${esperado}.png`, `${tipo} tendria que usar ${esperado}`);
      assert.ok(existsSync(join(root, "public", String(icono).split("?")[0])), `falta el archivo ${icono}`);
    }
  });

  it("un aviso no puede quedar sin icono nunca", () => {
    // Un tipo nuevo, un tipo vacio o un tipo desconocido tienen que caer en algo que exista.
    assert.equal(notificationIconFor("tipo_que_no_existe_todavia", null), notificationIcons.pelota);
    assert.equal(notificationIconFor(null, null), notificationIcons.pelota);
    assert.equal(notificationIconFor(undefined, undefined), notificationIcons.pelota);
    assert.equal(notificationIconFor("", "promo"), notificationIcons.novedad);
    assert.equal(notificationIconFor("", "social"), notificationIcons.gente);
    assert.ok(existsSync(join(root, "public", "assets", "notification-pelota.png")));
  });

  it("un aviso no puede llevar a la pantalla donde la persona ya esta", () => {
    // MEDIDO EN PRODUCCION, en la campanita del telefono: los avisos de bienvenida y el pedido
    // de opinion tenian `action_url = '/app'`, que es exactamente la pantalla donde vive la
    // campanita. El boton "Abrir" no hacia nada, y eso enseña a desconfiar de todos los avisos.
    assert.equal(destinoDeAviso("/app", "/app"), null);
    assert.equal(destinoDeAviso("/app?tab=squad", "/app"), "/app?tab=squad");
    // Una pestaña inventada: el shell la rechaza en silencio y la persona no entiende nada.
    assert.equal(destinoDeAviso("/app?tab=pantalla-inventada", "/app"), null);
    // Otro sitio, o una direccion rara.
    assert.equal(destinoDeAviso("https://otro-sitio.com", "/app"), null);
    assert.equal(destinoDeAviso("//otro-sitio.com", "/app"), null);
    assert.equal(destinoDeAviso("", "/app"), null);
    assert.equal(destinoDeAviso(null, "/app"), null);
    // Y una direccion util se respeta.
    assert.equal(destinoDeAviso("/contacto", "/app"), "/contacto");
    assert.equal(esTabDeAviso("squad"), true);
    assert.equal(esTabDeAviso("canchas"), false);

    // La interfaz usa el ayudante: sin destino util NO se muestra el boton.
    const menu = read("components/user-menu.tsx");
    assert.match(menu, /const destino = destinoDeAviso\(notification\.action_url, rutaActual\)/);
    // Y la base lo normaliza al entrar, para que no vuelva a nacer un boton roto.
    assert.match(read("supabase/migrations/20260925080000_avisos_con_destino_util.sql"), /destino !~ '\^\/'/);
  });

  it("la tarjeta del partido se actualiza sola: una sola, siempre con el ultimo marcador", () => {
    // Lo pedido: el aviso del partido cambia gol a gol y termina con el resultado final. Se
    // logra con la ETIQUETA: misma etiqueta = el sistema reemplaza la anterior en el mismo
    // lugar en vez de apilar una notificacion por gol.
    const carga = read("lib/push-notifications.ts");
    assert.match(carga, /const grupoEstable/);
    assert.match(carga, /grupoEstable && scope/);

    // Y sale desde la TABLA, para que valga por cualquier camino: el panel del organizador,
    // el arbitro o la transmision en vivo. Todos escriben en `matches`.
    const migracion = read("supabase/migrations/20260925060000_live_match_card.sql");
    assert.match(migracion, /create trigger matches_notify_score_changed/);
    assert.match(migracion, /after update on public\.matches/);
    assert.match(migracion, /new\.home_score is not distinct from old\.home_score/);
    assert.match(migracion, /'partido-' \|\| new\.id::text/);
    assert.match(migracion, /from public\.team_members/);
    // Una sola tarjeta por partido: el campo que la agrupa tiene que existir.
    assert.match(migracion, /add column if not exists group_key text/);

    // El reparto tiene que llevar la etiqueta, y traerla en la consulta de lo pendiente.
    const despacho = read("lib/notifications/dispatch.ts");
    assert.match(despacho, /group_key: row\.group_key/);
    assert.match(despacho, /notification_type,category,lane,priority,group_key/);
  });

  it("los permisos se piden al instalar, de a uno y con el motivo delante", () => {
    // Un permiso que se pide tarde no se da: se da cuando la persona entiende para que es y
    // en el momento en que empieza a usar la app. Antes los avisos vivian escondidos detras
    // de la campanita y la mayoria nunca los activaba; el telefono no sonaba nunca.
    const onboarding = read("components/permissions-onboarding.tsx");
    const cliente = read("lib/push-client.ts");

    // Los dos permisos, cada uno con su motivo escrito y su propio boton.
    assert.match(onboarding, /<BellRing size=\{18\} \/>/);
    assert.match(onboarding, /<MapPin size=\{18\} \/>/);
    assert.match(onboarding, /Ninguno es obligatorio/);
    // No pide camara ni microfono: no los usamos.
    assert.doesNotMatch(onboarding, /getUserMedia|mediaDevices/);
    // Se muestra UNA vez, y solo con la app instalada.
    assert.match(onboarding, /fulbito:permisos-v1/);
    assert.match(onboarding, /if \(!estaInstalada\(\)\) return;/);
    // Montado en el layout raiz: si no, la tarjeta no aparece en ningun lado.
    assert.match(read("app/layout.tsx"), /<PermissionsOnboarding \/>/);
    // Y el guardado no puede depender de que se vuelva a pedir el permiso: si la suscripcion
    // ya existe, igual se manda al servidor. Ese fue el fallo silencioso que dejo a dos
    // telefonos con el cartel de "activado" y sin ninguna direccion del lado del servidor.
    assert.match(cliente, /Aunque la suscripcion ya existiera/);
    assert.match(cliente, /const guardado = await guardarEnElServidor\(suscripcion\)/);
  });

  it("el service worker no se mete en pedidos que no son suyos", () => {
    // MEDIDO EN EL TELEFONO: el telefono daba "Failed to fetch" pidiendo su PROPIA api
    // (`/api/push/subscribe`) mientras Supabase contestaba 401 con la misma red. La causa:
    // el manejador de `fetch` interceptaba TODO GET, tambien los de `/api/` y los de otro
    // origen, y si su propio `fetch` fallaba, la aplicacion veia un error con la red sana.
    // Un pedido que el service worker no necesita no puede depender de que su fetch salga
    // bien: lo maneja el navegador.
    const sw = read("public/sw.js");
    assert.match(sw, /function esNuestro\(request\)/);
    assert.match(sw, /if \(!esNuestro\(request\)\) return;/);
    assert.match(sw, /url\.origin !== self\.location\.origin\) return false/);
    assert.match(sw, /url\.pathname\.startsWith\("\/api\/"\)\) return false/);
  });

  it("el tipo del aviso llega hasta el payload, o todo sale con la pelota", () => {
    // MEDIDO EN EL TELEFONO: el push de un pago aprobado y el de una respuesta de soporte
    // llegaron los dos con la pelota, mientras que los mismos avisos mostrados por la app
    // abierta salieron con su icono. La causa: el canal push armaba el mensaje sin
    // `notification_type`, asi que el constructor no tenia con que elegir.
    const canal = read("lib/notifications/channels/push.ts");
    assert.match(canal, /notification_type: target\.notification_type/);
    assert.match(canal, /category: target\.category/);

    const despacho = read("lib/notifications/dispatch.ts");
    assert.match(despacho, /notification_type: row\.notification_type/);
    assert.match(despacho, /category: row\.category/);
    // Y si la consulta no trae las columnas, `row` no las tiene: el eslabon se corta ahi.
    assert.match(despacho, /notification_type,category/);
  });

  it("el push y el aviso con la app abierta eligen el icono con el mismo criterio", () => {
    const payload = buildPushPayload({
      id: "x",
      user_id: "u",
      title: "Se aprobo tu beneficio",
      body: "Ya podes usarlo.",
      notification_type: "payment_approved",
      priority: "high"
    });
    assert.equal(payload.icon, notificationIcons.pago);

    const ayudante = read("lib/notifications/foreground-notification.ts");
    assert.match(ayudante, /notificationIconFor\(notification\.notification_type/);
    // Y el constructor del payload ya no usa el icono fijo para todos.
    assert.doesNotMatch(read("lib/push-notifications.ts"), /icon: pushIcon/);
  });

  it("con la app abierta el aviso va por el service worker", () => {
    // En Chrome de Android `new Notification(...)` NO EXISTE: tira "Illegal constructor.
    // Use ServiceWorkerRegistration.showNotification() instead." y el aviso no aparece
    // nunca. Medido en el telefono. Por eso los dos componentes delegan en el service
    // worker, que es el mismo camino que usa el push.
    for (const componente of ["components/user-menu.tsx", "components/admin-realtime-notifications.tsx"]) {
      const fuente = read(componente);
      assert.doesNotMatch(fuente, /new Notification\(/, `${componente} usa el constructor que en Android no existe`);
      assert.match(fuente, /showSystemNotification\(/, `${componente} tiene que mostrar el aviso por el service worker`);
    }

    const ayudante = read("lib/notifications/foreground-notification.ts");
    assert.match(ayudante, /registro\.showNotification\(/);
    assert.match(ayudante, /navigator\.serviceWorker\?\.getRegistration\(\)/);
  });

  it("le da una etiqueta distinta a cada aviso", () => {
    // La etiqueta es lo que hace que dos avisos distintos no se pisen entre si
    // en la bandeja del telefono.
    const first = buildPushPayload({ ...message, id: "uno" });
    const second = buildPushPayload({ ...message, id: "dos" });
    assert.notEqual(first.tag, second.tag);
  });

  it("solo deja pasar rutas internas", () => {
    assert.equal(safePushUrl("/torneos"), "/torneos");
    assert.equal(safePushUrl("/"), "/");
    assert.equal(safePushUrl(null), "/");
    assert.equal(safePushUrl(""), "/");
    // Una notificacion puede abrir cualquier URL: si se cuela un valor externo,
    // el usuario termina en un sitio ajeno que parece de Fulbito.
    assert.equal(safePushUrl("https://sitio-ajeno.com"), "/");
    assert.equal(safePushUrl("//sitio-ajeno.com"), "/");
    assert.equal(safePushUrl("javascript:alert(1)"), "/");
  });

  it("acorta el cuerpo sin cortar palabras de forma rara", () => {
    assert.equal(truncatePushBody("corto"), "corto");
    assert.equal(truncatePushBody("  con   espacios \n y saltos  "), "con espacios y saltos");
    const long = truncatePushBody("a".repeat(400));
    assert.ok(long.length <= pushBodyLimit);
    assert.ok(long.endsWith("..."));
  });

  it("descarta avisos sin destinatario", () => {
    assert.equal(isDeliverableNotification({ id: "1", user_id: "u", title: "t", body: "b" }), true);
    assert.equal(isDeliverableNotification({ id: "1", user_id: "u", title: "t" }), false);
    assert.equal(isDeliverableNotification({ id: "1", title: "t", body: "b" }), false);
    assert.equal(isDeliverableNotification(null), false);
  });
});

describe("errores del servicio de push", () => {
  it("reconoce una suscripcion vencida", () => {
    // 404 y 410 significan "ese dispositivo ya no existe": no se reintenta, se
    // borra la fila.
    assert.equal(isExpiredSubscription(404), true);
    assert.equal(isExpiredSubscription(410), true);
    assert.equal(isExpiredSubscription(500), false);
    assert.equal(isExpiredSubscription(undefined), false);
  });

  it("explica el caso de las claves cambiadas", () => {
    const error = Object.assign(new Error("Unauthorized"), { statusCode: 401 });
    assert.match(readablePushError(error), /claves VAPID/);
    assert.match(readablePushError(error), /volver a activar/);
  });

  it("explica el resto de los casos", () => {
    assert.match(readablePushError(Object.assign(new Error("too large"), { statusCode: 413 })), /demasiado grande/);
    assert.match(readablePushError(Object.assign(new Error("slow down"), { statusCode: 429 })), /reintenta/);
    assert.match(readablePushError(Object.assign(new Error("boom"), { statusCode: 503 })), /reintenta/);
    assert.equal(readablePushError(new Error("algo raro")), "algo raro");
  });
});

describe("rutas del push", () => {
  it("la suscripcion exige sesion", () => {
    const route = read("app/api/push/subscribe/route.ts");
    assert.match(route, /await supabase\.auth\.getUser\(\)/);
    assert.match(route, /status: 401/);
    // El usuario lo pone el servidor desde la sesion, nunca el cuerpo del pedido.
    assert.match(route, /user_id: user\.id/);
    assert.doesNotMatch(route, /body\.user_id/);
  });

  it("la baja filtra por dueño ademas de la politica de fila", () => {
    const route = read("app/api/push/subscribe/route.ts");
    assert.match(route, /\.eq\("endpoint", endpoint\)\.eq\("user_id", user\.id\)/);
  });

  it("rechaza una suscripcion incompleta", () => {
    const route = read("app/api/push/subscribe/route.ts");
    assert.match(route, /endpoint\.startsWith\("https:\/\/"\)/);
  });

  it("el webhook no manda dos veces el mismo aviso", () => {
    // Dos notificaciones iguales en el telefono es lo que hace que la gente
    // desactive los avisos.
    const route = read("app/api/push/dispatch/route.ts");
    assert.match(route, /pushed_at/);
    assert.match(route, /ya enviado/);
  });

  it("el cron exporta GET porque Vercel Cron usa GET", () => {
    // Una ruta que solo exporta POST devuelve 405 y el cron nunca corre.
    const route = read("app/api/cron/push/route.ts");
    assert.match(route, /export async function GET\(/);
    assert.match(route, /export async function POST\(/);
  });

  it("el cron busca solo lo que nunca salio", () => {
    const route = read("app/api/cron/push/route.ts");
    assert.match(route, /\.is\("pushed_at", null\)/);
  });

  it("no confunde procesado con entregado, y borra los dispositivos vencidos", () => {
    // El contrato cambio a proposito, y a uno mas fuerte.
    //
    // Antes esta prueba exigia `update({ pushed_at })` para todo aviso, incluido el
    // que no tenia ningun dispositivo: "se marca igual para no volver a mirarlo".
    // Con 76 avisos y UNA sola suscripcion en todo el sistema, el tablero decia que
    // todo habia salido y no habia llegado nada. Un verde que no significa "llego"
    // es peor que un rojo.
    //
    // Ahora hay tres datos distintos y esta prueba exige que los tres existan:
    //   - `pushed_at` / `processed_at`: ya se intento (evita el doble envio y el bucle).
    //   - `push_status`: que paso en realidad, incluido `no_device`.
    //   - `delivered_at`: llego al telefono. Es el unico que significa entregado.
    const server = read("lib/push-server.ts");
    assert.match(server, /pushed_at: now/);
    assert.match(server, /processed_at: now/);
    assert.match(server, /delivered_at: now/);
    assert.match(server, /push_status: "delivered"/);
    assert.match(server, /push_status: "no_device"/);
    assert.match(server, /status: "no_device"/);
    assert.match(server, /from\("push_subscriptions"\)\.delete\(\)\.in\("endpoint", expiredEndpoints\)/);
  });

  it("exige secreto o sesion de admin, nunca nada", () => {
    const auth = read("lib/cron-auth.ts");
    assert.match(auth, /cronSecretMatches/);
    assert.match(auth, /requirePrimaryAdmin\(\)/);
    for (const file of ["app/api/push/dispatch/route.ts", "app/api/cron/push/route.ts"]) {
      assert.match(read(file), /authorizeCronRequest\(request\)/, `${file} no autoriza`);
    }
  });

  it("acepta el secreto del webhook y el del cron, comparando en tiempo constante", () => {
    const auth = read("lib/cron-auth.ts");
    assert.match(auth, /PUSH_WEBHOOK_SECRET/);
    assert.match(auth, /CRON_SECRET/);
    assert.match(auth, /x-fulbito-push-secret/);
    // Una comparacion normal de strings filtra la clave letra a letra.
    assert.match(auth, /timingSafeEqual/);
  });

  it("queda en el cron de Vercel", () => {
    const config = JSON.parse(read("vercel.json"));
    const paths = (config.crons ?? []).map((entry) => entry.path);
    assert.ok(paths.includes("/api/cron/push"), "falta el cron del push en vercel.json");
  });
});

describe("base de datos del push", () => {
  const migration = read("supabase/migrations/20260918170000_add_push_subscriptions.sql");

  it("crea la tabla con la direccion de cada dispositivo", () => {
    assert.match(migration, /create table if not exists public\.push_subscriptions/);
    assert.match(migration, /endpoint text not null unique/);
    assert.match(migration, /p256dh text not null/);
    assert.match(migration, /auth text not null/);
  });

  it("enciende la seguridad por fila con una politica real", () => {
    assert.match(migration, /alter table public\.push_subscriptions enable row level security/);
    assert.match(migration, /create policy "users manage own push subscriptions"/);
    assert.match(migration, /using \(user_id = auth\.uid\(\)\)/);
    assert.match(migration, /with check \(user_id = auth\.uid\(\)\)/);
  });

  it("agrega la marca de enviado y su indice parcial", () => {
    assert.match(migration, /add column if not exists pushed_at timestamptz/);
    assert.match(migration, /where pushed_at is null/);
  });
});

describe("service worker", () => {
  const sw = read("public/sw.js");

  it("vuelve a suscribir cuando el navegador rota la suscripcion", () => {
    // Sin esto, la direccion vieja queda guardada, el envio devuelve 410 y la
    // persona deja de recibir avisos sin enterarse.
    assert.match(sw, /addEventListener\("pushsubscriptionchange"/);
    assert.match(sw, /pushManager\.subscribe/);
    assert.match(sw, /JSON\.stringify\(subscription\.toJSON\(\)\)/);
  });

  it("sigue manejando el aviso y el toque", () => {
    assert.match(sw, /addEventListener\("push"/);
    assert.match(sw, /showNotification/);
    assert.match(sw, /addEventListener\("notificationclick"/);
  });
});

describe("panel del usuario", () => {
  it("el boton esta en la lista de novedades", () => {
    assert.match(read("components/user-menu.tsx"), /<PushPermissionButton \/>/);
  });

  it("avisa que en iPhone hay que instalar la app primero", () => {
    // Apple solo permite push si la app esta en la pantalla de inicio, y es lo
    // unico que destraba el aviso en iPhone.
    const button = read("components/push-permission-button.tsx");
    assert.match(button, /pantalla de inicio/);
    assert.match(button, /isIos\(\) && !isInstalled\(\)/);
  });

  it("pide el permiso desde un toque y no solo al entrar", () => {
    const button = read("components/push-permission-button.tsx");
    assert.match(button, /onClick=\{subscribe\}/);
    assert.match(button, /Notification\.requestPermission\(\)/);
  });

  it("deja web-push fuera del bundle", () => {
    assert.match(read("next.config.mjs"), /serverExternalPackages: \["nodemailer", "web-push"\]/);
    const pkg = JSON.parse(read("package.json"));
    assert.ok(pkg.dependencies?.["web-push"], "web-push tiene que ser dependencia de produccion");
  });
});
