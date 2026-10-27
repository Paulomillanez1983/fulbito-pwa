import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const raiz = process.cwd();
const leer = (p) => readFileSync(join(raiz, p), "utf8").replace(/\r\n/g, "\n");

/*
  TIKTOK NO PUEDE APAGARSE EN SILENCIO.

  ===========================================================================
  LO QUE PASABA (medido el 27/10/2026)
  ===========================================================================
  El paso de TikTok en `social.yml` tenía `continue-on-error: true`, con un comentario que lo
  justificaba: "TikTok jamás tumbe una corrida que ya publicó en las otras redes". El efecto real era
  otro: un refresh token vencido —que rota y hay que renovar a mano— o un error de la API quedaban en
  **verde**. TikTok podía llevar días apagado y el run decía que todo había salido bien.

  Encima, la API solo permite `PUBLIC_TO_EVERYONE` cuando la app pasó la auditoría de TikTok; sin
  auditoría, el video sale en `SELF_ONLY`, o sea privado: solo lo ve el dueño. Un video que nadie ve
  parece publicado.

  ===========================================================================
  LO QUE ESTE TEST FIJA
  ===========================================================================
  1. El paso de TikTok ya no se come los errores.
  2. Si publica en privado, lo dice con una anotación (`::warning::`), a la vista.
  3. Si faltan credenciales sigue saliendo en 0: "no configurado" no es un error.
  4. El nivel por defecto sigue siendo SELF_ONLY: no se puede volver público por descuido, porque la
     API lo rechaza y la publicación fallaría entera.
*/

const WORKFLOW = ".github/workflows/social.yml";
const SCRIPT = "scripts/social/publicar-tiktok.mjs";

describe("TikTok no se apaga en silencio", () => {
  it("el paso de TikTok no se come los errores", () => {
    const workflow = leer(WORKFLOW);
    const paso = workflow.slice(workflow.indexOf("- name: Publicar en TikTok"), workflow.indexOf("- name: Publicar en TikTok") + 1200);
    assert.ok(paso.length > 100, "no encontré el paso de TikTok");
    assert.doesNotMatch(paso, /continue-on-error:\s*true/, "volvió a quedar en verde aunque falle");
  });

  it("si publica en privado, lo avisa", () => {
    const script = leer(SCRIPT);
    assert.match(
      script,
      /if \(privacidad === "SELF_ONLY"\)/,
      "no hay aviso cuando el video sale en privado"
    );
    assert.match(script, /::warning::TikTok publicó en PRIVADO/, "el aviso no es una anotación visible");
  });

  it("sin credenciales se omite, no rompe", () => {
    const script = leer(SCRIPT);
    assert.match(script, /if \(FALTAN\.length\) \{/, "no contempla la falta de credenciales");
    const bloque = script.slice(script.indexOf("if (FALTAN.length) {"), script.indexOf("if (FALTAN.length) {") + 320);
    assert.match(bloque, /process\.exit\(0\)/, "sin credenciales tiene que salir en 0, no romper la corrida");
    assert.match(bloque, /::warning::/, "omitir TikTok sin avisar es justo lo que no queremos");
  });

  it("el nivel por defecto sigue siendo privado", () => {
    const script = leer(SCRIPT);
    assert.match(
      script,
      /process\.env\.TIKTOK_PRIVACIDAD \|\| "SELF_ONLY"/,
      "el default dejó de ser SELF_ONLY: sin auditoría la API rechaza la publicación entera"
    );
  });
});
