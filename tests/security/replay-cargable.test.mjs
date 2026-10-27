import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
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

  it("la ruta autoriza por GESTION del partido, y no por el cupo de transmisiones", () => {
    /*
      MEDIDO EN PRODUCCION EL 06/10/2026, con la primera version de esta ruta: el boton "Guardar replay"
      devolvia 403 en un torneo que el dueño organiza. La puerta que usaba era la del vivo
      (`canCreateLiveStream`), que mide si alguien puede SALIR AL AIRE: vivo habilitado en el torneo,
      links externos permitidos, y cupo de transmisiones del dia. Cargar el video de un partido que ya
      se jugo no es salir al aire. Ahora la regla es la misma que la del marcador en vivo y la que la
      base ya permite editar (`app_private.can_manage_match`): quien administra el partido.
    */
    assert.match(ruta, /getTournamentAccess\(/);
    assert.match(ruta, /access\.canOperate/);
    // De `lib/live` solo entran el enlace y su proveedor: la puerta del vivo no se importa (el nombre
    // aparece en el comentario que explica por que NO se usa, asi que se mira la llamada, no la palabra).
    assert.match(ruta, /import \{ liveStreamInfoFromWatchUrl, normalizeLiveWatchUrl \} from "@\/lib\/live";/);
    assert.doesNotMatch(ruta, /canCreateLiveStream\(\{/);
    // Y la pantalla decide lo mismo antes de mostrar el formulario (organizador, admin o cancha): el
    // panel recibe `canManageLive` ya resuelto desde la pantalla del partido.
    assert.match(read("components/arena-experience.tsx"), /canManageLive=\{canManageSelectedMatchLive\}/);
  });

  it("la ruta pide sesion y no inventa transmisiones", () => {
    assert.match(ruta, /supabase\.auth\.getUser\(\)/);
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

  it("el amistoso tambien tiene donde cargar su replay", () => {
    /*
      MEDIDO EL 06/10/2026, en el telefono del dueño. El unico formulario de replay vivia en la pantalla
      de un partido de torneo: `canManageSelectedMatchLive` exige que el partido sea del torneo activo,
      asi que un amistoso no ofrecia NUNCA el formulario. El dueño lo dijo con sus palabras: "los
      amistosos no tienen replay, no van a tener replay". No era una decision de producto: era que no
      habia donde pegar el enlace. Ahora el amistoso tiene su propio panel, y su pantalla lo muestra.
    */
    const amistoso = read("components/friendly-replay.tsx");
    assert.match(amistoso, /Guardar replay/);
    assert.match(amistoso, /canManage\s*\?\s*\(\s*<form className="replay-clip-form" onSubmit=\{guardarElEnlace\}>/);
    assert.match(amistoso, /fetch\("\/api\/live\/replay"/);
    // El boton tiene que estar en la pantalla del amistoso, no solo escrito en un archivo que nadie usa.
    assert.match(read("components/friendly-match-detail.tsx"), /<FriendlyReplay/);
  });

  it("la lectura del replay busca por las dos columnas y no pide sesion", () => {
    // Un amistoso guarda su vivo con `match_id` vacio y el id del amistoso en `friendly_match_id`: mirar
    // una sola columna es exactamente el error que dejo al vivo de un amistoso sin encontrar.
    assert.match(ruta, /export async function GET/);
    assert.match(ruta, /\.eq\("match_id", partidoId\)/);
    assert.match(ruta, /\.eq\("friendly_match_id", partidoId\)/);
  });

  it("la etiqueta del replay no promete lo que no hay", () => {
    // Un vivo cancelado no se mira, y una fila terminada sin enlace no es un video.
    const etiqueta = read("lib/live-evento.ts");
    assert.match(etiqueta, /export function estadoDelReplay/);
    assert.match(etiqueta, /etiqueta: "Sin video cargado"/);
    assert.match(etiqueta, /etiqueta: "No disponible", tono: "invalid", url: null/);
  });
});
