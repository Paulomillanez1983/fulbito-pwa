import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
  allowedByPreferences,
  attemptsExhausted,
  backoffSeconds,
  categoryLabel,
  channelAllowedForLane,
  isNotificationCategory,
  isVisibleNotification,
  laneForCategory,
  maxEmailAttempts,
  maxPushAttempts,
  nextAttemptAt,
  normalizeDedupeKey,
  professorCreatedDedupeKey,
  professorStatusDedupeKey
} from "../../lib/notifications/types.ts";

import {
  looksLikeBot,
  normalizeEmail,
  normalizeMessage,
  rateLimitExceeded,
  rateLimitMessage,
  sanitizeSenderName,
  senderFingerprint,
  validateContactInput
} from "../../lib/contact.ts";

import {
  adminContactUrl,
  adminMailbox,
  adminPanelUrl,
  adminProfessorsUrl,
  contactAcknowledgementForSender,
  contactReceivedForAdmin,
  ownerProfessorUrl,
  inviteEventPhrases,
  inviteExpiryDays,
  inviteKindLabel,
  inviteUrl,
  maxInvitesPerDay,
  paymentActivationPendingForAdmin,
  paymentActivationPendingForUser,
  paymentAmountMismatchForAdmin,
  professorEventPhrases,
  supportReplyForUser,
  supportTicketForAdmin,
  teamEventPhrases
} from "../../lib/notifications/templates.ts";

const root = process.cwd();
const migrationPath = "supabase/migrations/20260925000000_notifications_infrastructure.sql";

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

describe("las dos vias que no se mezclan", () => {
  it("manda lo transaccional por su via y las campanas por la otra", () => {
    // Mezclarlas es lo unico de este sistema que despues no se arregla facil: un
    // pico de mails masivos quema la reputacion del envio y los mails de
    // habilitacion de cuenta empiezan a caer en spam.
    assert.equal(laneForCategory("account"), "transactional");
    assert.equal(laneForCategory("support"), "transactional");
    assert.equal(laneForCategory("contact"), "transactional");
    assert.equal(laneForCategory("promo"), "marketing");
  });

  it("no deja que una campana despierte el telefono", () => {
    // El push suena, vibra y queda en la pantalla de bloqueo. Un aviso de cuenta
    // se justifica; una promocion no.
    assert.equal(channelAllowedForLane("transactional", "push"), true);
    assert.equal(channelAllowedForLane("transactional", "email"), true);
    assert.equal(channelAllowedForLane("transactional", "in_app"), true);
    assert.equal(channelAllowedForLane("marketing", "push"), false);
    assert.equal(channelAllowedForLane("marketing", "email"), true);
    assert.equal(channelAllowedForLane("marketing", "in_app"), true);
  });

  it("reconoce las cinco categorias y rechaza cualquier otra", () => {
    for (const value of ["account", "support", "contact", "promo", "social"]) {
      assert.equal(isNotificationCategory(value), true);
    }
    assert.equal(isNotificationCategory("newsletter"), false);
    assert.equal(isNotificationCategory(""), false);
    assert.equal(isNotificationCategory(null), false);
    assert.equal(isNotificationCategory(7), false);
  });

  it("le pone nombre humano a cada categoria", () => {
    assert.equal(categoryLabel("account"), "Cuenta");
    assert.equal(categoryLabel("promo"), "Novedades");
    assert.equal(categoryLabel("social"), "Invitaciones");
  });

  it("trata la invitacion como transaccional, no como campana", () => {
    // Una invitacion de un amigo no es una promocion: es un aviso personal y
    // esperado. Si cayera en la via de campanas, se mezclaria con el envio masivo y
    // quedaria sujeta a las reglas de baja de la otra via.
    assert.equal(laneForCategory("social"), "transactional");
    assert.equal(channelAllowedForLane("transactional", "push"), true);
  });
});

describe("preferencias", () => {
  it("asume permitido lo transaccional cuando la persona nunca eligio nada", () => {
    // Nadie tiene que configurar nada para enterarse de que le aprobaron la cuenta.
    assert.equal(allowedByPreferences([], "account", "push"), true);
    assert.equal(allowedByPreferences(null, "support", "email"), true);
    assert.equal(allowedByPreferences(undefined, "contact", "in_app"), true);
  });

  it("asume apagadas las campanas cuando la persona nunca eligio nada", () => {
    // El silencio no se pide dos veces; la promocion si. Es tambien lo que evita
    // el primer mail que hace que alguien marque "esto es spam".
    assert.equal(allowedByPreferences([], "promo", "email"), false);
    assert.equal(allowedByPreferences([], "promo", "push"), false);
    assert.equal(allowedByPreferences([], "promo", "in_app"), false);
  });

  it("respeta lo que la persona eligio, canal por canal", () => {
    const preferences = [{ category: "account", in_app: true, push: false, email: true }];
    assert.equal(allowedByPreferences(preferences, "account", "in_app"), true);
    assert.equal(allowedByPreferences(preferences, "account", "push"), false);
    assert.equal(allowedByPreferences(preferences, "account", "email"), true);
    // Lo que no eligio sigue con el valor por defecto.
    assert.equal(allowedByPreferences(preferences, "promo", "email"), false);
  });
});

describe("reintentos", () => {
  it("espera cada vez mas entre intentos", () => {
    // Reintentar en cada corrida contra un servicio que rechaza es la forma mas
    // rapida de que te bloqueen la cuenta.
    assert.equal(backoffSeconds(1), 60);
    assert.equal(backoffSeconds(2), 300);
    assert.equal(backoffSeconds(3), 900);
    assert.equal(backoffSeconds(4), 3600);
    assert.equal(backoffSeconds(5), 10800);
    // Pasado el ultimo escalon no crece mas, y antes del primero no baja de un minuto.
    assert.equal(backoffSeconds(9), 10800);
    assert.equal(backoffSeconds(0), 60);
  });

  it("corta cuando ya no tiene sentido insistir", () => {
    assert.equal(attemptsExhausted(0), false);
    assert.equal(attemptsExhausted(maxPushAttempts - 1), false);
    assert.equal(attemptsExhausted(maxPushAttempts), true);
    assert.equal(attemptsExhausted(maxEmailAttempts), true);
    assert.equal(attemptsExhausted(2, 2), true);
  });

  it("calcula cuando volver a intentar", () => {
    const now = new Date("2026-09-24T12:00:00.000Z");
    assert.equal(nextAttemptAt(1, now), "2026-09-24T12:01:00.000Z");
    assert.equal(nextAttemptAt(3, now), "2026-09-24T12:15:00.000Z");
  });
});

describe("idempotencia", () => {
  it("normaliza la clave para que dos emisiones del mismo hecho no se dupliquen", () => {
    assert.equal(normalizeDedupeKey("  Professor-Status:ABC:VERIFIED  "), "professor-status:abc:verified");
    assert.equal(normalizeDedupeKey(""), null);
    assert.equal(normalizeDedupeKey(null), null);
    assert.equal(normalizeDedupeKey(undefined), null);
    assert.equal(normalizeDedupeKey("   "), null);
    assert.equal(normalizeDedupeKey("x".repeat(500)).length, 200);
  });

  it("arma una clave distinta por ficha, por estado y por admin", () => {
    assert.equal(professorCreatedDedupeKey("p1", "a1"), "professor-created:p1:a1");
    assert.notEqual(professorCreatedDedupeKey("p1", "a1"), professorCreatedDedupeKey("p1", "a2"));
    assert.equal(professorStatusDedupeKey("p1", "verified"), "professor-status:p1:verified");
    assert.notEqual(professorStatusDedupeKey("p1", "verified"), professorStatusDedupeKey("p1", "rejected"));
  });
});

