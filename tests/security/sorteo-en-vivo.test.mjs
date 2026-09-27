import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

/** Lee un archivo del repo con fin de linea LF, para que la prueba de el mismo veredicto en Windows y en Linux. */
function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/**
 * Saca los comentarios.
 *
 * Las reglas de privacidad son sobre el CODIGO, no sobre lo que el codigo cuenta de si mismo: este
 * archivo explica en sus comentarios que NO usa la camara ni captura de pantalla, y nombra las
 * funciones que no usa. Si se buscara sobre el texto crudo, la propia explicacion haria fallar la
 * prueba. Se busca entonces sobre el codigo limpio.
 */
function codigo(texto) {
  return texto
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/*
  EL SORTEO SALE AL AIRE POR EL PUENTE, CON SU PROPIO GRAFICO

  Lo que se pidio: que el sorteo se transmita como se transmiten los partidos, y que **no se vea
  nada de la pantalla del telefono del usuario**: solo el grafico del sorteo.

  Como transmiten los partidos, que es lo que habia que copiar:
    1. El canvas de la app se captura a 30 cuadros por segundo (`captureStream`).
    2. El ofrecimiento se manda a `/api/live/puente/whip`, que verifica el permiso y le agrega las
       credenciales del puente.
    3. El puente (MediaMTX, en la maquina de Oracle) recibe el video por UDP y lo reenvia por RTMP
       al canal: `celular` para Kick, `celular-youtube` para YouTube.

  El sorteo entra por ESE camino. Lo unico propio es el permiso (tipo "draw") y lo que se dibuja.

  Estas pruebas fijan dos cosas que no se pueden aflojar: que los dos sujetos usen el MISMO puente, y
  que la unica fuente de imagen sea un canvas de la app.
*/
describe("el sorteo sale al aire por el puente, con su propio grafico", () => {
  const puente = read("app/api/live/puente/whip/route.ts");
  const panel = read("components/draw-broadcast.tsx");
  const arena = read("components/arena-experience.tsx");

  it("entra por el mismo puente que un partido, no por un camino nuevo", () => {
    assert.match(puente, /const torneoId = String\(request\.nextUrl\.searchParams\.get\("tournamentId"\) \|\| ""\)\.trim\(\);/);
    assert.match(puente, /Falta el partido o el torneo\./);
    assert.match(puente, /streamType: "draw"/);
    assert.match(puente, /tournamentId: torneoId/);
    // El partido sigue igual: su rama, su tipo y su consulta no se tocaron.
    assert.match(puente, /const amistosoId = String\(request\.nextUrl\.searchParams\.get\("matchId"\) \|\| ""\)\.trim\(\);/);
    assert.match(puente, /streamType: "match"/);
    assert.match(puente, /from\("friendly_matches"\)/);
    // Un solo puente y un solo juego de credenciales para los dos.
    assert.match(puente, /PUENTE_WHIP_URL/);
    assert.match(puente, /PUENTE_USUARIO/);
  });

  it("sale por Kick o por YouTube, igual que un partido", () => {
    assert.match(puente, /canal === "youtube" \? base\.replace\("\/celular\/", "\/celular-youtube\/"\) : base/);
    assert.match(panel, /canal=\$\{canal\}/);
    assert.match(panel, /api\/live\/puente\/whip\?tournamentId=/);
  });

  it("lo que sale al aire es un canvas de la app: NO la pantalla del telefono", () => {
    /*
      La regla del dueno: "no se puede imprimir nada de la pantalla del celular del usuario". Aca no
      es una promesa, es la unica fuente de imagen que existe.
    */
    const limpio = codigo(panel);
    assert.doesNotMatch(limpio, /getDisplayMedia/);
    assert.doesNotMatch(limpio, /getUserMedia/);
    assert.doesNotMatch(limpio, /html2canvas|dom-to-image|foreignObject/);
    assert.doesNotMatch(limpio, /<video/);
    // El unico captureStream sale del canvas propio del componente.
    assert.match(limpio, /const salida = cuadro\.captureStream\(30\);/);
    assert.doesNotMatch(limpio, /document\.querySelector|documentElement|window\.screen/);
  });

  it("dibuja el sorteo: el bolillero, la bolilla que sale y las llaves", () => {
    assert.match(panel, /EN VIVO/);
    assert.match(panel, /EXTRACCION \$\{actual\.index\}\/\$\{actual\.total\}/);
    assert.match(panel, /COMO VA QUEDANDO EL SORTEO/);
    assert.match(panel, /revelacionRef\.current/);
    assert.match(panel, /llavesRef\.current/);
    // Nada de datos del usuario fuera del sorteo.
    assert.doesNotMatch(panel, /user\.email|displayName|localStorage|sessionStorage/);
  });

  it("el apreton de manos es el mismo del partido", () => {
    assert.match(panel, /new RTCPeerConnection\(\{ iceServers: \[\{ urls: "stun:stun\.l\.google\.com:19302" \}\] \}\)/);
    assert.match(panel, /equipo\.createOffer\(\)/);
    assert.match(panel, /iceGatheringState === "complete"/);
    assert.match(panel, /"Content-Type": "application\/sdp"/);
    assert.match(panel, /equipo\.setRemoteDescription\(\{ type: "answer", sdp: await respuesta\.text\(\) \}\)/);
    assert.match(panel, /preferirH264\(equipo\)/);
  });

  it("el boton del sorteo abre la transmision y arranca el show", () => {
    assert.match(arena, /setDrawBroadcastOpen\(true\)/);
    assert.match(arena, /if \(!isReady\) runDemoDraw\(\);/);
    assert.match(arena, /<DrawBroadcast/);
    assert.match(arena, /tournamentId=\{activeDrawTournament\.id\}/);
  });

  it("el camino viejo de Streamlabs ya no existe", () => {
    /*
      Antes de esto se habia hecho el sorteo entregando la direccion y la clave para pegarlas en
      Streamlabs: un camino paralelo al puente, y peor. Se retiro.
    */
    // La ruta de Kick vuelve a ser solo del partido. OJO: `tournamentId: ""` SI aparece, y esta
    // bien: es el campo vacio que la politica pide para un amistoso. Lo que no puede volver es la
    // rama del sorteo.
    const kick = read("app/api/live/kick/ingest/route.ts");
    assert.doesNotMatch(kick, /streamType: "draw"/);
    assert.doesNotMatch(kick, /const tournamentId =/);
    assert.match(kick, /streamType: "match"/);
    assert.match(kick, /tournamentId: "",/);
    // `amistoso.scheduled_at` SI queda: es una columna de `friendly_matches`, que existe. La que no
    // existia era `tournaments.scheduled_at`, y esa vive en la ruta del sorteo, no aca.
    assert.match(kick, /amistoso\.scheduled_at/);
  });
});
