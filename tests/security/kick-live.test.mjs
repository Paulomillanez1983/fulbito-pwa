import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Kick es la segunda puerta de transmision de Fulbito (no tiene la espera de 24 horas de YouTube).
 * Estas comprobaciones fijan lo que la documentacion de Kick exige y lo que no se puede aflojar:
 * PKCE, el control del `state`, y que el refresh token viva donde se puede actualizar.
 */
const root = process.cwd();
const read = (rel) => readFileSync(join(root, rel), "utf8");

describe("canal de Kick", () => {
  it("le habla a Kick con las direcciones y los permisos de su documentacion", () => {
    const modulo = read("lib/kick-live.ts");
    assert.match(modulo, /const oauthBase = "https:\/\/id\.kick\.com"/);
    assert.match(modulo, /const apiBase = "https:\/\/api\.kick\.com\/public\/v1"/);
    // El permiso especifico para leer la direccion y la clave; sin el, el API no las devuelve.
    assert.match(modulo, /\["user:read", "channel:read", "channel:write", "streamkey:read"\]/);
    // La direccion y la clave del canal salen de aca.
    assert.match(modulo, /stream\?\.key/);
    assert.match(modulo, /stream\.url/);
  });

  it("usa PKCE, que Kick exige", () => {
    const modulo = read("lib/kick-live.ts");
    assert.match(modulo, /code_challenge_method", "S256"/);
    assert.match(modulo, /createHash\("sha256"\)/);
    const start = read("app/api/live/kick/oauth/start/route.ts");
    // El verificador no puede viajar en la direccion: se guarda en una cookie httpOnly.
    assert.match(start, /kick_oauth_verifier/);
    assert.match(start, /httpOnly: true/);
  });

  it("comprueba el state que vuelve de Kick", () => {
    const callback = read("app/api/live/kick/oauth/callback/route.ts");
    assert.match(callback, /estado !== esperado/);
    assert.match(callback, /Cache-Control": "no-store"/);
  });

  it("guarda el refresh token en la base, porque Kick lo rota en cada uso", () => {
    const modulo = read("lib/kick-live.ts");
    // Con el token en una variable de entorno, el primero que rotara quedaria invalido y la
    // conexion se cortaria sola.
    assert.match(modulo, /from\("live_stream_credentials"\)/);
    assert.match(modulo, /if \(tokens\.refresh_token\) await guardarRefreshToken\(tokens\.refresh_token\)/);
    assert.doesNotMatch(modulo, /process\.env\.KICK_REFRESH_TOKEN/);
  });

  it("no muestra secretos en pantalla al conectar el canal", () => {
    // A diferencia de YouTube (que imprime el refresh token para copiarlo a mano), aca no hay
    // nada que copiar: no se imprime ningun token.
    const callback = read("app/api/live/kick/oauth/callback/route.ts");
    assert.doesNotMatch(callback, /\$\{tokens?\.(access|refresh)_token\}/);
    assert.doesNotMatch(callback, /access_token|refresh_token/);
  });

  it("la direccion de vuelta que se pide es la que existe", () => {
    // `kickRedirectUri()` arma `.../api/live/kick/callback` (es la registrada en la aplicacion de
    // Kick). Esa ruta tiene que existir: sin ella, el que autoriza el canal termina en un 404.
    const modulo = read("lib/kick-live.ts");
    assert.match(modulo, /\/api\/live\/kick\/callback`/);
    const alias = read("app/api/live/kick/callback/route.ts");
    assert.match(alias, /export \{ GET \} from "\.\.\/oauth\/callback\/route"/);
  });

  it("entrega la direccion, la clave y la grafica de Kick para el amistoso", () => {
    const ruta = read("app/api/live/kick/ingest/route.ts");
    // Sin sesion no se entrega la clave de nuestro canal.
    assert.match(ruta, /authError \|\| !auth\.user/);
    // Un vivo por amistoso: el segundo se reusa en vez de pisar el primero.
    assert.match(ruta, /eq\("friendly_match_id", friendlyMatchId\)[\s\S]{0,120}stream_provider", "kick"/);
    // La misma grafica que YouTube (la marca, los escudos, el marcador y la pelota).
    assert.match(ruta, /grafica: `\$\{origen\}\/overlay\/\$\{friendlyMatchId\}`/);
    // La politica de la tabla sigue decidiendo quien puede transmitir.
    assert.match(ruta, /canCreateLiveStream\(/);
  });

  it("la tabla del token no la puede leer ninguna sesion de usuario", () => {
    const migracion = read("supabase/migrations/20260921180000_live_stream_credentials.sql");
    assert.match(migracion, /enable row level security/);
    assert.match(migracion, /revoke all on public\.live_stream_credentials from anon, authenticated/);
    // Sin politicas: solo entra la clave de servicio desde el servidor.
    assert.doesNotMatch(migracion, /create policy/i);
  });
});
