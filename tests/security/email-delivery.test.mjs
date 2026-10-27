import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import {
  buildEmailFromHeader,
  buildEmailHtml,
  buildEmailReplyTo,
  emailBatchSize,
  emailDeliveryDiagnostic,
  fulbitoEmailDefaultUser,
  fulbitoEmailFromName,
  isSendableEmail,
  readableSmtpError,
  resolveEmailDeliveryConfig
} from "../../lib/email-delivery.ts";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/** Recorre el repo salteando lo que no es codigo fuente propio. */
function walk(dir, skip = new Set(["node_modules", ".next", ".git", ".vercel", "_zip_source", "qa", "test-results", "tests", "supabase"])) {
  const files = [];
  for (const entry of readdirSync(join(root, dir))) {
    if (skip.has(entry)) continue;
    const relative = `${dir}/${entry}`;
    if (statSync(join(root, relative)).isDirectory()) files.push(...walk(relative, skip));
    else files.push(relative);
  }
  return files;
}

describe("identidad del remitente", () => {
  it("firma todos los mails como Fulbito Arena", () => {
    // El bug original: los mails salian con el nombre configurado en el cliente
    // de correo del admin ("emunastor"). El nombre lo fija el codigo, asi que
    // tiene que estar aca y no depender de ninguna configuracion del navegador.
    assert.equal(fulbitoEmailFromName, "Fulbito Arena");
    assert.equal(buildEmailFromHeader(fulbitoEmailDefaultUser), `Fulbito Arena <${fulbitoEmailDefaultUser}>`);
    assert.match(buildEmailFromHeader("otro@gmail.com"), /^Fulbito Arena <otro@gmail\.com>$/);
    assert.match(buildEmailReplyTo("otro@gmail.com"), /^Fulbito Arena <otro@gmail\.com>$/);
  });

  it("usa el buzon de Fulbito cuando no hay variable configurada", () => {
    assert.equal(fulbitoEmailDefaultUser, "fulbitoarena@gmail.com");
  });

  it("no deja que el nombre del remitente cambie desde el navegador", () => {
    const panel = read("components/admin-emails-panel.tsx");
    // El panel no arma el remitente: solo muestra el que devuelve el servidor.
    assert.doesNotMatch(panel, /from:\s*["'`]/);
    assert.doesNotMatch(panel, /Fulbito Arena </);
  });
});

describe("credenciales del envio", () => {
  it("saca los espacios de la contraseña de aplicacion", () => {
    // Google la muestra en cuatro bloques ("abcd efgh ijkl mnop"): pegada asi,
    // el AUTH de SMTP falla con un 535 que no dice nada util.
    const config = resolveEmailDeliveryConfig({ GMAIL_APP_PASSWORD: "ab cd ef gh ij kl mn op" });
    assert.equal(config.password, "abcdefghijklmnop");
    assert.equal(config.user, fulbitoEmailDefaultUser);
  });

  it("no habilita el envio sin contraseña", () => {
    assert.equal(resolveEmailDeliveryConfig({}), null);
    assert.equal(resolveEmailDeliveryConfig({ GMAIL_APP_PASSWORD: "   " }), null);
    assert.equal(resolveEmailDeliveryConfig({ GMAIL_USER: "otro@gmail.com" }), null);
  });

  it("reporta que falta cuando no esta configurado", () => {
    const diagnostic = emailDeliveryDiagnostic({});
    assert.equal(diagnostic.configured, false);
    assert.ok(diagnostic.missing.some((item) => item.startsWith("GMAIL_APP_PASSWORD")));
    assert.equal(diagnostic.user, fulbitoEmailDefaultUser);
  });

  it("marca configurado cuando esta la contraseña", () => {
    const diagnostic = emailDeliveryDiagnostic({ GMAIL_APP_PASSWORD: "abcdefghijklmnop" });
    assert.equal(diagnostic.configured, true);
    assert.equal(diagnostic.from, `Fulbito Arena <${fulbitoEmailDefaultUser}>`);
  });

  it("nunca expone la credencial al navegador", () => {
    // Una variable con prefijo NEXT_PUBLIC_ se empaqueta en el bundle publico y
    // cualquiera con el navegador abierto puede leer la contraseña de Gmail.
    const sources = walk(".").filter((file) => /\.(ts|tsx|mjs|js|jsx)$/.test(file));
    for (const file of sources) {
      const content = readFileSync(join(root, file), "utf8").replace(/\r\n/g, "\n");
      assert.doesNotMatch(content, /NEXT_PUBLIC_GMAIL/i, `${file} publica una credencial de Gmail`);
    }

    // El panel puede NOMBRAR la variable: aparece en el texto que le explica al
    // admin que tiene que cargar en Vercel. Lo que no puede es leerla, porque
    // entonces el valor viaja dentro del bundle del navegador.
    const panel = read("components/admin-emails-panel.tsx");
    assert.match(panel, /GMAIL_APP_PASSWORD/, "el panel tiene que decir que variable falta");
    assert.doesNotMatch(panel, /process\.env\.GMAIL_APP_PASSWORD/);

    // La credencial la lee un solo archivo, y es de servidor. Si aparece en otro,
    // el secreto se esta esparciendo.
    const readers = sources
      .filter((file) => /env\.GMAIL_APP_PASSWORD/.test(readFileSync(join(root, file), "utf8").replace(/\r\n/g, "\n")))
      .map((file) => file.replace(/^\.\//, ""))
      .sort();
    assert.deepEqual(readers, ["lib/email-delivery.ts"]);
  });
});

describe("envio por SMTP", () => {
  const route = read("app/api/admin/emails/send/route.ts");

  it("exige admin antes de enviar", () => {
    assert.match(route, /requirePrimaryAdmin\(\)/);
    assert.match(route, /if \(error \|\| !supabase\) return error;/);
  });

  it("corre en Node y no en el edge", () => {
    // El edge runtime no abre sockets TCP: sin esto el SMTP falla en produccion
    // y anda en local, que es el peor tipo de bug.
    assert.match(route, /export const runtime = "nodejs";/);
    assert.match(route, /export const dynamic = "force-dynamic";/);
  });

  it("fija el remitente con el helper y no con un string suelto", () => {
    assert.match(route, /from: buildEmailFromHeader\(config\.user\)/);
    assert.doesNotMatch(route, /from:\s*["'`]/);
    assert.match(route, /replyTo: buildEmailReplyTo\(config\.user\)/);
  });

  it("verifica la conexion antes de marcar la tanda", () => {
    // Sin `verify()` una credencial vencida deja los 20 mensajes marcados como
    // fallidos uno por uno con el mismo error.
    assert.match(route, /await transport\.verify\(\)/);
  });

  it("cierra el transporte y no deja la conexion colgada", () => {
    assert.match(route, /transport\.close\(\)/);
  });

  it("no usa mailto como via de envio", () => {
    // `mailto:` solo abre un borrador: nunca envia y hereda el nombre del
    // cliente de correo. Queda solo como copia manual por persona.
    assert.doesNotMatch(route, /buildMailtoUrl/);
    assert.doesNotMatch(route, /mailto:/);
  });

  it("limita la tanda para no cortar la conexion de Gmail", () => {
    assert.ok(emailBatchSize > 0 && emailBatchSize <= 25, `emailBatchSize fuera de rango: ${emailBatchSize}`);
  });

  it("deja nodemailer fuera del bundle", () => {
    // nodemailer resuelve transportes con requires dinamicos: empaquetado se
    // rompe en produccion.
    assert.match(read("next.config.mjs"), /serverExternalPackages:\s*\[[^\]]*"nodemailer"[^\]]*\]/);
    const pkg = JSON.parse(read("package.json"));
    assert.ok(pkg.dependencies?.nodemailer, "nodemailer tiene que ser dependencia de produccion");
    assert.ok(!pkg.devDependencies?.nodemailer, "nodemailer no puede quedar solo en dev");
  });
});

describe("panel de admin", () => {
  const panel = read("components/admin-emails-panel.tsx");

  it("envia contra la ruta del servidor", () => {
    assert.match(panel, /fetch\("\/api\/admin\/emails\/send"/);
    assert.match(panel, /method: "POST"/);
  });

  it("pregunta el estado del envio al abrir", () => {
    assert.match(panel, /fetch\("\/api\/admin\/emails\/send", \{ cache: "no-store" \}\)/);
  });

  it("explica que falta cuando no hay credencial", () => {
    assert.match(panel, /Falta configurar el envio/);
    assert.match(panel, /GMAIL_APP_PASSWORD/);
  });

  it("muestra el estado por persona", () => {
    assert.match(panel, /messageStatusLabel\(message\.status\)/);
    assert.match(panel, /message\.error/);
  });

  it("permite reintentar los pendientes", () => {
    assert.match(panel, /Reintentar los \{pendingRemaining\} pendientes/);
  });

  it("manda en tandas sin pasarse del tiempo de la funcion", () => {
    // Una sola request con 200 mails se pasaria del tiempo maximo del servidor y
    // quedaria a medias sin avisar. El bucle vive en el navegador y corta cuando
    // ya no queda nada o cuando una tanda no hizo progreso.
    assert.match(panel, /const maxSendBatches = 10;/);
    assert.match(panel, /for \(let batch = 0; batch < maxSendBatches; batch \+= 1\)/);
    assert.match(panel, /if \(!remaining \|\| !\(result\.attempted \?\? 0\)\) break;/);
  });

  it("deja la prueba de envio al propio correo del admin", () => {
    assert.match(panel, /Enviar prueba a mi correo/);
    assert.match(panel, /testEmail: adminEmail/);
  });
});

describe("formato del mensaje", () => {
  it("escapa el HTML del cuerpo", () => {
    // El cuerpo lo escribe el admin y termina en un mail: sin escapar, un `<`
    // rompe el diseño y un `<script>` es inyeccion.
    const html = buildEmailHtml("Hola <script>alert(1)</script>\n\nSegundo parrafo");
    assert.doesNotMatch(html, /<script>/);
    assert.match(html, /&lt;script&gt;/);
    assert.match(html, /<p style="margin:0 0 14px;">Hola/);
    assert.match(html, /Segundo parrafo<\/p>/);
    assert.match(html, /Fulbito Arena/);
  });

  it("no rompe con un cuerpo vacio", () => {
    const html = buildEmailHtml("");
    assert.match(html, /Fulbito Arena/);
    assert.doesNotMatch(html, /undefined/);
  });
});

describe("direcciones de destino", () => {
  it("acepta solo emails con forma valida", () => {
    assert.equal(isSendableEmail("persona@dominio.com"), true);
    assert.equal(isSendableEmail("  persona@dominio.com  "), true);
    assert.equal(isSendableEmail("persona@dominio.com.ar"), true);
    assert.equal(isSendableEmail("sin-arroba"), false);
    assert.equal(isSendableEmail("dos@uno@dos.com"), false);
    assert.equal(isSendableEmail("a@b"), false);
    assert.equal(isSendableEmail(""), false);
    assert.equal(isSendableEmail("con espacio@dominio.com"), false);
    assert.equal(isSendableEmail("a;b@dominio.com"), false);
    assert.equal(isSendableEmail(`${"a".repeat(250)}@dominio.com`), false);
  });
});

describe("errores de Gmail traducidos", () => {
  it("explica una credencial rechazada", () => {
    const message = readableSmtpError(Object.assign(new Error("Invalid login: 535-5.7.8 Username and Password not accepted"), { code: "EAUTH" }));
    assert.match(message, /contraseña de aplicacion/);
    assert.match(message, /GMAIL_APP_PASSWORD/);
  });

  it("explica un problema de conexion", () => {
    const message = readableSmtpError(Object.assign(new Error("connect ETIMEDOUT"), { code: "ETIMEDOUT" }));
    assert.match(message, /smtp\.gmail\.com:465/);
  });

  it("explica un destinatario rechazado", () => {
    const message = readableSmtpError(Object.assign(new Error("550 5.1.1 Recipient address rejected"), { code: "EENVELOPE" }));
    assert.match(message, /destinatario/);
  });

  it("explica un limite de envio", () => {
    const message = readableSmtpError(Object.assign(new Error("454 4.7.0 Too many login attempts"), { code: "454" }));
    assert.match(message, /limit/);
  });

  it("no filtra el detalle crudo cuando no reconoce el error", () => {
    const message = readableSmtpError(new Error("algo raro paso"));
    assert.equal(message, "algo raro paso");
    assert.ok(message.length <= 300);
  });
});
