import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/**
 * LA CLAVE DE INGESTA DE YOUTUBE NO ES PARA CUALQUIERA CON SESION.
 *
 * `GET /api/live/events/[id]/ingest` devuelve la clave con la que se transmite en el canal oficial.
 * El evento lo puede leer cualquiera (la RLS de `live_stream_events` es publica para los eventos sin
 * menores), asi que antes cualquier cuenta logueada pedia la clave de cualquier partido del canal.
 *
 * Ahora la clave solo se entrega a quien puede transmitir ese partido: quien lo creo, el organizador
 * del torneo, el dueno de la cancha o un admin. La prueba fija esa regla y el orden: la comprobacion
 * va antes de pedirle la clave a YouTube.
 */
const route = read("app/api/live/events/[id]/ingest/route.ts");

describe("ingesta de YouTube: solo para quien puede transmitir el partido", () => {
  it("trae los campos que necesita para decidir", () => {
    assert.match(route, /\.select\("id,youtube_broadcast_id,youtube_stream_id,watch_url,created_by_user_id,tournament_id"\)/);
  });

  it("deja pasar al admin aunque no sea dueno", () => {
    assert.match(route, /\.from\("user_roles"\)\s*\.select\("role"\)\s*\.eq\("user_id", sesion\.user\.id\)/);
    assert.match(route, /const esAdmin = \(filasDeRol \?\? \[\]\)\.some\(\(fila: \{ role: string \}\) => fila\.role === "admin"\)/);
  });

  it("acepta al creador, al organizador del torneo y al dueno de la cancha", () => {
    assert.match(route, /evento\.created_by_user_id === sesion\.user\.id/);
    assert.match(route, /torneo\?\.organizer_id === sesion\.user\.id/);
    assert.match(route, /sede\?\.owner_id === sesion\.user\.id/);
  });

  it("corta con 403 y no llama a YouTube cuando no corresponde", () => {
    assert.match(route, /if \(!puedeTransmitir\) \{\s*return NextResponse\.json\(\s*\{ error: "No tenes permiso para transmitir este partido\." \},\s*\{ status: 403 \}\s*\);/);
    const corte = route.indexOf("if (!puedeTransmitir)");
    const clave = route.indexOf("datosDeIngesta(");
    assert.ok(corte > 0 && clave > 0 && corte < clave, "la comprobacion tiene que ir antes de pedir la clave");
  });

  it("sigue exigiendo sesion antes de todo", () => {
    const sesion = route.indexOf("auth.getUser()");
    assert.ok(sesion > 0 && sesion < route.indexOf("if (!puedeTransmitir)"));
  });
});
