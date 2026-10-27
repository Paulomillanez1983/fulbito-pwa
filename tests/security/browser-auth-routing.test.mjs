import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test, { describe } from "node:test";
import ts from "typescript";
import vm from "node:vm";

const root = process.cwd();

function loadTsModule(path) {
  const source = readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020
    }
  }).outputText;
  const exports = {};
  const module = { exports };
  vm.runInNewContext(output, {
    exports,
    module,
    URL,
    require(id) {
      throw new Error(`Unexpected require in test module: ${id}`);
    }
  }, { filename: path });
  return module.exports;
}

const { detectInAppBrowser } = loadTsModule("lib/in-app-browser.ts");
const { sanitizeInternalNext } = loadTsModule("lib/safe-next.ts");

describe("in-app browser detection", () => {
  const cases = [
    {
      name: "detects Facebook Android WebView",
      ua: "Mozilla/5.0 (Linux; Android 14; SM-S711B) AppleWebKit/537.36 Version/4.0 Chrome/125 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480.0.0.0]",
      expected: { isFacebook: true, isInstagram: false, isWhatsapp: false, isAndroidWebView: false, isInAppBrowser: true, isAndroid: true, isIOS: false }
    },
    {
      name: "detects Facebook iOS WebView",
      ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 [FBIOS;FBAV/480.0.0.0]",
      expected: { isFacebook: true, isInstagram: false, isWhatsapp: false, isAndroidWebView: false, isInAppBrowser: true, isAndroid: false, isIOS: true }
    },
    {
      name: "detects Instagram Android WebView",
      ua: "Mozilla/5.0 (Linux; Android 14; SM-S711B) AppleWebKit/537.36 Chrome/125 Mobile Safari/537.36 Instagram 340.0.0.0 Android",
      expected: { isFacebook: false, isInstagram: true, isWhatsapp: false, isAndroidWebView: false, isInAppBrowser: true, isAndroid: true, isIOS: false }
    },
    {
      name: "detects Instagram iOS WebView",
      ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 340.0.0.0",
      expected: { isFacebook: false, isInstagram: true, isWhatsapp: false, isAndroidWebView: false, isInAppBrowser: true, isAndroid: false, isIOS: true }
    },
    {
      name: "does not flag Chrome Android",
      ua: "Mozilla/5.0 (Linux; Android 14; SM-S711B) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36",
      expected: { isFacebook: false, isInstagram: false, isWhatsapp: false, isAndroidWebView: false, isInAppBrowser: false, isAndroid: true, isIOS: false }
    },
    {
      name: "does not flag Safari iOS",
      ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1",
      expected: { isFacebook: false, isInstagram: false, isWhatsapp: false, isAndroidWebView: false, isInAppBrowser: false, isAndroid: false, isIOS: true }
    },
    {
      name: "does not flag desktop browsers",
      ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36",
      expected: { isFacebook: false, isInstagram: false, isWhatsapp: false, isAndroidWebView: false, isInAppBrowser: false, isAndroid: false, isIOS: false }
    },
    /*
      WHATSAPP ES POR DONDE ENTRA LA INVITACION. El club manda el enlace al grupo de WhatsApp y el mensaje
      lo comparte la propia app, asi que este es el navegador que mas importa: si no se detecta, el
      invitado queda adentro del WebView de WhatsApp, sin sesion, y Google le rechaza el ingreso.
    */
    {
      name: "detects WhatsApp Android in-app browser (identificador propio)",
      ua: "Mozilla/5.0 (Linux; Android 14; SM-S711B) AppleWebKit/537.36 Version/4.0 Chrome/125 Mobile Safari/537.36 WhatsApp/2.24.16.79 A",
      expected: { isFacebook: false, isInstagram: false, isWhatsapp: true, isAndroidWebView: false, isInAppBrowser: true, isAndroid: true, isIOS: false }
    },
    {
      name: "detects Android WebView without its own identifier (la marca ; wv)",
      ua: "Mozilla/5.0 (Linux; Android 14; SM-S711B; wv) AppleWebKit/537.36 Version/4.0 Chrome/125 Mobile Safari/537.36",
      expected: { isFacebook: false, isInstagram: false, isWhatsapp: false, isAndroidWebView: true, isInAppBrowser: true, isAndroid: true, isIOS: false }
    },
    {
      /*
        En iPhone, WhatsApp abre con el visor de Safari: el User-Agent es identico al de Safari y no hay
        forma de distinguirlo. Queda anotado para que nadie crea que la deteccion falla en iOS.
      */
      name: "does not flag WhatsApp on iPhone (se ve igual que Safari)",
      ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1",
      expected: { isFacebook: false, isInstagram: false, isWhatsapp: false, isAndroidWebView: false, isInAppBrowser: false, isAndroid: false, isIOS: true }
    }
  ];

  for (const item of cases) {
    test(item.name, () => {
      assert.deepEqual(JSON.parse(JSON.stringify(detectInAppBrowser(item.ua))), item.expected);
    });
  }
});

