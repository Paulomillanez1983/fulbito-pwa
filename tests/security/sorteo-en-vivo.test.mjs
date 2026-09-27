import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

/** Lee un archivo del repo con fin de linea LF, para que la prueba de el mismo veredicto en Windows y en Linux. */
function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  EL SORTEO SE TRANSMITE COMO UN PARTIDO

  Lo que se pidio: que cuando el usuario presione "Transmitir el sorteo en vivo" la transmision se
  realice, igual que cuando se transmite un partido por Kick.

  Como lo hacen los partidos (y por que el sorteo puede hacer exactamente lo mismo):
  1. El organizador toca transmitir.
  2. La app le da **la direccion y la clave del canal de Kick**. Ese par es del CANAL, no del
     encuentro: Kick no tiene una API que cree la transmision por vos, pero la direccion y la clave
     no rotan. Las pega en Streamlabs u OBS y el video sale del telefono al canal de Fulbito.
  3. La app le dice si ya esta al aire.

  Lo unico propio de cada vivo es la fila del evento. Para un partido es `match_id`; para el sorteo
  es `tournament_id` con `stream_type: "draw"`, que ya figuraba entre los tipos permitidos por la
  politica de permisos (`allowed_stream_types`). No hay esquema nuevo ni canal nuevo.

  Estas pruebas fijan que los dos sujetos salgan por la MISMA ruta: si alguien duplica el camino de
  Kick para el sorteo, o si el sorteo deja de pedir el permiso que corresponde, aca se cae.
