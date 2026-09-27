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
  const maquina = read("components/draw-machine-canvas.tsx");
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
    // Las dos piezas del camino del aire: el panel que transmite y la maquina que dibuja.
    for (const pieza of [codigo(panel), codigo(maquina)]) {
      assert.doesNotMatch(pieza, /getDisplayMedia/);
      assert.doesNotMatch(pieza, /getUserMedia/);
      assert.doesNotMatch(pieza, /html2canvas|dom-to-image|foreignObject/);
      assert.doesNotMatch(pieza, /<video/);
      assert.doesNotMatch(pieza, /document\.querySelector|documentElement|window\.screen/);
    }
    // El unico captureStream sale del canvas propio.
    assert.match(codigo(panel), /const salida = cuadro\.captureStream\(30\);/);
  });

  it("dibuja el sorteo: el bolillero, la bolilla que sale y las llaves", () => {
    // El dibujo vive en la maquina compartida, que es la MISMA en la app y en el aire.
    assert.match(maquina, /EN VIVO/);
    assert.match(maquina, /EXTRACCION \$\{actual\.index\}\/\$\{actual\.total\}/);
    assert.match(maquina, /COMO VA QUEDANDO EL SORTEO/);
    assert.match(maquina, /revelacionRef\.current/);
    // El tablero que se va llenando con cada bolilla: los grupos (o las llaves).
    assert.match(maquina, /tableroRef\.current/);
    assert.match(maquina, /const equipos = fila\.value === "Pendiente" \? \[\] : fila\.value\.split\(" \/ "\);/);
    assert.match(maquina, /POR SORTEAR/);
    // El "casi acierto": la bolilla que pasa por la boca se enciende. Es lo que sostiene la mirada.
    assert.match(maquina, /const cercaDelTubo = Math\.cos\(angulo\) > 0\.86;/);
    // Nada de datos del usuario fuera del sorteo.
    assert.doesNotMatch(codigo(maquina), /user\.email|displayName|localStorage|sessionStorage/);
  });

  it("el apreton de manos es el mismo del partido", () => {
    assert.match(panel, /new RTCPeerConnection\(\{ iceServers: \[\{ urls: "stun:stun\.l\.google\.com:19302" \}\] \}\)/);
    assert.match(panel, /equipo\.createOffer\(\)/);
    assert.match(panel, /iceGatheringState === "complete"/);
    assert.match(panel, /"Content-Type": "application\/sdp"/);
    assert.match(panel, /equipo\.setRemoteDescription\(\{ type: "answer", sdp: await respuesta\.text\(\) \}\)/);
    assert.match(panel, /preferirH264\(equipo\)/);
  });

  it("la vista previa arranca al abrir, y hay cuenta regresiva antes de salir", () => {
    /*
      Mejora de UX, pedida: antes el lienzo quedaba NEGRO hasta apretar "Salir al aire" (se vio en el
      telefono). El que transmite no veia que iba a mandar. Ahora dibuja desde que se abre el panel
      -y eso incluye poder confirmar con los ojos que no hay nada suyo adentro antes de arrancar-,
      hay cuenta regresiva para que los primeros cuadros no salgan vacios, y cortar no borra la
      vista previa.
    */
    // La maquina dibuja desde que aparece, no cuando se transmite: vale para la app y para el aire.
    assert.match(maquina, /desdeRef\.current = Date\.now\(\);\s*\n\s*dibujar\(\);/);
    // El 3-2-1 vive en el panel, que es quien sale al aire.
    assert.match(panel, /for \(let n = 3; n >= 1; n -= 1\)/);
    assert.match(maquina, /SALIENDO AL AIRE/);
    // `cortar` corta la transmision y NO el dibujo.
    const limpio = codigo(panel);
    const cuerpoCortar = limpio.slice(limpio.indexOf("const cortar = useCallback"), limpio.indexOf("async function salirAlAire"));
    assert.ok(cuerpoCortar.length > 100, "no se encontro el cuerpo de cortar");
    assert.doesNotMatch(cuerpoCortar, /cancelAnimationFrame/);
  });

  it("hay UN solo bolillero en toda la app, y es el que se transmite", () => {
    /*
      Se pidio asi: "vamos a tener dos bolilleros y necesitamos uno solo". Habia dos -el 3D dentro de
      la app, con three.js, y el dibujado para la transmision-, y encima DISTINTOS: lo que el
      organizador veia en su pantalla no era lo que salia al canal. Queda uno: el que se transmite.
    */
    const bolillero = read("components/draw-bolillero.tsx");
    assert.doesNotMatch(bolillero, /DrawBolillero3D/);
    assert.doesNotMatch(bolillero, /load-three-module/);
    assert.match(bolillero, /export type DrawReveal/);
    // La app usa el mismo canvas que sale al aire.
    assert.match(arena, /<DrawMachineCanvas/);
    assert.doesNotMatch(arena, /DrawBolillero3D/);
    /*
      Y EL AIRE NO DIBUJA UNA SEGUNDA MAQUINA. Antes si lo hacia: este panel tenia su propio
      `DrawMachineCanvas`, asi que en la misma pantalla habia dos bolilleros -el grande de arriba y
      una copia chica abajo- y el dueno pregunto por que. Ahora el panel recibe por ref el cuadro de
      la app y captura ESE: lo que sale al canal es el cuadro que se esta mirando.
    */
    assert.doesNotMatch(panel, /<DrawMachineCanvas/);
    assert.match(panel, /cuadroRef\.current/);
    // Las cuatro ayudas del sorteo siguen vivas en su archivo.
    assert.match(bolillero, /export function buildSimulatedDrawTeams/);
    assert.match(bolillero, /export function findDrawDestination/);
    assert.match(bolillero, /export function resolveDrawRoundLabel/);
    assert.match(bolillero, /export function resolveDrawDurationSeconds/);
  });

  it("un solo lugar para transmitir, y un boton que hace las dos cosas", () => {
    /*
      Se pidio asi: "si tenes el de arriba y haces un boton Transmitir en vivo y que empiece a girar y
      que se empiece a transmitir en vivo, me parece que seria mejor. Si no, al haber dos lugares, es
      como que me confundo. Actualmente presiono Transmitir en vivo y no funciona".

      Los dos problemas eran reales: habia dos lugares (el boton del panel y el "Salir al aire" de
      adentro, que era el que de verdad transmitia) y el boton se apagaba solo mientras el show
      corria. Ahora hay un solo control, y su boton arranca el show y sale al aire con el mismo toque.
    */
    assert.match(arena, /<DrawBroadcast/);
    assert.match(arena, /cuadroRef=\{cuadroSorteoRef\}/);
    assert.match(arena, /onArrancarShow=\{runDemoDraw\}/);
    assert.match(arena, /tournamentId=\{activeDrawTournament\.id\}/);
    // Un toque: si el show no venia corriendo, arranca; y sale al aire.
    assert.match(panel, /if \(!isReady && !enMarcha\) onArrancarShow\(\);/);
    assert.match(panel, /await salirAlAire\(\)|void salirAlAire\(\)/);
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