describe("safe next routing", () => {
  test("accepts next=/app", () => {
    assert.equal(sanitizeInternalNext("/app"), "/app");
  });

  test("rejects external URLs", () => {
    assert.equal(sanitizeInternalNext("https://evil.example/app"), "/app");
  });

  test("rejects protocol-relative URLs", () => {
    assert.equal(sanitizeInternalNext("//evil.example/app"), "/app");
  });

  test("rejects javascript URLs", () => {
    assert.equal(sanitizeInternalNext("javascript:alert(1)"), "/app");
  });

  test("rejects data URLs", () => {
    assert.equal(sanitizeInternalNext("data:text/html,hello"), "/app");
  });

  test("defaults when next is absent", () => {
    assert.equal(sanitizeInternalNext(null), "/app");
    assert.equal(sanitizeInternalNext(undefined), "/app");
  });
});

const { destinoDeLaPantalla, destinoParaElLogin } = loadTsModule("lib/destino-actual.ts");

/*
  A DONDE VUELVE EL LOGIN.

  Medido en el codigo: el boton "Continuar con Google" le pasaba al login un `/app` escrito a mano. Con
  eso, quien llegaba desde una invitacion —casi siempre sin la app instalada y sin cuenta— hacia Google
  y volvia a la CASA, con la invitacion perdida. Tenia que buscarla otra vez: eso es, literalmente,
  "volver a hacer todo de nuevo".
*/
describe("a donde vuelve el login", () => {
  test("vuelve a la invitacion, no a la casa", () => {
    assert.equal(destinoDeLaPantalla({ inviteCode: "ABC123" }), "/app?invite=ABC123");
    assert.equal(destinoParaElLogin("/app", "/app?invite=ABC123"), "/app?invite=ABC123");
  });

  test("conserva todos los contextos que la app entiende (los mismos nombres que app/app/page.tsx)", () => {
    /* Si estos nombres se separan de los que lee la pantalla, el login devuelve a la persona a un lugar
       que la app ya no entiende... y el error no se ve en ninguna pantalla: se ve en que la invitacion
       "desaparece". */
    assert.equal(
      destinoDeLaPantalla({
        inviteCode: "ABC",
        joinCode: "TOR",
        inviteTeamCode: "EQP",
        friendlyCode: "AMI",
        matchId: "m1",
        friendlyMatchId: "f1",
        paymentStatus: "ok",
        subscriptionPlan: "team_pro",
        tab: "squad"
      }),
      "/app?invite=ABC&join=TOR&team=EQP&friendly=AMI&match=m1&friendlyMatch=f1&payment=ok&subscription=team_pro&tab=squad"
    );
  });

  test("sin contexto sigue volviendo a /app: el caso comun no cambia", () => {
    assert.equal(destinoDeLaPantalla({}), "/app");
    assert.equal(destinoParaElLogin("/app", "/app"), "/app");
  });

  test("los botones que piden algo concreto NO se pisan", () => {
    /* "Torneos", "Amistoso", "Tiendas" y "Equipo" mandan a su seccion a proposito: eso es una decision.
       El unico que estaba perdiendo el contexto era el boton generico. */
    assert.equal(destinoParaElLogin("/app?start=tournament#pro", "/app?invite=X"), "/app?start=tournament#pro");
    assert.equal(destinoParaElLogin("/app?start=squad", "/app?invite=X"), "/app?start=squad");
    assert.equal(destinoParaElLogin("/app?start=stores&tab=stores", "/app?invite=X"), "/app?start=stores&tab=stores");
  });

  test("escapa los codigos: uno con caracteres raros no puede romper la direccion", () => {
    assert.equal(destinoDeLaPantalla({ inviteCode: "a b&c=d" }), "/app?invite=a%20b%26c%3Dd");
  });

  test("la pantalla de entrada usa el destino de la persona, no un /app escrito a mano", () => {
    /*
      ESTA ES LA LINEA QUE ESTABA MAL. El boton le pasaba al login un `/app` fijo, asi que quien entraba
      desde una invitacion volvia a la casa con la invitacion perdida. La prueba mira el codigo de la
      pantalla para que nadie lo escriba a mano otra vez: los botones que piden algo concreto pasan su
      propio destino, el generico pasa el de la persona.
    */
    const pantalla = readFileSync(join(root, "components/arena-experience-loader.tsx"), "utf8").replace(/\r\n/g, "\n");
    assert.match(pantalla, /destinoParaElLogin\(nextTarget, destinoActual\)/);
    // El destino que se le manda a Google tiene que ser el resuelto, no el pedido crudo.
    assert.doesNotMatch(pantalla, /sanitizeInternalNext\(nextTarget\)/);
  });
});

