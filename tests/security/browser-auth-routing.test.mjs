import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test, { describe } from "node:test";
import ts from "typescript";
import vm from "node:vm";

const root = process.cwd();

function loadTsModule(path) {
  const source = readFileSync(join(root, path), "utf8");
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
      expected: { isFacebook: true, isInstagram: false, isInAppBrowser: true, isAndroid: true, isIOS: false }
    },
    {
      name: "detects Facebook iOS WebView",
      ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 [FBIOS;FBAV/480.0.0.0]",
      expected: { isFacebook: true, isInstagram: false, isInAppBrowser: true, isAndroid: false, isIOS: true }
    },
    {
      name: "detects Instagram Android WebView",
      ua: "Mozilla/5.0 (Linux; Android 14; SM-S711B) AppleWebKit/537.36 Chrome/125 Mobile Safari/537.36 Instagram 340.0.0.0 Android",
      expected: { isFacebook: false, isInstagram: true, isInAppBrowser: true, isAndroid: true, isIOS: false }
    },
    {
      name: "detects Instagram iOS WebView",
      ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 340.0.0.0",
      expected: { isFacebook: false, isInstagram: true, isInAppBrowser: true, isAndroid: false, isIOS: true }
    },
    {
      name: "does not flag Chrome Android",
      ua: "Mozilla/5.0 (Linux; Android 14; SM-S711B) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36",
      expected: { isFacebook: false, isInstagram: false, isInAppBrowser: false, isAndroid: true, isIOS: false }
    },
    {
      name: "does not flag Safari iOS",
      ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1",
      expected: { isFacebook: false, isInstagram: false, isInAppBrowser: false, isAndroid: false, isIOS: true }
    },
    {
      name: "does not flag desktop browsers",
      ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36",
      expected: { isFacebook: false, isInstagram: false, isInAppBrowser: false, isAndroid: false, isIOS: false }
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
    const pantalla = readFileSync(join(root, "components/arena-experience-loader.tsx"), "utf8");
    assert.match(pantalla, /destinoParaElLogin\(nextTarget, destinoActual\)/);
    // El destino que se le manda a Google tiene que ser el resuelto, no el pedido crudo.
    assert.doesNotMatch(pantalla, /sanitizeInternalNext\(nextTarget\)/);
  });
});
