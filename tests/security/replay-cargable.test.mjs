import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

/*
  EL REPLAY DE UN PARTIDO QUE YA SE JUGO SE PUEDE CARGAR A MANO.

  LO QUE REPORTO EL DUEÑO (06/10/2026): "el replay no queda; los enlaces para ir a los replays no estan
  disponibles entre los partidos finalizados de las transmisiones en vivo".

  Eran dos causas, y las dos tenian el mismo sintoma:
    1. `live_stream_events` estaba en CERO filas -medido en la base-, asi que no habia nada que ofrecer.
    2. Y aunque hubiera filas, el panel NO DEJABA CARGAR NADA cuando el partido no tenia evento: el
       formulario se cortaba en `if (!event) return` -y el de momentos igual-, mientras el texto del
       propio panel prometia "el organizador carga el video cuando queda listo". Prometia algo que la
       pantalla no dejaba hacer.

  Lo que protege esta prueba es la parte que se puede perder sin que nada falle en las pruebas de
  pantalla: que la puerta siga siendo la misma que la del vivo (permiso sobre ESE partido), que cargar
  un replay no invente transmisiones en ningun canal, y que no queden dos filas para el mismo partido
  (con dos, la vieja -que esta "al aire"- le gana a la nueva y el replay no se ve nunca).
*/
describe("el replay de un partido que ya se jugo se puede cargar a mano", () => {
  const panel = read("components/match-replay-panel.tsx");
  const ruta = read("app/api/live/replay/route.ts");
  const evento = read("lib/live-evento.ts");
  const datos = read("lib/arena-data.ts");

  it("el panel deja pegar el enlace cuando no hay replay, y avisa", () => {
    assert.match(panel, /Guardar replay/);
    assert.match(panel, /canManageLive \? \(\s*<form className="replay-clip-form" onSubmit=\{submitReplay\}>/);
    assert.match(panel, /fetch\("\/api\/live\/replay"/);
    // Los datos los trae el servidor: sin esto, el organizador cargaria el replay y no lo veria.
    assert.match(panel, /router\.refresh\(\)/);
  });

  it("la ruta pide sesion y permiso sobre ese partido, y no inventa transmisiones", () => {
    assert.match(ruta, /supabase\.auth\.getUser\(\)/);
    assert.match(ruta, /canCreateLiveStream\(/);
    assert.match(ruta, /mode: "external_link"/);
    assert.match(ruta, /guardarReplay\(/);
    // No crea ni cierra nada en ningun canal: es un dato cargado a mano, de un partido ya terminado.
    assert.doesNotMatch(ruta, /crearTransmision|cerrarTransmision/);
  });

  it("completar un replay no deja dos filas para el mismo partido", () => {
    assert.match(evento, /export async function guardarReplay/);
    assert.match(evento, /if \(existente\?\.id\) \{/);
    assert.match(evento, /\.update\(camposDelReplay\(entrada\.info, ahora\)\)/);
  });

  it("el vivo de un amistoso tambien llega a la pantalla (si no, su replay no existe)", () => {
    // Un amistoso no cuelga de un torneo: filtrando solo por torneo, su vivo -y con el su replay-
    // quedaba guardado pero invisible.
    assert.match(datos, /event\.tournament_id\s*\? relatedTournamentIds\.has\(event\.tournament_id\)\s*:/);
    assert.match(datos, /event\.friendly_match_id && friendlyMatchRows\.some/);
  });
});