const {
  CLAVE_INVITACION_PENDIENTE,
  convieneOfrecerContinuar,
  guardarInvitacionPendiente,
  leerInvitacionPendiente,
  olvidarInvitacionPendiente
} = loadTsModule("lib/invitacion-pendiente.ts");

/*
  LA INVITACION QUE QUEDA ESPERANDO EN EL TELEFONO.

  El caso que rompe todo es el mas comun: la persona recibe la invitacion por WhatsApp, no tiene la app,
  entra con Google, y en el medio instala la app y la abre DESDE EL ICONO. Ahi el telefono abre la
  direccion de arranque y el enlace de la invitacion NO viaja: sin memoria, esa persona tiene que volver
  al chat, buscar el mensaje y empezar de nuevo. Eso es lo que se quiere evitar.
*/
describe("la invitacion pendiente en el telefono", () => {
  function almacenDeMentira(inicial = {}) {
    const datos = { ...inicial };
    return {
      datos,
      getItem: (k) => (k in datos ? datos[k] : null),
      setItem: (k, v) => {
        datos[k] = String(v);
      },
      removeItem: (k) => {
        delete datos[k];
      }
    };
  }

  const DIA = 24 * 60 * 60 * 1000;

  test("guarda y devuelve la invitacion", () => {
    const almacen = almacenDeMentira();
    guardarInvitacionPendiente(almacen, { invite: "ABC123" }, 1000);
    assert.equal(leerInvitacionPendiente(almacen, 2000).invite, "ABC123");
  });

  test("sin contexto no guarda nada, y NO borra lo que ya habia", () => {
    /* Abrir la app de cero (sin contexto) no puede llevarse por delante la invitacion que esperaba. */
    const almacen = almacenDeMentira();
    guardarInvitacionPendiente(almacen, { invite: "ABC123" }, 1000);
    guardarInvitacionPendiente(almacen, {}, 2000);
    assert.equal(leerInvitacionPendiente(almacen, 3000).invite, "ABC123");
  });

  test("una invitacion vieja se olvida sola (y se limpia el dato)", () => {
    /* Una invitacion de hace un mes ya no es una invitacion: es un malentendido. Si el link venciera y
       la app igual ofreciera continuar, la persona comeria un error por una promesa que no pidio. */
    const almacen = almacenDeMentira();
    guardarInvitacionPendiente(almacen, { invite: "ABC123" }, 0);
    assert.equal(leerInvitacionPendiente(almacen, 8 * DIA), null);
    assert.equal(almacen.getItem(CLAVE_INVITACION_PENDIENTE), null, "ademas de ignorarla, la borra");
  });

  test("un dato corrupto no deja el aviso pegado para siempre", () => {
    const almacen = almacenDeMentira({ [CLAVE_INVITACION_PENDIENTE]: "{esto no es json" });
    assert.equal(leerInvitacionPendiente(almacen, 1000), null);
    assert.equal(almacen.getItem(CLAVE_INVITACION_PENDIENTE), null);
  });

  test("se puede descartar a mano", () => {
    const almacen = almacenDeMentira();
    guardarInvitacionPendiente(almacen, { invite: "ABC123" }, 1000);
    olvidarInvitacionPendiente(almacen);
    assert.equal(leerInvitacionPendiente(almacen, 1000), null);
  });

  test("no ofrece continuar si la invitacion ya esta a la vista", () => {
    /* Ofrecer "continuar" con la invitacion que la persona ya tiene abierta delante es la clase de aviso
       que molesta y no informa. */
    assert.equal(convieneOfrecerContinuar(null, {}), false, "sin nada pendiente, no se ofrece");
    assert.equal(
      convieneOfrecerContinuar({ invite: "ABC" }, { invite: "ABC" }),
      false,
      "la misma invitacion ya abierta: no se ofrece"
    );
    assert.equal(convieneOfrecerContinuar({ invite: "ABC" }, {}), true, "hay una esperando y no se ve");
    assert.equal(
      convieneOfrecerContinuar({ invite: "ABC" }, { invite: "OTRA" }),
      true,
      "es otra invitacion: si se ofrece"
    );
  });

  test("la pantalla de entrada guarda la invitacion y la ofrece al volver", () => {
    /* La guarda de cableado: sin estas dos lineas, el archivo de arriba existe y no lo usa nadie. */
    const pantalla = readFileSync(join(root, "components/arena-experience-loader.tsx"), "utf8").replace(/\r\n/g, "\n");
    assert.match(pantalla, /guardarInvitacionPendiente\(almacen, contextoActual\)/);
    assert.match(pantalla, /olvidarInvitacionPendiente\(almacen\)/);
    assert.match(pantalla, /<InvitacionPendienteAviso contextoActual=\{contextoActual\} \/>/);
  });
});
