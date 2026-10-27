import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Los botones que llevan a YouTube o a Kick abrian el navegador aunque la app estuviera instalada.
 * En Android eso se arregla pidiendole al sistema que pruebe la app y, si no esta, abra la web:
 * `intent://` con `browser_fallback_url`. El respaldo tiene que estar SIEMPRE, porque sin el, un
 * telefono sin esa app no abriria nada.
 *
 * Que app se le pide a cada enlace no es una preferencia: se probo en el telefono, direccion por
 * direccion (ver el comentario de `youtubeAppAndroid` en el componente).
 */
const root = process.cwd();
const read = (rel) => readFileSync(join(root, rel), "utf8").replace(/\r\n/g, "\n");

describe("abrir los paneles externos: la app si esta, la web si no", () => {
  it("el enlace de Android intenta la app y cae en la web sola", () => {
    const external = read("lib/external-browser.ts");
    assert.match(external, /export function buildAndroidAppIntentUrl\(targetUrl: string, appPackage: string\)/);
    assert.match(external, /S\.browser_fallback_url=\$\{browserFallbackUrl\}/);
    // El respaldo historico de /open-external sigue abriendo Chrome.
    assert.match(external, /buildAndroidChromeIntentUrl\(targetUrl: string\)[\s\S]{0,90}com\.android\.chrome/);
  });

  it("le pide la app comun de YouTube, que es la que casi todos tienen", () => {
    const detalle = read("components/friendly-match-detail.tsx");
    assert.match(detalle, /const youtubeAppAndroid = "com\.google\.android\.youtube";/);
    // El boton de TRANSMITIR en YouTube ya no abre el panel de Studio: sale por el mismo camino que Kick
    // (la pantalla que transmite desde el telefono). El enlace a la app queda para VER el partido.
    assert.match(detalle, /window\.location\.assign\(`\/transmitir\/\$\{match\.id\}`\)/);
    assert.match(detalle, /const youtubeAppAndroid = "com\.google\.android\.youtube";/);
    assert.match(detalle, /buildAndroidAppIntentUrl\(url, appAndroid\)/);
    // La app comun NO reconoce el panel de Studio (y `youtube.com/studio` lo toma como un canal
    // llamado "studio"), asi que el boton no apunta al panel. Se vigila el codigo, no los
    // comentarios: el comentario de arriba si nombra a Studio para explicar por que no se usa.
    assert.doesNotMatch(detalle, /const youtubeStudioUrl/);
    assert.doesNotMatch(detalle, /openBroadcastDashboard\(youtubeStudioUrl/);
  });

  it("no se le pide al sistema una app que no reconoce la direccion", () => {
    // La app de Kick no acepta enlaces web (ni kick.com ni dashboard.kick.com): pedirla no abriria
    // nada, asi que Kick sigue abriendo en el navegador.
    const detalle = read("components/friendly-match-detail.tsx");
    assert.doesNotMatch(detalle, /openBroadcastDashboard\(kickStreamDashboardUrl, [^)]*com\.kick/);
  });
});