*/
describe("el sorteo se transmite por el mismo camino que un partido", () => {
  const ruta = read("app/api/live/kick/ingest/route.ts");
  const panel = read("components/draw-broadcast-panel.tsx");
  const arena = read("components/arena-experience.tsx");

  it("la ruta de Kick atiende los dos sujetos: el amistoso y el sorteo", () => {
    assert.match(ruta, /const friendlyMatchId = String\(cuerpo\.friendlyMatchId \|\| ""\)\.trim\(\);/);
    assert.match(ruta, /const tournamentId = String\(cuerpo\.tournamentId \|\| ""\)\.trim\(\);/);
    assert.match(ruta, /Falta el amistoso o el torneo\./);
    // Una sola ruta: no hay una copia para el sorteo.
    assert.doesNotMatch(ruta, /draw-ingest|sorteo-ingest/);
  });

  it("el sorteo pide el permiso que corresponde, con el tipo 'draw'", () => {
    // El tipo ya existia en la politica: `match`, `final`, `draw`, `training`, `press`, `other`.
    assert.match(ruta, /streamType: "draw"/);
    assert.match(ruta, /const permisoSorteo = await canCreateLiveStream\(/);
    assert.match(ruta, /if \(!permisoSorteo\.allowed\)/);
    // Y el evento guarda el torneo, no un partido.
    assert.match(ruta, /stream_type: "draw"/);
    assert.match(ruta, /tournament_id: tournamentId/);
    assert.match(ruta, /eq\("tournament_id", tournamentId\)/);
    assert.match(ruta, /eq\("stream_type", "draw"\)/);
  });

  it("el sorteo no necesita un partido, pero el resto del control sigue igual", () => {
    /*
      `canCreateLiveStream` exigia un partido que perteneciera al torneo. Un sorteo no cuelga de un
      partido, asi que caia SIEMPRE en "Este partido no pertenece a tu torneo" (se vio en el
      telefono, 27/09 15:19). Para el sorteo la pertenencia ya se valido arriba, con el torneo.
      Lo que no se toca: el estado del torneo, la fila de permiso activa, el tipo habilitado, el
      modo y los cupos. El sorteo se transmite si el torneo tiene permiso, igual que un partido.
    */
    const live = read("lib/live.ts");
    assert.match(live, /const esSorteo = streamType === "draw";/);
    assert.match(live, /if \(!esSorteo && \(!match \|\| match\.tournament_id !== friendlyTournamentId\)\)/);
    assert.match(live, /tournamentMatchStartAt = match\?\.scheduled_at \?\? null;/);
    // Y esto sigue en pie, sin cambios:
    assert.match(live, /if \(tournament\.organizer_id !== userId && !venueOwner && !isAdmin\)/);
    assert.match(live, /if \(!\["registration", "active"\]\.includes\(tournament\.status\)\)/);
    assert.match(live, /\.eq\("status", "active"\)/);
    assert.match(live, /if \(!typedPermission\.allowed_stream_types\.includes\(streamType\)\)/);
  });

  it("el sorteo se deja habilitado, y pagar sigue dando mas", () => {
    /*
      DECISION 27/09/2026: el sorteo transmite sin la fila de permiso del torneo. Por que:
      el canal oficial YA esta abierto por el camino del amistoso -cuyo permiso se arma en el
      codigo y ya incluye "draw"-, asi que la fila no cuida nada que no este abierto; el sorteo es
      la puerta de entrada y no el producto; lo que frena el abuso es el CUPO, que se aplica igual
      para todos; y si el torneo tiene su fila, manda la suya.
    */
    const live = read("lib/live.ts");
    assert.match(live, /const permisoDeSorteo: LiveStreamPermission \| null = esSorteo/);
    assert.match(live, /const permisoEfectivo = permission \?\? permisoDeSorteo;/);
    // El cupo no se toca: los mismos topes que el amistoso, y se aplican igual.
    assert.match(live, /max_streams_per_day: 4,/);
    assert.match(live, /max_streams_per_week: 10,/);
    assert.match(live, /if \(limits\.usedToday >= limits\.maxStreamsPerDay \|\| limits\.usedThisWeek >= limits\.maxStreamsPerWeek\)/);
    // Y el resto de la puerta sigue igual.
    assert.match(live, /Fulbito Live no esta activo en este momento\./);
    assert.match(live, /Tu cuenta esta sancionada para crear transmisiones\./);
    assert.match(live, /Tu torneo no tiene Fulbito Live habilitado\./);
    assert.match(live, /Necesitas ser creador o admin del torneo\./);
    // Un partido de torneo sin permiso sigue bloqueado: la fila es obligatoria fuera del sorteo.
    assert.doesNotMatch(live, /permisoDePartido|permisoDeMatch/);
  });

  it("no pide columnas que no existen, y el error real se ve", () => {
    // La primera version pedia `id,name,scheduled_at` de `tournaments`, y esa columna NO existe -el
    // torneo no tiene un horario unico: lo tienen los partidos-. Postgres rechazaba la consulta
    // entera y el panel mostraba "No se encontro el torneo", que manda a buscar el problema al lado
    // equivocado. Se probo en el telefono y salio ese mensaje.
    assert.doesNotMatch(ruta, /from\("tournaments"\)\s*\n\s*\.select\("id,name,scheduled_at"\)/);
    assert.match(ruta, /\.select\("id,name"\)/);
    assert.match(ruta, /if \(errorTorneo\) return NextResponse\.json\(\{ error: errorTorneo\.message \}, \{ status: 400 \}\);/);
    assert.doesNotMatch(ruta, /torneo\.scheduled_at/);
  });

  it("la direccion y la clave salen del canal, y el sorteo no inventa una grafica", () => {
    assert.match(ruta, /datosParaTransmitirEnKick\(\)/);
    assert.match(ruta, /urlDelVivo: fulbitoKickChannelUrl/);
    // La grafica del partido es el marcador; un sorteo no tiene marcador.
    assert.match(ruta, /grafica: ""/);
    assert.match(ruta, /tipo: "draw"/);
  });

  it("el panel pide los datos a esa misma ruta y no los guarda", () => {
    assert.match(panel, /fetch\("\/api\/live\/kick\/ingest", \{/);
    assert.match(panel, /body: JSON\.stringify\(\{ tournamentId \}\)/);
    assert.match(panel, /if \(datos\.allowed === false\)/);
    // El motivo manda sobre el codigo de estado: un 403 trae `reason` y no trae `error`, asi que
    // mirar `respuesta.ok` primero se come la explicacion. Paso en el telefono.
    const posError = panel.indexOf("if (datos.error)");
    const posPermiso = panel.indexOf("if (datos.allowed === false)");
    const posOk = panel.indexOf("if (!respuesta.ok)");
    assert.ok(posError > 0 && posPermiso > posError && posOk > posPermiso, "el orden de los controles tiene que ser error, permiso y recien despues el codigo");
    // Nada de claves en el cliente.
    assert.doesNotMatch(panel, /localStorage/);
    assert.doesNotMatch(panel, /KICK_CLIENT_SECRET|PUENTE_CLAVE/);
  });

  it("el panel se ve como el del partido, porque es el mismo trabajo", () => {
    assert.match(panel, /className="live-stream-panel"/);
    assert.match(panel, /live-stream-panel__dato/);
    assert.match(panel, /Copiar dirección y clave/);
    assert.match(panel, /Ver si estoy al aire/);
  });

  it("el boton del sorteo abre la transmision y arranca el show", () => {
    assert.match(arena, /setDrawBroadcastOpen\(true\)/);
    assert.match(arena, /if \(!isReady\) runDemoDraw\(\);/);
    assert.match(arena, /<DrawBroadcastPanel onClose=\{\(\) => setDrawBroadcastOpen\(false\)\} tournamentId=\{activeDrawTournament\.id\} \/>/);
    // Y ya no queda apagado por falta de cupo: si no hay cupo, corre el show.
    assert.match(arena, /disabled=\{demoRunning\}/);
  });
});