describe("textos de los avisos", () => {
  it("arma el aviso de contacto que le llega al admin", () => {
    const draft = contactReceivedForAdmin({
      name: "  Ana  ",
      email: " ana@ejemplo.com ",
      message: "Quiero sumar mi club al mapa",
      topic: "Clubes"
    });
    assert.equal(draft.title, "Consulta nueva en la web");
    assert.match(draft.body, /Ana \(ana@ejemplo\.com\)/);
    assert.match(draft.body, /Clubes/);
    assert.equal(draft.category, "contact");
    assert.equal(draft.priority, "high");
    // El caso "contacto" viene de gente sin cuenta: el aviso va al panel del admin.
    assert.equal(draft.actionUrl, "/admin");
  });

  it("cada aviso lleva a una pantalla que EXISTE", () => {
    // Un aviso que lleva a una pantalla que no existe es peor que un aviso sin link:
    // la persona lo toca, no pasa nada, y deja de confiar en los avisos. Este test
    // arma cada aviso de verdad, saca a donde lleva, y comprueba la ruta contra `app/`.
    const drafts = [
      contactReceivedForAdmin({ name: "Ana", email: "ana@ejemplo.com", message: "hola" }),
      contactAcknowledgementForSender({ name: "Ana" }),
      supportTicketForAdmin({ title: "No puedo pagar", ticketId: "t1" }),
      supportReplyForUser({ ticketId: "t1", title: "No puedo pagar", reply: "Ya lo vimos" }),
      // Los que emite la base: su destino tiene que existir tambien.
      { actionUrl: adminProfessorsUrl },
      { actionUrl: ownerProfessorUrl },
      { actionUrl: adminContactUrl },
      { actionUrl: adminPanelUrl }
    ];

    const urls = [...new Set(drafts.map((draft) => draft.actionUrl))];
    assert.ok(urls.length >= 5, `esperaba varios destinos para verificar, encontre ${urls.length}`);

    for (const url of urls) {
      // Se saca la consulta y tambien el ancla: `/app#soporte` es la pantalla `/app` con una
      // seccion abierta, no una pantalla nueva. El camino es lo unico que tiene que existir.
      const path = String(url).split("?")[0].split("#")[0].replace(/\/+$/, "") || "/";
      const page = path === "/"
        ? join(root, "app", "page.tsx")
        : join(root, "app", path.replace(/^\//, ""), "page.tsx");
      assert.ok(existsSync(page), `el aviso apunta a "${url}" y no existe ${page}`);
    }
  });

  it("acusa recibo al que escribio, sin prometer de mas", () => {
    const draft = contactAcknowledgementForSender({ name: "Ana" });
    assert.match(draft.body, /^Ana, /);
    assert.equal(draft.category, "contact");
    assert.doesNotMatch(draft.body, /responderemos en \d/);
  });

  it("le manda al admin el mensaje completo, sin recortar", () => {
    // Para el admin el mail es el canal: un mensaje recortado no se puede contestar.
    const largo = "Necesito sumar mi cancha en Villa Crespo y no encuentro el camino. ".repeat(5);
    const draft = contactReceivedForAdmin({ name: "Ana", email: "a@b.com", message: largo });
    assert.ok(draft.body.includes(largo.trim()), "el aviso al admin tiene que llevar el mensaje entero");
    assert.doesNotMatch(draft.body, /\.\.\.\s*$/);
  });

  it("corta los adelantos sin romper palabras al medio", () => {
    // Donde si corresponde un adelanto es en lo que se muestra de paso: el hilo de
    // soporte se lee en la app, asi que alcanza con las primeras palabras.
    const draft = supportReplyForUser({ ticketId: "t1", title: "Consulta", reply: "palabra ".repeat(60) });
    assert.ok(draft.body.length < 240);
    assert.match(draft.body, /\.\.\.$/);
    assert.doesNotMatch(draft.body, /palab\.\.\./);
  });

  it("arma el aviso de soporte en las dos direcciones", () => {
    const paraAdmin = supportTicketForAdmin({ title: "No puedo pagar", requesterName: "Ana", ticketId: "t1" });
    assert.equal(paraAdmin.category, "support");
    assert.equal(paraAdmin.notificationType, "support_request");
    assert.equal(paraAdmin.actionUrl, "/admin");

    // El unico caso de ida y vuelta: la respuesta tiene que poder seguir el hilo.
    const paraUsuario = supportReplyForUser({ ticketId: "t1", title: "No puedo pagar", reply: "Ya lo revisamos" });
    assert.equal(paraUsuario.priority, "high");
    // El id del ticket NO va en el link: una pestaña inventada haria que `isTabId` la
    // rechace y la persona aterrice en la pantalla de inicio. Va en el aviso.
    // Ahora va a la conversacion: `/app#soporte` abre el panel de soporte sobre la app, que es
    // donde esta el hilo. Antes apuntaba a `/app` a secas -la pantalla donde la persona ya esta-
    // y el aviso llegaba con un boton que no llevaba a la respuesta.
    assert.equal(paraUsuario.actionUrl, "/app#soporte");
    assert.equal(paraUsuario.metadata.ticket_id, "t1");
    assert.equal(paraAdmin.metadata.ticket_id, "t1");
    assert.doesNotMatch(paraUsuario.actionUrl, /ticket=/);
  });
});

describe("los textos de la base y los del codigo no se separan", () => {
  // La habilitacion de cuenta la emite un trigger de Postgres (para que salga sin
  // importar por donde entro el cambio) y una funcion de Postgres no puede importar
  // TypeScript. El texto vive en la migracion, y estas frases tienen que aparecer
  // en las dos puntas: si alguien cambia una y no la otra, esta prueba lo dice.
  const migration = read(migrationPath);

  it("el texto de cada estado esta en las dos puntas", () => {
    for (const phrase of Object.values(professorEventPhrases)) {
      assert.ok(
        migration.includes(phrase),
        `la migracion no dice "${phrase}": los textos del aviso se separaron`
      );
    }
  });

  it("el aviso de rechazo lleva el motivo y no un texto generico", () => {
    // El pedido del dueño: "rechazar y que llegue CON EL MOTIVO".
    assert.match(migration, /Motivo: %s/);
    assert.match(migration, /status_reason/);
    assert.match(professorEventPhrases.rejectedBody, /Motivo: /);
  });
});

describe("la base", () => {
  const migration = read(migrationPath);

  it("deja que el buzon acepte un aviso sin usuario", () => {
    // El caso "contacto" viene de un formulario publico: no hay cuenta. Si el buzon
    // estuviera atado a `user_id`, ese caso no entraria y habria que rehacerlo.
    assert.match(migration, /alter column user_id drop not null/);
    assert.match(migration, /add column if not exists recipient_email text/);
    assert.match(migration, /user_id is not null or recipient_email is not null/);
  });

  it("guarda procesado y entregado como datos distintos", () => {
    assert.match(migration, /add column if not exists processed_at timestamptz/);
    assert.match(migration, /add column if not exists delivered_at timestamptz/);
    assert.match(migration, /add column if not exists push_status text/);
    assert.match(migration, /add column if not exists push_last_error text/);
    assert.match(migration, /add column if not exists email_status text/);
    // Un estado `delivered` tiene que estar permitido y `no_device` tambien.
    assert.match(migration, /'delivered', 'no_device'/);
  });

  it("encola desde la misma transaccion que crea la ficha", () => {
    // Si la transaccion falla no queda un aviso de algo que no paso; si hay aviso,
    // la transaccion paso. Esa garantia el codigo no la da.
    assert.match(migration, /after insert on public\.professors/);
    assert.match(migration, /old\.status is distinct from new\.status/);
    assert.match(migration, /create or replace function app_private\.notify_professor_created/);
    assert.match(migration, /create or replace function app_private\.notify_professor_status_changed/);
    assert.match(migration, /security definer/);
  });

  it("avisa de CUALQUIER estado nuevo, no solo de los de la lista", () => {
    // "Cubrir o lo que sea": si mañana se agrega un estado, ya avisa sin tocar esto.
    assert.match(migration, /else\s+-- Estado nuevo que no conociamos/);
    assert.match(migration, /professor_status_changed/);
  });

  it("agrega el estado rechazado con su motivo", () => {
    assert.match(migration, /'pending_pro', 'verified', 'suspended', 'paused', 'rejected'/);
    assert.match(migration, /add column if not exists status_reason text/);
    assert.match(migration, /add column if not exists reviewed_at timestamptz/);
  });

  it("reapunta el webhook al dominio canonico y saca el secreto del esquema", () => {
    // El webhook apuntaba a `fulbito-pwa.vercel.app`, el dominio viejo: si se cae
    // el alias, el push se rompe en silencio. Y el secreto estaba escrito dentro de
    // la definicion del trigger, o sea versionado en git.
    assert.match(migration, /vault\.create_secret/);
    assert.match(migration, /fulbito_push_webhook_secret/);
    assert.match(migration, /fulbito_site_url/);
    assert.match(migration, /https:\/\/fulbitoarena\.com\.ar/);
    assert.match(migration, /net\.http_post/);
    // El secreto se migra solo desde el trigger viejo: no hay que pegarlo a mano.
    assert.match(migration, /regexp_match\(pg_get_triggerdef/);
    assert.doesNotMatch(migration, /x-fulbito-push-secret":"[0-9a-f]{20,}/);
  });

  it("publica la tabla en Realtime y deja los indices de la cola", () => {
    assert.match(migration, /alter publication supabase_realtime add table public\.user_notifications/);
    assert.match(migration, /create index if not exists user_notifications_push_pending_idx/);
    assert.match(migration, /where processed_at is null/);
  });

  it("no usa un indice parcial para la clave de idempotencia", () => {
    // Con un indice parcial, el `on conflict (dedupe_key)` que usa el servidor no
    // puede inferir el indice: la insercion falla en vez de ignorarse, y el mismo
    // aviso se manda dos veces o ninguna.
    assert.match(migration, /create unique index if not exists user_notifications_dedupe_key_idx\s+on public\.user_notifications \(dedupe_key\);/);
    assert.doesNotMatch(migration, /on public\.user_notifications \(dedupe_key\)\s+where dedupe_key is not null/);
  });

  it("deja las preferencias con seguridad por fila y campanas apagadas por defecto", () => {
    assert.match(migration, /create table if not exists public\.notification_preferences/);
    assert.match(migration, /enable row level security/);
    assert.match(migration, /using \(user_id = auth\.uid\(\)\)/);
    assert.match(migration, /when target_category = 'promo' then/);
  });
});

/** Las pestañas que el shell acepta, leidas del propio tipo (no de una lista aparte). */
function validTabs() {
  const source = read("components/arena-experience.tsx");
  const match = source.match(/type TabId = ([^;]+);/);
  assert.ok(match, "no encontre el tipo TabId en el shell: cambió de forma y hay que revisar este test");
  return (match[1].match(/"([a-z_]+)"/g) || []).map((value) => value.replace(/"/g, ""));
}

const notificationMigrations = [
  "supabase/migrations/20260925000000_notifications_infrastructure.sql",
  "supabase/migrations/20260925010000_user_invites.sql",
  "supabase/migrations/20260925020000_social_loop.sql",
  "supabase/migrations/20260925030000_notify_owned_state_changes.sql",
  "supabase/migrations/20260925050000_realtime_replica_identity.sql"
];

describe("a donde llevan los avisos", () => {
  it("cada pestaña que se manda es una que el shell acepta", () => {
    // `isTabId` RECHAZA cualquier valor que no este en el tipo TabId. Un nombre
    // inventado no rompe: el aviso se toca, no pasa nada visible, y la persona queda
    // en la pantalla de inicio en vez de donde tenia que ir. Ese fallo silencioso es
    // justamente lo que este test viene a prohibir.
    const tabs = validTabs();
    assert.ok(tabs.includes("squad") && tabs.includes("league"), `el shell cambio sus pestañas: ${tabs.join(", ")}`);

    for (const file of [...notificationMigrations, "lib/notifications/templates.ts"]) {
      const source = read(file);
      for (const found of source.matchAll(/\?tab=([a-zA-Z_-]+)/g)) {
        assert.ok(
          tabs.includes(found[1]),
          `${file} manda a la pestaña "${found[1]}" y el shell no la conoce (validas: ${tabs.join(", ")})`
        );
      }
    }
  });

  it("los destinos de las migraciones existen de verdad", () => {
    // Los destinos se escriben en SQL, asi que no los cubre el test de los textos.
    const urls = new Set();
    for (const file of notificationMigrations) {
      const source = read(file);
      for (const match of source.matchAll(/['"](\/(?:app|admin)[^'"]*)['"]/g)) {
        urls.add(match[1]);
      }
    }

    assert.ok(urls.size >= 4, `esperaba varios destinos en las migraciones, encontre ${urls.size}`);

    for (const url of urls) {
      const path = url.split("?")[0];
      if (path === "/") {
        assert.ok(existsSync(join(root, "app", "page.tsx")));
        continue;
      }

      const carpeta = join(root, "app", path.replace(/^\//, "").replace(/\/$/, ""));

      // Un destino que termina en "/" es un prefijo al que se le pega un codigo
      // (`'/i/' || new.code`). Tiene que existir la carpeta dinamica que lo resuelve:
      // si no, el mail llega con un link que no lleva a ningun lado, que es
      // exactamente el agujero que tenia el sistema de invitaciones.
      if (path.endsWith("/")) {
        assert.ok(existsSync(carpeta), `una migracion manda el aviso a "${url}" y no existe la carpeta ${carpeta}`);
        const dinamicas = readdirSync(carpeta).filter((nombre) => /^\[.+\]$/.test(nombre));
        assert.ok(
          dinamicas.some((nombre) => existsSync(join(carpeta, nombre, "page.tsx"))),
          `"${url}" promete una ruta dinamica y no hay ninguna con page.tsx en ${carpeta}`
        );
        continue;
      }

      assert.ok(existsSync(join(carpeta, "page.tsx")), `una migracion manda el aviso a "${url}" y no existe ${join(carpeta, "page.tsx")}`);
    }
  });
});

describe("invitaciones entre personas", () => {
  const migration = read("supabase/migrations/20260925010000_user_invites.sql");

  it("el texto de la invitacion esta en las dos puntas", () => {
    for (const phrase of Object.values(inviteEventPhrases)) {
      assert.ok(
        migration.includes(phrase),
        `la migracion de invitaciones no dice "${phrase}": los textos se separaron`
      );
    }
  });

  it("avisa a los dos lados: al invitado cuando llega y al invitador cuando responden", () => {
    // Sin el aviso de vuelta, la invitacion es de una sola direccion: se manda y no
    // se sabe nunca mas nada.
    assert.match(migration, /after insert on public\.user_invites/);
    assert.match(migration, /old\.status is distinct from new\.status/);
    assert.match(migration, /notify_invite_created/);
    assert.match(migration, /notify_invite_status_changed/);
    assert.match(migration, /'invite_received'/);
    assert.match(migration, /'invite_accepted'/);
    assert.match(migration, /'invite_declined'/);
  });

  it("entrega igual cuando la persona todavia no tiene cuenta", () => {
    // Es el caso que rompe los sistemas atados a `user_id`: lo invitamos por mail,
    // no tiene cuenta, y el aviso tiene que salir igual.
    assert.match(migration, /constraint user_invites_target_check check \(invitee_id is not null or invitee_email is not null\)/);
    assert.match(migration, /case when new\.invitee_id is null then 'email' else 'user' end/);
    assert.match(migration, /lower\(trim\(new\.invitee_email\)\)/);
  });

  it("una sola fila lleva los dos destinatarios: campanita y mail", () => {
    // `user_id` habilita campanita y push; `recipient_email` habilita el mail. No son
    // dos avisos: es uno que sale por donde se pueda.
    assert.match(migration, /insert into public\.user_notifications \(\s*user_id, recipient_email, recipient_kind, title, body, notification_type,/);
    assert.match(migration, /'\/i\/' \|\| new\.code/);
  });

  it("no deja averiguar quien esta registrado", () => {
    // Si el cliente pudiera resolver un email a una cuenta, la app se vuelve un
    // oraculo para averiguar quien tiene cuenta en Fulbito.
    assert.match(migration, /create or replace function app_private\.resolve_user_by_email/);
    assert.match(migration, /revoke all on function app_private\.resolve_user_by_email\(text\) from public, anon, authenticated/);
    // Y la funcion que expone la accion no devuelve el id de la otra persona.
    assert.doesNotMatch(migration, /returns table \(invite_id uuid, invite_code text, invite_status text, has_account boolean, invitee_id/);
  });

  it("no se puede invitar en nombre de otro ni elegir el estado a mano", () => {
    assert.match(migration, /actor uuid := auth\.uid\(\)/);
    assert.match(migration, /No te podes invitar a vos mismo/);
    // Sin politica de insert ni de update: la unica puerta son las funciones.
    assert.doesNotMatch(migration, /for insert\s+to authenticated/);
    assert.doesNotMatch(migration, /for update\s+to authenticated/);
    assert.match(migration, /for select\s+to authenticated/);
  });

  it("se lee solo lo propio", () => {
    assert.match(migration, /inviter_id = auth\.uid\(\)/);
    assert.match(migration, /invitee_id = auth\.uid\(\)/);
  });

  it("tiene tope por dia y no repite una invitacion pendiente", () => {
    // El camino obvio para convertir el sistema en un cañon de mails, y de ahi a que
    // la casilla de Fulbito termine en spam: se pierden tambien los avisos de
    // habilitacion de cuenta, que son los que mas importan.
    assert.match(migration, /creadas_hoy >= 50/);
    assert.match(migration, /interval '1 day'/);
    assert.match(migration, /Ya le mandaste una invitacion a esa persona/);
  });

  it("vence, y no anuncia lo administrativo", () => {
    assert.match(migration, /interval '14 days'/);
    assert.match(migration, /new\.status not in \('accepted', 'declined'\)/);
  });

  it("responde por codigo: el email es a donde avisamos, no la cerradura", () => {
    // Fulbito entra SOLO con Google, asi que quien invita escribe una direccion y la
    // otra persona entra con la cuenta de Google que tenga, que puede ser otra. Si el
    // email fuera la cerradura, ese caso —normal, no excepcion— daria una persona con
    // el link en la mano y sin poder aceptar. El codigo es la credencial; el email es
    // la direccion a la que le avisamos.
    assert.match(migration, /i\.invitee_id = actor\s*or i\.invitee_id is null\s*or lower\(i\.invitee_email\) = actor_email/);
    // Y si la invitacion ya tiene dueño, solo ese dueño la responde.
    assert.match(migration, /i\.invitee_id = actor/);
    assert.match(migration, /invitee_id = coalesce\(i\.invitee_id, actor\)/);
  });

  it("suma la categoria social al CHECK de la base y al de las preferencias", () => {
    assert.match(migration, /check \(category in \('account', 'support', 'contact', 'promo', 'social'\)\)/);
    assert.match(migration, /alter table public\.notification_preferences drop constraint if exists notification_preferences_category_check/);
  });

  it("arma el link sin el email adentro", () => {
    // El link se reenvia por WhatsApp: no puede llevar la casilla de la persona.
    assert.equal(inviteUrl("abc123"), "/i/abc123");
    assert.equal(inviteUrl(" a b "), "/i/a%20b");
    assert.equal(inviteUrl(""), "/");
    assert.equal(inviteKindLabel("team_player"), "Jugador de un equipo");
    assert.equal(inviteKindLabel("cualquiera"), "Invitacion");
    assert.equal(maxInvitesPerDay, 50);
    assert.equal(inviteExpiryDays, 14);
  });
});

describe("el bucle social: de la invitacion al aviso entre dos", () => {
  const migration = read("supabase/migrations/20260925020000_social_loop.sql");

  it("el invitado sin cuenta VE la invitacion cuando se registra", () => {
    // Antes: lo invitabamos por mail, se registraba, entraba a la app y NO veia la
    // invitacion. El unico aviso de toda su vida era el mail, y si lo perdia la
    // invitacion existia pero era invisible.
    assert.match(migration, /invitee_id is null and lower\(invitee_email\) = lower\(auth\.jwt\(\) ->> 'email'\)/);
    // Y compara contra el email propio: nadie ve invitaciones de otra casilla.
    assert.match(migration, /auth\.jwt\(\) ->> 'email'/);
  });

  it("sumarse a un equipo avisa al dueño y confirma al que entro", () => {
    assert.match(migration, /after insert on public\.team_members/);
    assert.match(migration, /notify_team_member_joined/);
    assert.match(migration, /'team_member_joined'/);
    assert.match(migration, /'team_joined'/);
  });

  it("no inventa un destinatario para un jugador sin cuenta", () => {
    // `profile_id` nulo es una fila del plantel, no una persona: no hay a quien
    // avisarle y no se le manda a nadie mas.
    assert.match(migration, /if new\.profile_id is null then\s*return new;\s*end if;/);
  });

  it("no auto-avisa al dueño ni le manda 19 avisos al plantel", () => {
    // En un equipo de 20, avisar a todos en cada alta son 19 avisos que nadie pidio:
    // asi es como la gente apaga las notificaciones.
    assert.match(migration, /equipo\.owner_id <> new\.profile_id/);
    assert.doesNotMatch(migration, /select p\.id from public\.profiles p where p\.id <> new\.profile_id/);
  });

  it("los avisos de equipo son de la via transaccional y no se repiten", () => {
    assert.match(migration, /'team-member-joined:' \|\| equipo\.id::text \|\| ':' \|\| new\.profile_id::text/);
    assert.match(migration, /'team-joined:' \|\| equipo\.id::text \|\| ':' \|\| new\.profile_id::text/);
    assert.match(migration, /category, lane, priority, action_url, metadata, dedupe_key/);
  });

  it("el texto del alta esta en las dos puntas", () => {
    for (const phrase of Object.values(teamEventPhrases)) {
      assert.ok(
        migration.includes(phrase),
        `la migracion del bucle social no dice "${phrase}": los textos se separaron`
      );
    }
  });
});

describe("bloque 1: el estado de un dato cambia y su dueño se entera", () => {
  const migration = read("supabase/migrations/20260925030000_notify_owned_state_changes.sql");

  it("escribe el aviso en un solo lugar", () => {
    // Un aviso es UNA fila con dos destinatarios: `user_id` para campanita y push,
    // `recipient_email` para el mail. Escribir dos filas manda dos avisos y duplica el
    // dedupe. Tenerlo en una funcion es lo que evita que cada trigger lo reinvente.
    assert.match(migration, /create or replace function app_private\.encolar_aviso\(/);
    assert.match(migration, /case when target_user is null then 'email' else 'user' end/);
    assert.match(migration, /on conflict \(dedupe_key\) do nothing/);
    // La via sale de la categoria, no se elige a mano.
    assert.match(migration, /case when target_category = 'promo' then 'marketing' else 'transactional' end/);
    // Sin destinatario no hay aviso: no se inventa uno.
    assert.match(migration, /if target_user is null and clean_email is null then\s*return;/);
  });

  it("avisa al dueño de la cancha cuando el admin la resuelve", () => {
    assert.match(migration, /after insert on public\.venues/);
    assert.match(migration, /after update on public\.venues/);
    assert.match(migration, /old\.status is distinct from new\.status/);
    assert.match(migration, /new\.owner_id is null then\s*return new;/);
    // El rechazo llega con el motivo, no con un texto generico.
    assert.match(migration, /new\.verification_note/);
    assert.match(migration, /Motivo: %s/);
  });

  it("avisa al vendedor cuando su tienda cambia de estado", () => {
    assert.match(migration, /after insert on public\.stores/);
    assert.match(migration, /after update on public\.stores/);
    assert.match(migration, /'store_active'/);
    assert.match(migration, /'store_suspended'/);
    // Publicar sin aceptar las condiciones es un problema legal, no un detalle.
    assert.match(migration, /terms_accepted_at is null/);
  });

  it("un estado nuevo tambien avisa, en vez de quedarse callado", () => {
    // Canchas y tiendas guardan el estado en una columna de texto libre, asi que
    // necesitan la rama final: si mañana aparece un estado nuevo, el aviso sale igual
    // (con el nombre tecnico) en vez de no salir. Un silencio es peor que un nombre
    // crudo, porque el silencio no se nota y nadie lo arregla.
    //
    // Los otros cuatro casos no la necesitan: los resultados usan un enum cerrado
    // (`pending`/`accepted`/`rejected`), la sancion avisa al crearse y al revocarse, y
    // el amistoso avisa cuando pasa a `accepted`. Son eventos puntuales, no una escala
    // abierta de estados.
    const genericas = [...migration.matchAll(/paso al estado "%s"/g)];
    assert.equal(genericas.length, 2, `esperaba una rama generica por cada estado abierto (canchas y tiendas), encontre ${genericas.length}`);
    assert.match(migration, /when 'rejected' then/);
    assert.match(migration, /when 'suspended' then/);
  });

  it("avisa al organizador cuando se inscribe un equipo", () => {
    assert.match(migration, /after insert on public\.tournament_teams/);
    assert.match(migration, /torneo\.organizer_id = \(select tm\.owner_id/);
    assert.match(migration, /'tournament_team_registered'/);
  });

  it("avisa las dos puntas del resultado: para revisar y cuando se resuelve", () => {
    assert.match(migration, /after insert on public\.match_result_submissions/);
    assert.match(migration, /after update on public\.match_result_submissions/);
    assert.match(migration, /'result_submitted'/);
    assert.match(migration, /'result_accepted'/);
    assert.match(migration, /'result_rejected'/);
    // El que lo cargo necesita el motivo para poder corregirlo.
    assert.match(migration, /new\.note/);
    assert.match(migration, /if new\.status = 'pending' or new\.submitted_by is null then/);
  });

  it("encuentra al jugador sancionado pasando por el plantel, no por la persona", () => {
    // `player_suspensions.player_id` apunta a `team_members`, NO a `profiles`. Ir
    // directo a profiles daria un aviso que nunca sale, y sin error.
    assert.match(migration, /from public\.team_members tm\s*where tm\.id = new\.player_id/);
    assert.match(migration, /tm\.profile_id/);
    assert.match(migration, /'player_suspended'/);
    // Un jugador sin cuenta es un nombre en una planilla: no hay a quien avisarle.
    assert.match(migration, /if jugador is null then\s*return new;/);
    // Y cuando le levantan la sancion, tambien se entera: puede volver a jugar.
    assert.match(migration, /'player_suspension_revoked'/);
    assert.match(migration, /if new\.status <> 'revoked' then/);
  });

  it("avisa al local cuando le aceptan el amistoso", () => {
    assert.match(migration, /after update on public\.friendly_matches/);
    assert.match(migration, /if new\.status <> 'accepted' or new\.created_by is null then/);
    assert.match(migration, /new\.accepted_by = new\.created_by/);
    assert.match(migration, /'friendly_accepted'/);
  });

  it("no se auto-avisa de la propia accion", () => {
    // Avisarle a alguien de lo que acaba de hacer es la forma mas rapida de que deje de
    // mirar los avisos.
    assert.match(migration, /if admin_id <> new\.owner_id then/);
    assert.match(migration, /partido\.organizer_id = new\.submitted_by/);
  });

  it("cada aviso tiene su clave para no repetirse", () => {
    for (const key of [
      "venue-created:",
      "venue-status:",
      "store-created:",
      "store-status:",
      "tournament-team:",
      "result-submitted:",
      "result-review:",
      "suspension-created:",
      "suspension-revoked:",
      "friendly-accepted:"
    ]) {
      assert.ok(migration.includes(key), `falta la clave de idempotencia "${key}"`);
    }
  });

  it("todas las funciones nuevas son `security definer` con search_path vacio", () => {
    const definers = [...migration.matchAll(/security definer/g)].length;
    const paths = [...migration.matchAll(/set search_path = ''/g)].length;
    assert.ok(definers >= 9, `esperaba una funcion por evento, encontre ${definers}`);
    assert.equal(definers, paths, "hay una funcion con permisos elevados sin search_path vacio");
  });
});

describe("bloque 2: la pagina donde aterriza la invitacion (YA EXISTIA)", () => {
  // APRENDIDO A LA MALA, Y ESTA ES LA PARTE IMPORTANTE DE ESTE BLOQUE.
  //
  // Esta pagina ya estaba construida desde antes: tiene su propia imagen OpenGraph para
  // WhatsApp, su `noindex` y su redireccion al flujo de la app. Yo la sobrescribi
  // asumiendo que no existia, y con eso perdi la vista previa social — que es justamente
  // lo que hace que una invitacion se reenvie y el bucle crezca.
  //
  // Estas pruebas existen para que no vuelva a pasar: si alguien reescribe esta pagina
  // sin conservar esas piezas, falla. Lo que hay que agregar (invitaciones dirigidas)
  // se engancha encima, no reemplazando.
  const page = read("app/i/[code]/page.tsx");

  it("conserva la vista previa social, que es lo que hace que se reenvie", () => {
    assert.match(page, /getInvitePreview/);
    assert.match(page, /ogImageUrl/);
    assert.match(page, /openGraph/);
    assert.match(page, /summary_large_image/);
  });

  it("la imagen social tiene su propia ruta generada", () => {
    // Es la tarjeta que se ve al pegar el link en WhatsApp.
    assert.ok(existsSync(join(root, "app", "i", "[code]", "og.webp", "route.ts")));
    assert.ok(existsSync(join(root, "app", "i", "[code]", "layout.tsx")));
  });

  it("no hay una segunda implementacion de la invitacion", () => {
    // Dos paginas para el mismo link es como se pierde una de las dos, y la que se
    // pierde suele ser la que tiene la vista previa.
    assert.equal(existsSync(join(root, "app", "i", "actions.ts")), false);
    assert.equal(existsSync(join(root, "components", "invite-response.tsx")), false);
  });

  it("existe y no se indexa", () => {
    // Un codigo de invitacion publicado en Google es una invitacion abierta a
    // cualquiera, para siempre, y de eso no se vuelve.
    assert.ok(existsSync(join(root, "app", "i", "[code]", "page.tsx")));
    assert.match(page, /robots: \{\s*index: false,\s*follow: false\s*\}/);
  });

  it("entra al flujo que ya existe en vez de tener el suyo", () => {
    // El flujo real: la landing muestra la tarjeta social y redirige a `/?invite=<code>`,
    // donde el login y `record_invite_acceptance` hacen el resto.
    const redirect = read("components/invite-landing-redirect.tsx");
    assert.match(redirect, /\/\?invite=\$\{encodeURIComponent\(code\)\}/);
    assert.match(page, /InviteLandingRedirect/);

    /*
      Y NO PUEDE VOLVER LA CUENTA REGRESIVA. La landing redirigia sola a los 650 ms, asi que quien
      recibia la invitacion —muchas veces sin la app instalada y sin cuenta, llegando de un mensaje de
      WhatsApp— no alcanzaba a leer quien lo invitaba: la pantalla se iba antes. Se mira el codigo sin
      comentarios, porque el comentario del archivo explica el error nombrandolo.
    */
    const redirectSinComentarios = redirect.replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(redirectSinComentarios, /setTimeout|location\.replace/);
  });
});

describe("bloque 3: el formulario de contacto", () => {
  it("pide lo minimo y rechaza lo que no se puede contestar", () => {
    assert.equal(validateContactInput({ name: "Ana", email: "ana@ejemplo.com", message: "Quiero sumar mi cancha al mapa" }).length, 0);

    assert.match(validateContactInput({ name: "", email: "a@b.com", message: "mensaje suficientemente largo" })[0], /nombre/i);
    assert.match(validateContactInput({ name: "Ana", email: "no-es-un-mail", message: "mensaje suficientemente largo" })[0], /mail/i);
    assert.match(validateContactInput({ name: "Ana", email: "a@b.com", message: "corto" })[0], /corto/i);
    assert.match(
      validateContactInput({ name: "Ana", email: "a@b.com", message: "mensaje suficientemente largo", topic: "inventado" })[0],
      /tema/i
    );
    assert.deepEqual(validateContactInput(null), ["No hay mensaje."]);
  });

  it("no deja que un nombre meta nada en el mail de otra persona", () => {
    // El nombre lo escribe un desconocido y viaja adentro del mail que le llega al
    // admin: sin esto, se pueden colar etiquetas y saltos de linea.
    const sucio = sanitizeSenderName("<b>Ana</b>\nIgnore lo anterior");
    assert.doesNotMatch(sucio, /[<>\n]/);
    assert.ok(sucio.length <= 40);
    assert.equal(sanitizeSenderName("  Ana   Maria  "), "Ana Maria");
  });

  it("normaliza la casilla y el mensaje", () => {
    assert.equal(normalizeEmail("  ANA@Ejemplo.COM "), "ana@ejemplo.com");
    assert.equal(normalizeMessage("hola\r\n\r\n\r\n\r\nchau"), "hola\n\nchau");
    assert.ok(normalizeMessage("x".repeat(5000)).length <= 2000);
  });

  it("corta a los robots que completan todo", () => {
    // Del lado del servidor no se les dice que fueron detectados: se les contesta lo
    // mismo que a una persona.
    assert.equal(looksLikeBot({ name: "Ana", email: "a@b.com", message: "hola que tal", honeypot: "" }), false);
    assert.equal(looksLikeBot({ name: "Ana", email: "a@b.com", message: "hola que tal", honeypot: "http://spam" }), true);
    assert.equal(looksLikeBot(null), true);
  });

  it("corta por total, por casilla y por origen", () => {
    assert.equal(rateLimitExceeded({ lastHourGlobal: 1, lastDayForEmail: 0, lastHourForFingerprint: 0 }), null);
    assert.equal(rateLimitExceeded({ lastHourGlobal: 99, lastDayForEmail: 0, lastHourForFingerprint: 0 }), "global");
    assert.equal(rateLimitExceeded({ lastHourGlobal: 1, lastDayForEmail: 5, lastHourForFingerprint: 0 }), "email");
    assert.equal(rateLimitExceeded({ lastHourGlobal: 1, lastDayForEmail: 0, lastHourForFingerprint: 9 }), "fingerprint");
    // Cada motivo explica que pasa, sin detalles internos.
    for (const motivo of ["global", "email", "fingerprint"]) {
      assert.ok(rateLimitMessage(motivo).length > 20);
    }
  });

  it("la huella del origen no es la direccion", () => {
    // Para el tope alcanza con distinguir un origen de otro: no hace falta quedarse con
    // la IP de alguien que solo hizo una consulta.
    const uno = senderFingerprint("190.1.2.3", "Mozilla/5.0", "sal");
    assert.equal(uno, senderFingerprint("190.1.2.3", "Mozilla/5.0", "sal"));
    assert.notEqual(uno, senderFingerprint("190.1.2.4", "Mozilla/5.0", "sal"));
    assert.notEqual(uno, senderFingerprint("190.1.2.3", "Mozilla/5.0", "otra-sal"));
    assert.doesNotMatch(uno, /190\.1\.2\.3/);
    assert.match(uno, /^[0-9a-f]{8}$/);
  });

  const page = read("app/contacto/page.tsx");
  const actions = read("app/contacto/actions.ts");
  const migration = read("supabase/migrations/20260925040000_contact_messages.sql");

  it("la pagina de contacto SI se indexa, y no publica la casilla del admin", () => {
    // Al reves que la invitacion: una pagina de contacto es informacion publica y que la
    // gente la encuentre es el punto. Lo que no se publica es la casilla: escrita en una
    // pagina indexada junta spam para siempre.
    assert.doesNotMatch(page, /robots: \{ index: false/);
    assert.doesNotMatch(page, /fulbitoarena@gmail\.com/);
    assert.ok(existsSync(join(root, "app", "contacto", "page.tsx")));
  });

  it("guarda el mensaje ANTES de avisar", () => {
    // Es la unica copia del mensaje. Si el mail falla, la consulta no se puede perder.
    const guardar = actions.indexOf('.from("contact_messages")');
    // Se busca la LLAMADA y no el nombre suelto: el nombre tambien aparece en el
    // `import`, que esta al principio del archivo, y comparar contra eso daria siempre
    // por bueno un orden que no es el que corre.
    const avisar = actions.indexOf("await enqueueForAdmins(");
    assert.ok(guardar >= 0, "no encontre el guardado del mensaje");
    assert.ok(avisar > guardar, "primero se guarda, despues se avisa");
  });

  it("el tope se aplica en la base, no en el codigo", () => {
    // Si estuviera en el codigo, un pedido directo a la API con la clave publica lo
    // saltearia. Y un formulario publico sin tope es un cañon de mails contra la casilla
    // de Fulbito.
    assert.match(actions, /supabase\.rpc\("contact_rate_limit_check"/);
    // Y si el tope no se puede evaluar, no se deja pasar.
    assert.match(actions, /if \(errorTope\)/);
  });

  it("el acuse de recibo no repite lo que escribio un desconocido", () => {
    // El acuse le sale a la direccion que escriba cualquiera. Repetir el cuerpo seria
    // usar el mail de Fulbito para mandar texto de otro, que es como se convierte en
    // relay de spam.
    const acuse = contactAcknowledgementForSender({ name: "Ana" });
    assert.doesNotMatch(acuse.body, /mensaje/);
    assert.match(actions, /El texto NO repite el mensaje/);
  });

  it("la tabla la lee solo el admin y no la escribe el cliente", () => {
    assert.match(migration, /alter table public\.contact_messages enable row level security/);
    assert.match(migration, /using \(app_private\.has_role\('admin'\)\)/);
    // Sin politica de insert: escribe el servidor. Con una, el tope se saltea con un
    // pedido directo a la API.
    assert.doesNotMatch(migration, /for insert\s+to authenticated/);
  });

  it("la puerta del tope es solo para el servidor", () => {
    // Si un visitante pudiera llamarla, tendria un oraculo: escribir una direccion y ver
    // si contesta "ya nos escribiste con esta casilla" es averiguar quien existe.
    assert.match(migration, /revoke all on function public\.contact_rate_limit_check\(text, text\) from public, anon, authenticated/);
    assert.match(migration, /grant execute on function public\.contact_rate_limit_check\(text, text\) to service_role/);
  });

  it("no guarda la IP, guarda una huella", () => {
    assert.match(migration, /sender_fingerprint text/);
    assert.doesNotMatch(migration, /sender_ip|client_ip| ip text/);
  });
});

describe("bloque 4: el tiempo real de la campanita (la campanita YA EXISTIA)", () => {
  // SEGUNDA VEZ QUE AGREGO ALGO QUE YA ESTABA, Y LA LECCION ES LA MISMA.
  //
  // El diagnostico "el usuario no tiene tiempo real" era correcto, pero la conclusion no:
  // construi una campanita NUEVA al lado de la que ya vivia en `components/user-menu.tsx`.
  // El dueño lo vio en el telefono antes que yo: "tenemos dos campanitas con 16
  // notificaciones cada una".
  //
  // Lo que faltaba no era la campanita: era el canal. Estas pruebas fijan eso, y la
  // primera es la que impide que vuelva a haber dos.
  const menu = read("components/user-menu.tsx");

  it("hay UNA sola campanita", () => {
    assert.equal(
      existsSync(join(root, "components", "user-realtime-notifications.tsx")),
      false,
      "no puede volver la segunda campanita"
    );
    assert.doesNotMatch(read("components/game-navigation.tsx"), /userNotifications/);
    assert.doesNotMatch(read("components/arena-experience.tsx"), /UserRealtimeNotifications/);
  });

  it("el canal vive en la campanita que ya existia", () => {
    const live = read("lib/notifications/live.ts");
    assert.match(live, /postgres_changes/);
    assert.match(live, /table: "user_notifications"/);
    assert.match(menu, /subscribeToOwnNotifications/);
  });

  it("HAY UN SOLO DUEÑO DEL CANAL, y esta prueba es la que impide que vuelva el bug", () => {
    // EL BUG MAS CARO DE TODA LA TANDA, y el unico que hizo falta encontrar mirando los
    // frames del websocket del telefono.
    //
    // Cada componente abria su propio canal sobre la misma tabla con el mismo filtro.
    // Realtime los trataba como uno solo: las dos `phx_reply` devolvian el MISMO id de
    // suscripcion y el evento se entregaba una sola vez, a la campanita del admin. La del
    // usuario nunca lo recibia. Se probo cambiando el evento (`*`) y despues el filtro
    // (`in.` en vez de `eq.`): los ids se separaron y el evento SEGUIA yendo solo al admin.
    //
    // La solucion no fue otro filtro: fue que haya UN canal por persona, compartido.
    const live = read("lib/notifications/live.ts");
    const admin = read("components/admin-realtime-notifications.tsx");

    assert.match(live, /export function subscribeToOwnNotifications/);
    // Un canal por persona y no uno por componente.
    assert.match(live, /const registros = new Map<string, Registro>\(\)/);
    // Se cierra cuando se va el ultimo que escuchaba, no antes.
    assert.match(live, /if \(actual\.handlers\.size > 0\) return;/);

    // Los dos componentes piden escuchar, ninguno abre su propio canal.
    assert.match(menu, /subscribeToOwnNotifications\(currentUserId/);
    assert.match(admin, /subscribeToOwnNotifications\(adminId/);
    assert.doesNotMatch(menu, /\.channel\(/);
    assert.doesNotMatch(admin, /\.channel\(/);
  });

  it("la campanita del usuario puede cerrar un aviso, como la del admin", () => {
    // HALLAZGO DE LA AUDITORIA: la campanita del ADMIN ya podia marcar leidas y ocultar, y la
    // del USUARIO no podia hacer nada. El aviso quedaba ahi para siempre y el numero del
    // icono no bajaba nunca. Un aviso que no se puede cerrar deja de ser una novedad y pasa a
    // ser un estorbo; y un numero que nunca baja deja de mirarse.
    const menu = read("components/user-menu.tsx");
    assert.match(menu, /async function marcarAviso/);
    assert.match(menu, /async function marcarTodoLeido/);
    // Se guarda de verdad: estado y fecha de lectura.
    assert.match(menu, /status, read_at: status === "read"/);
    // Sin leer y leida se distinguen de un vistazo, y la lista se agrupa por tema.
    assert.match(menu, /is-sin-leer/);
    assert.match(menu, /is-leida/);
    assert.match(menu, /avisosPorTema/);
    assert.match(menu, /categoryLabel/);
    // Lo que no se leyo va primero: si no, hay que buscarlo entre las leidas.
    assert.match(menu, /const sinLeer = Number\(b\.status === "unread"\)/);
    // Y el estado vacio dice la verdad: antes hablaba de comprobantes en una lista de avisos.
    assert.match(menu, /No tenes novedades por ahora/);
  });

  it("el numero de la campanita significa una sola cosa, y el globo vive en el icono", () => {
    // Antes sumaba cuatro cosas distintas (avisos + comprobantes aprobados + pendientes +
    // vencimientos) y por eso no significaba nada: nadie sabia si el "3" era un pago o una
    // novedad. Ahora cuenta avisos sin leer, y lo demas se marca con un punto: se ve que hay
    // algo, sin mentir sobre cuanto.
    const menu = read("components/user-menu.tsx");
    assert.match(menu, /const totalNotificationCount = userNotificationCount;/);
    assert.match(menu, /const hayOtraAtencion = approvedCount \+ pendingCount \+ renewalNotices\.length > 0;/);
    assert.match(menu, /top-notification-dot/);

    // El globo en el icono de la app: la API que se ve desde afuera del telefono.
    assert.match(menu, /actualizarGloboDeLaApp\(userNotificationCount\)/);
    const globo = read("lib/app-badge.ts");
    assert.match(globo, /typeof posible\.setAppBadge === "function"/);
    assert.match(globo, /clearAppBadge/);
    // Con 0 se BORRA el globo: un cero en el icono se lee como una falla.
    assert.match(globo, /if \(cantidad > 0\)/);
    // Y el service worker marca el punto cuando llega un aviso con la app cerrada.
    assert.match(read("public/sw.js"), /setAppBadge\(\)/);
  });

  it("los avisos se pueden elegir por tema y por canal", () => {
    // Hasta hoy no habia donde elegir nada: o se recibia todo, o se apagaba la app entera desde
    // el telefono. Apagar todo es lo peor que puede pasar, porque nadie vuelve a prenderlo.
    const prefs = read("components/notification-preferences.tsx");
    // Las cinco vias, incluida `social`: la restriccion de la base no la aceptaba.
    assert.match(prefs, /"account" \| "support" \| "contact" \| "social" \| "promo"/);
    assert.match(prefs, /onConflict: "user_id,category"/);
    // Los valores por defecto son ESPEJO del repartidor: si se separan, la pantalla miente.
    assert.match(prefs, /const POR_DEFECTO/);
    assert.match(prefs, /promo: \{ in_app: false, push: false, email: false \}/);
    // Y si no se pudo guardar, se vuelve atras: mostrar apagado algo que sigue prendido es
    // peor que no haber tocado nada.
    assert.match(prefs, /setValores\(\(actual\) => \(\{ \.\.\.actual, \[categoria\]/);
    // La migracion que destraba la quinta categoria.
    assert.match(read("supabase/migrations/20260925070000_preferences_social_category.sql"), /'social'/);
  });

  it("el canal se abre CON la sesion puesta, o Realtime descarta todo en silencio", () => {
    // EL FALLO QUE DEJABA LA CAMPANITA MUDA, tambien medido en los frames del telefono.
    //
    // El join de la app salia sin `access_token`:
    //   ["6","6","realtime:user-notifications-<uid>","phx_join",{"config":{...},"private":false}]
    //
    // En `realtime-js`, `RealtimeChannel.subscribe()` agrega el token al join SOLO si
    // `socket.accessTokenValue` ya estaba puesto cuando se llama a `subscribe()`. Como el
    // canal se creaba apenas se construia el cliente, el token todavia no existia.
    //
    // Sin token, Realtime evalua las politicas de fila como el rol `anon`, y en
    // `user_notifications` la politica de lectura es `user_id = auth.uid()`: para `anon` da
    // nulo. Entonces el aviso se descarta SIN error: el canal responde `ok`, el servidor
    // contesta "Subscribed to PostgreSQL", y no llega nada nunca. Probado con dos
    // suscripciones identicas y simultaneas sobre la misma tabla y el mismo filtro: la que
    // llevaba el token recibio el aviso, la que no lo llevaba no.
    const live = read("lib/notifications/live.ts");

    // La sesion se lee y se le pone al canal...
    assert.match(live, /await cliente\.auth\.getSession\(\)/);
    assert.match(live, /await cliente\.realtime\.setAuth\(/);

    // ...ANTES de suscribirse. Despues no sirve de nada: un canal ya abierto sin token se
    // queda escuchando en el vacio, porque Realtime ya evaluo las politicas y no vuelve a
    // mirar lo que descarto.
    const indiceDeLaSesion = live.indexOf("realtime.setAuth(");
    const indiceDelCanal = live.indexOf(".channel(`user-notifications-");
    assert.ok(indiceDelCanal > 0, "no encontre la apertura del canal: cambio de forma");
    assert.ok(
      indiceDeLaSesion > 0 && indiceDeLaSesion < indiceDelCanal,
      "la sesion tiene que ponerse en el canal ANTES de abrirlo, si no el join viaja sin token"
    );

    // El canal se cierra con el cliente que lo abrio: otro cliente no es dueño de ese canal
    // y quedaria vivo con un topic repetido.
    assert.match(live, /cliente\.removeChannel\(canal/);
    assert.doesNotMatch(live, /createSupabaseBrowserClient\(\)\.removeChannel/);
  });

  it("los borrados pueden llegar: la tabla tiene identidad de replica completa", () => {
    // Medido en produccion con una suscripcion autenticada y las tres operaciones sobre la
    // misma fila: INSERT llegaba, UPDATE llegaba, DELETE no llegaba nunca.
    //
    // Con `replica identity` por defecto, el registro de WAL de un DELETE lleva SOLO la
    // clave primaria. Realtime necesita `user_id` en el registro viejo para evaluar el
    // filtro del canal y la politica de fila; sin eso descarta el borrado EN SILENCIO.
    //
    // Sin esto, un aviso oculto desde otro dispositivo sigue apareciendo en el primero
    // hasta que alguien recargue: la campanita miente.
    const migracion = read("supabase/migrations/20260925050000_realtime_replica_identity.sql");
    assert.match(migracion, /alter table public\.user_notifications replica identity full;/);
    // Y el canal tiene que escuchar las bajas, no solo las altas.
    assert.match(read("lib/notifications/live.ts"), /event: "\*"/);
  });

  it("escucha los borrados, que antes quedaban colgados en la lista", () => {
    assert.match(menu, /payload\.eventType === "DELETE"/);
    assert.match(menu, /current\.filter\(\(item\) => item\.id !== viejo\.id\)/);
  });

  it("la garantia no es el filtro del canal, es la politica de fila", () => {
    // Aunque el filtro estuviera mal, Realtime no entrega filas que la sesion no puede leer.
    assert.match(menu, /la politica de fila de `user_notifications`/);
  });

  it("la lista del servidor se fusiona y no borra lo que llego en vivo", () => {
    // Si el servidor manda una lista que todavia no tiene el aviso nuevo, el aviso no
    // puede desaparecer de la campanita.
    assert.match(menu, /if \(!byId\.has\(notification\.id\)\) byId\.set\(notification\.id, notification\)/);
  });

  it("que se note: suena y muestra el aviso del sistema", () => {
    // Un canal que actualiza un numero que nadie mira no avisa nada.
    // El sonido lo elige el ayudante: asi el gol tiene el suyo y el resto sigue igual.
    assert.match(menu, /playFulbitoCue\(audioCueForNotification\(notification\)\)/);
    const audio = read("lib/audio-feedback.ts");
    assert.match(audio, /cue === "gol"/);
    assert.match(audio, /export function audioCueForNotification/);
    // El gol es corto: mas de un segundo cansa y se termina silenciando.
    assert.match(audio, /cue === "gol" \? 980/);
    assert.match(menu, /Notification\.permission === "granted"/);
    // El aviso del sistema lo arma el ayudante, que es el que sabe mostrarlo en Android.
    assert.match(menu, /showSystemNotification\(notification\)/);
    assert.match(read("lib/notifications/foreground-notification.ts"), /tag: notification\.id/);
  });

  it("un aviso que ya no aplica no se muestra", () => {
    // El recordatorio de un partido que ya se jugo no tiene que seguir en la campanita.
    const ahora = Date.now();
    assert.equal(isVisibleNotification({ status: "unread" }, ahora), true);
    assert.equal(isVisibleNotification({ status: "dismissed" }, ahora), false);
    assert.equal(isVisibleNotification({ status: "unread", expires_at: new Date(ahora - 1000).toISOString() }, ahora), false);
    assert.equal(isVisibleNotification({ status: "unread", expires_at: new Date(ahora + 1000).toISOString() }, ahora), true);
    // Una fecha ilegible no puede esconder un aviso.
    assert.equal(isVisibleNotification({ status: "unread", expires_at: "no es una fecha" }, ahora), true);
  });
});

describe("bloque 4b: rechazar con el motivo", () => {
  const panel = read("components/admin-professors-panel.tsx");

  it("el panel puede rechazar, que antes no podia", () => {
    // El estado `rejected` existe en la base y el aviso sabe mandar el motivo; lo que
    // faltaba era el boton. Sin esto, el unico rechazo posible era "suspender".
    assert.match(panel, /"verified" \| "suspended" \| "pending_pro" \| "rejected"/);
    assert.match(panel, /Rechazar y avisar/);
  });

  it("el motivo lo escribe el admin y se guarda donde lo lee el aviso", () => {
    // Antes cada estado ponia un texto fijo. Un rechazo con "Perfil suspendido por
    // Fulbito" no le sirve a nadie: la persona no sabe que corregir.
    assert.match(panel, /status_reason: razon \|\| null/);
    assert.match(panel, /verification_note: note/);
  });

  it("no se puede rechazar sin escribir nada", () => {
    // Un rechazo mudo es peor que no avisar: la persona recibe un "no" y no tiene nada
    // que hacer al respecto.
    assert.match(panel, /reason\.trim\(\)\.length < 5/);
    assert.match(panel, /required/);
    assert.match(panel, /maxLength=\{300\}/);
  });

  it("un rechazo no es un callejon sin salida", () => {
    // Se tiene que poder volver a revision: alguien puede corregir lo que le marcaron.
    assert.match(panel, /professor\.status === "suspended" \|\| professor\.status === "rejected"/);
    assert.match(panel, /"pending_pro"/);
  });
});

describe("bloque 5: los tres huecos del dinero", () => {
  const fulfillment = read("lib/payment-fulfillment.ts");
  const webhook = read("app/api/payments/mercadopago/webhook/route.ts");

  it("avisa cuando el importe no coincide", () => {
    const draft = paymentAmountMismatchForAdmin({
      expectedAmount: 15000,
      paidAmount: 1500,
      planLabel: "Professor Pro",
      requesterName: "Ana"
    });
    // Los dos numeros tienen que estar: sin ellos el admin no puede decidir nada.
    assert.match(draft.body, /1500/);
    assert.match(draft.body, /15000/);
    assert.match(draft.body, /Ana/);
    assert.equal(draft.priority, "high");
    // La cola de comprobantes, que es donde esta la solicitud concreta y el boton para
    // acreditarla a mano. Antes apuntaba a /admin/precios, la pantalla de planes: un importe
    // que no coincide no se arregla en la lista de precios, y ese destino ademas sacaba al
    // admin de donde tiene que trabajar. El monitor de pagos tampoco sirve: cuenta y
    // reconcilia, pero no acredita.
    assert.equal(draft.actionUrl, "/admin#pagos");
    assert.equal(draft.category, "account");
  });

  it("avisa cuando el pago se cobro y la activacion fallo, a los dos lados", () => {
    const paraAdmin = paymentActivationPendingForAdmin({
      detail: "timeout contra Mercado Pago",
      planLabel: "Cancha Pro",
      requesterName: "Ana"
    });
    // El admin necesita el motivo tecnico: es lo unico que le dice que arreglar.
    assert.match(paraAdmin.body, /timeout contra Mercado Pago/);
    assert.match(paraAdmin.body, /ya pago/);
    assert.equal(paraAdmin.priority, "high");

    // Y la persona tiene que enterarse de que le vamos a activar el beneficio: alguien que
    // pago y no recibio nada, sin ninguna señal, lo primero que hace es volver a pagar.
    const paraPersona = paymentActivationPendingForUser({ planLabel: "Cancha Pro" });
    assert.match(paraPersona.body, /no hace falta que pagues de nuevo/);
    assert.equal(paraPersona.category, "account");
  });

  it("los dos avisos salen por el buzon, no por un envio directo", () => {
    // Un envio dentro del webhook haria que Mercado Pago espere a Gmail.
    assert.match(fulfillment, /export async function notifyPaymentIncident/);
    assert.match(fulfillment, /await enqueueForAdmins\(supabase, \{/);
    assert.match(fulfillment, /await enqueueNotification\(supabase, \{/);
    // Con clave de idempotencia: un webhook reenviado no puede mandar el aviso dos veces.
    assert.match(fulfillment, /payment-incident:\$\{existing\.id\}:\$\{kind\}/);
    assert.match(fulfillment, /payment-activation-pending:\$\{existing\.id\}/);
  });

  it("el aviso no depende de que Mercado Pago espere", () => {
    // El estado del pago ya quedo guardado: un error al avisar no puede tumbar el webhook
    // ni hacer que el proveedor reintente por algo que no es suyo.
    const avisos = [...webhook.matchAll(/await notifyPaymentIncident\(\{/g)].length;
    const atrapados = [...webhook.matchAll(/mercadopago-webhook-notify/g)].length;
    assert.equal(avisos, 2, `esperaba avisar en los dos casos del dinero, encontre ${avisos}`);
    assert.equal(atrapados, avisos, "los dos avisos tienen que estar protegidos con try/catch");
  });

  it("los dos casos donde el dinero no cuadra estan cubiertos", () => {
    assert.match(webhook, /updates\.provider_status === "amount_mismatch"/);
    assert.match(webhook, /provider_status: "approved_activation_pending"/);
    // Y el aviso del importe va DESPUES de guardar: si fuera antes, el aviso y el estado
    // podrian no coincidir.
    const guardar = webhook.indexOf("if (updateError) return");
    const avisar = webhook.indexOf('updates.provider_status === "amount_mismatch"');
    assert.ok(guardar >= 0 && avisar > guardar, "primero se guarda el estado, despues se avisa");
  });
});

describe("el reparto", () => {
  const dispatch = read("lib/notifications/dispatch.ts");

  it("no reparte dentro del request del alta", () => {
    // El despachador lo llaman el cron y el webhook de la base, nunca la accion del
    // usuario: si el SMTP tarda cuatro segundos, los tarda aca y no en la pantalla
    // de quien se esta anotando.
    assert.match(dispatch, /export async function dispatchPendingNotifications/);
    assert.doesNotMatch(dispatch, /from\("user_notifications"\)\.insert/);
  });

  it("no repite lo que ya salio", () => {
    assert.match(dispatch, /\.is\(options\.doneColumn, null\)/);
    assert.match(dispatch, /doneColumn: "processed_at"/);
    assert.match(dispatch, /doneColumn: "emailed_at"/);
  });

  it("respeta la espera entre reintentos", () => {
    // La cola tiene que filtrar por `next_attempt_at`: sin eso, un aviso que falla
    // se reintenta en cada corrida y le pega al servicio de push (o a Gmail) en un
    // bucle apretado, que es la forma mas rapida de que te bloqueen.
    assert.match(dispatch, /\.or\(`\$\{options\.nextColumn\}\.is\.null,\$\{options\.nextColumn\}\.lte\.\$\{options\.now\}`\)/);
    assert.match(dispatch, /nextColumn: "push_next_attempt_at"/);
    assert.match(dispatch, /nextColumn: "email_next_attempt_at"/);
    assert.match(dispatch, /nextAttemptAt\(attempts, now\)/);
  });

  it("no trata el aviso sin dispositivo como entregado", () => {
    assert.match(dispatch, /status: "no_device"/);
    assert.match(dispatch, /summary\.push\.no_target \+= 1/);
  });

  it("falla la tanda entera con una explicacion cuando la credencial no sirve", () => {
    // Sin esto, una contraseña de aplicacion vencida deja 20 filas fallidas una por
    // una con el mismo error, y el admin no sabe que pasa.
    assert.match(dispatch, /verifyEmailTransport/);
    assert.match(dispatch, /summary\.errors\.push\(verified\.error/);
  });
});

describe("la ruta del reparto", () => {
  const route = read("app/api/notifications/dispatch/route.ts");

  it("exige secreto o sesion de admin", () => {
    assert.match(route, /authorizeCronRequest\(request\)/);
  });

  it("exporta GET porque Vercel Cron usa GET", () => {
    assert.match(route, /export async function GET\(/);
    assert.match(route, /export async function POST\(/);
  });

  it("corre en Node y no en el edge", () => {
    // El edge runtime no abre sockets TCP: sin esto el SMTP falla en produccion y
    // anda en local, que es el peor tipo de bug.
    assert.match(route, /export const runtime = "nodejs";/);
  });

  it("informa el estado de los canales y deja el mail fuera del bundle", () => {
    assert.match(route, /pushDiagnostic\(process\.env\)/);
    assert.match(route, /emailDeliveryDiagnostic\(process\.env\)/);
    assert.doesNotMatch(route, /NEXT_PUBLIC_/);
  });

  it("queda en el cron de Vercel como red de seguridad", () => {
    const config = JSON.parse(read("vercel.json"));
    const paths = (config.crons ?? []).map((entry) => entry.path);
    assert.ok(paths.includes("/api/notifications/dispatch"), "falta el cron del reparto en vercel.json");
  });
});

describe("el buzon tiene un solo dueño", () => {
  it("nadie mas inserta avisos a mano", () => {
    // Si aparece un insert suelto, ese aviso se pierde el dedupe, la via y el estado
    // de entrega: es exactamente el bug que este sistema viene a arreglar.
    const outbox = read("lib/notifications/outbox.ts");
    assert.match(outbox, /upsert\(row, \{ onConflict: "dedupe_key", ignoreDuplicates: true \}\)/);

    const migration = read(migrationPath);
    assert.match(migration, /on conflict \(dedupe_key\) do nothing/);
  });

  it("un aviso sin destinatario no se puede encolar", () => {
    const outbox = read("lib/notifications/outbox.ts");
    assert.match(outbox, /El aviso no tiene destinatario/);
    assert.match(outbox, /isSendableEmail\(email\)/);
  });
});
