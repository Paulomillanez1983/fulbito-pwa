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
// El panel del sorteo se mudo a su propio archivo el 07/10/2026, para bajar el peso de la pantalla grande
// (estaba a 10 bytes del tope de 270.000). La pantalla lo importa y lo dibuja, asi que el sorteo sigue
// estando en la app: la fuente del sorteo es la pantalla MAS el panel. Las guardas de "esto NO debe estar"
// quedan mas estrictas, no mas laxas, porque ahora revisan los dos archivos.
const arena = `${read("components/arena-experience.tsx")}\n${read("components/torneo/sorteo-en-inicio.tsx")}`;
// El relator vive aparte desde que el ritmo del sorteo paso a depender de el: ver `lib/relato.ts`.
const relato = read("lib/relato.ts");
const reproductor = read("lib/sorteo-en-vivo.ts");
  const aviso = read("components/draw-share.tsx");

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
    // El camino segun el canal se mudo a `lib/puente.ts` cuando los caminos pasaron a llevar el sello del
    // partido (un sorteo se sella con el id del torneo). Ver la prueba del camino por partido.
    assert.match(read("lib/puente.ts"), /replace\("\/celular\/", "\/celular-youtube\/"\)/);
    assert.match(puente, /caminoDelPuente\(\{/);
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
    assert.match(maquina, /fila\.equipos\[indice\]/);
    assert.match(maquina, /const filaDeLlave = \(equipos: TableroEquipo\[\], x: number, y: number\) => \{/);
    assert.match(maquina, /POR SORTEAR/);
    /*
      LOS ESCUDOS REALES. Y con una condicion que no se puede aflojar: se piden por NUESTRA direccion
      (`/api/live/escudo`), nunca directo a la del almacenamiento. Una imagen de otro dominio "marca" el
      canvas, y un canvas marcado el navegador no lo deja transmitir: se caeria la transmision entera.
    */
    assert.match(maquina, /`\/api\/live\/escudo\?url=\$\{encodeURIComponent\(url\)\}`/);
    assert.doesNotMatch(codigo(maquina), /imagen\.src = url|\.src = url;/);
    // Si el equipo no tiene escudo subido se dibuja la FORMA de escudo con sus iniciales -no un
    // circulo pelado-: se vio en la transmision real y el tablero parecia sin terminar.
    assert.match(maquina, /lienzo\.fillStyle = colorEquipo\(nombre\);/);
    assert.match(maquina, /lienzo\.quadraticCurveTo\(x0, y0 \+ altoEscudo, x0, y0 \+ altoEscudo \* 0\.6\);/);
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
    /*
      LA CUENTA ES DE 19, SE VE Y SE ESCUCHA EN EL CANAL.
      Se pidio: "transmision en vivo en 19 con cuenta regresiva, y una vez que llega a cero, empieza el
      sorteo". Diecinueve, y con el orden importando: si la cuenta corriera antes de conectar, el
      publico no la veria -el canal todavia no tiene imagen-. Primero se sale al aire, despues se
      cuenta, y recien cuando llega a cero arranca el sorteo.
    */
    /*
      Y LA CUENTA TERMINA A LOS 24 SEGUNDOS DEL TOQUE, calculada sola.
      Se pidio: "segundo que inicia la transmision en vivo y llega ese en vivo a Kick o a YouTube...
      tendria que ser mas o menos 23 segundos, aproximadamente 23 o 24". El vivo no aparece en el canal
      en el mismo instante en que se conecta: si la cuenta fuera un numero fijo, el publico veria el
      final de la cuenta o una pantalla quieta, segun como venga la conexion. Midiendo desde el toque,
      lo que el publico alcanza a ver es siempre el cierre de la cuenta.
    */
    assert.match(panel, /const toque = performance\.now\(\);/);
    assert.match(panel, /const restante = Math\.max\(1, Math\.round\(24 - \(performance\.now\(\) - toque\) \/ 1000\)\);/);
    assert.match(panel, /for \(let n = restante; n >= 1; n -= 1\)/);
    assert.match(panel, /sonidoDelSorteo\(\)\?\.cuenta\(n\);/);
    const limpioPanel = codigo(panel);
    const salirAlAire = limpioPanel.indexOf('setEstado("al-aire")');
    const cuenta = limpioPanel.indexOf("for (let n = restante;");
    const arranca = limpioPanel.indexOf("onArrancarShow()");
    assert.ok(salirAlAire > 0 && cuenta > salirAlAire, "la cuenta tiene que ir despues de salir al aire");
    assert.ok(arranca > cuenta, "el show tiene que arrancar despues de la cuenta");
    assert.match(maquina, /SALIENDO AL AIRE/);
    assert.match(maquina, /EL SORTEO EMPIEZA EN/);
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
    // Un toque: cuando la cuenta llega a cero, el sorteo de verdad si el cupo esta completo, y si no
    // el ensayo. Y el mismo boton sale al aire.
    assert.match(panel, /if \(isReady\) onSortearOficial\(\);\s*\n\s*else if \(!enMarcha\) onArrancarShow\(\);/);
    assert.match(panel, /await salirAlAire\(\)|void salirAlAire\(\)/);
  });

  it("la consulta del torneo pide columnas que existen (el error que dejo el aire sin salir)", () => {
    /*
      EL ERROR DE VERDAD, VISTO EN EL TELEFONO: "No salió - column tournaments.scheduled_at does not
      exist". Esta ruta pedia `scheduled_at`, que es columna de `matches` y de `friendly_matches` pero
      NO de `tournaments` -el torneo tiene `starts_on`-. Postgres contestaba eso y el sorteo no salia al
      aire NUNCA desde que se creo este camino. No se veia porque el panel viejo mostraba un mensaje
      propio en lugar del motivo del servidor.

      Queda fijado: si alguien vuelve a pedir una columna del torneo que no existe, esta prueba lo dice
      antes de que lo diga el telefono.
    */
    const puenteLimpio = codigo(puente);
    assert.doesNotMatch(puenteLimpio, /from\("tournaments"\)[\s\S]{0,160}scheduled_at/);
    assert.match(puenteLimpio, /from\("tournaments"\)[\s\S]{0,60}\.select\("id"\)/);
    // La rama del amistoso SI puede pedirla: ahi la columna existe.
    assert.match(puenteLimpio, /from\("friendly_matches"\)[\s\S]{0,60}\.select\("scheduled_at"\)/);
  });

  it("el aviso del sorteo se puede mandar ANTES, por WhatsApp o por donde tenga el telefono", () => {
    /*
      Se pidio: "que se pueda compartir previamente desde el lugar donde se hace el torneo por WhatsApp,
      por redes sociales, para que los usuarios que participan en el torneo sepan que se va a transmitir
      el sorteo". Si el que participa se entera despues del sorteo, no lo mira.
    */
    assert.match(arena, /<DrawShare canal=\{canalAire\} torneo=\{activeDrawTournament\.name\} url=\{urlSorteo\}/);
    // La hoja del telefono primero (WhatsApp, Instagram, lo que tenga) y WhatsApp web si no la ofrece.
    assert.match(aviso, /navigator\.share/);
    assert.match(aviso, /https:\/\/wa\.me\/\?text=/);
    // Cancelar el aviso no es un error: no se cae al plan B por cancelar.
    assert.match(aviso, /Cancelar NO es un error/);
  });

  it("cada bolilla tiene su puesta en escena: sale, pega en el lente, se abre, se muestra y vuela", () => {
    /*
      Se pidio: "cuando sale una bola, la bola esa pegue en el lente de la pantalla, se abra, aparezca
      el equipo y se vaya a colocar en el lugar que corresponde en el fixture".

      Los tiempos se cuentan desde que cambia la extraccion y no se superponen: si el show va mas
      rapido, la proxima bolilla reinicia la escena.
    */
    assert.match(maquina, /revelacionInicioRef\.current = performance\.now\(\);/);
    assert.match(maquina, /const salida = actual \? performance\.now\(\) - revelacionInicioRef\.current : -1;/);
    assert.match(maquina, /if \(actual && salida >= 0 && salida < 3150\) \{/);
    // 1) sale de la boca y crece hacia la camara
    assert.match(maquina, /const escala = 1 \+ avance \* 4\.6;/);
    // 2) pega: flash + onda + sacudida
    assert.match(maquina, /lienzo\.fillStyle = `rgba\(255,255,255,\$\{0\.88 \* \(1 - avance\)\}\)`;/);
    // 3) se abre en dos mitades y aparece el escudo
    assert.match(maquina, /const separacion = avance \* 300;/);
    // 4) se muestra el equipo
    assert.match(maquina, /lienzo\.font = "900 56px system-ui, sans-serif";/);
    // 5) vuela hasta SU lugar: el destino sale de los lugares anotados al dibujar el tablero
    assert.match(maquina, /const slots = new Map<string, \{ x: number; y: number; ancho: number; alto: number \}>\(\);/);
    assert.match(maquina, /const slot = slots\.get\(actual\.team\.shortName\);/);
    // El lugar espera VACIO y marcado en dorado hasta que el escudo aterriza: si el equipo ya estuviera
    // puesto, el vuelo llegaria a un lugar lleno y no se entenderia que paso.
    assert.match(maquina, /if \(acabaDeSalir && enEscena\) \{/);
    // Y mientras tanto la tarjeta de la derecha se corre a un costado, para que el mismo equipo no
    // aparezca tres veces a la vez.
    assert.match(maquina, /lienzo\.globalAlpha = enEscena \? 0\.26 : 1;/);
    /*
      LA ESCENA VIVE ARRIBA, NO CENTRADA.
      Se vio en la transmision real de Kick: con la escena centrada, el nombre del equipo y el destino
      caian ENCIMA de las columnas del tablero y los textos se pisaban. La escena ocupa la franja que
      va del encabezado al tablero (que arranca en alto - 322).
    */
    assert.match(maquina, /const destinoEscena = \{ x: ancho \/ 2, y: alto \* 0\.27 \};/);
    assert.match(maquina, /lienzo\.fillText\(actual\.destination\.slice\(0, 30\), destinoEscena\.x, destinoEscena\.y \+ 178\);/);
  });

  it("la voz gratis corre en el telefono: motor libre, sin cuentas, y se prepara fuera del aire", () => {
    /*
      Con la regla "gratis o nada" las voces lindas por internet quedan afuera (piden cuenta) y la voz
      del telefono no se puede transmitir. La que sirve es el motor LIBRE corriendo en el telefono:
      modelos MIT, sin clave, sin servidor y sin costo por caracter. Y el audio sale por el motor de
      sonido de la app, que es lo unico que llega al canal.

      Tres cosas que no se pueden aflojar:
      1. CARGA DIFERIDA: el motor entra con `import(...)`, asi la app no engorda para quien nunca
         transmite un sorteo.
      2. SE PREPARA FUERA DEL AIRE: generar voz con WebAssembly come micro, y ese micro hace falta para
         transmitir con calidad; si se generara al aire se caerian cuadros del video.
      3. NUNCA SE QUEDA SIN RELATOR: si el motor no esta, si el telefono no lo soporta o si tarda, se
         vuelve a la voz del telefono.
    */
    const vozLibre = read("lib/voz-local.ts");
    assert.match(vozLibre, /await conLimite\(import\("@mintplex-labs\/piper-tts-web"\), 30000\)/);
    /*
      LA VOZ SE ELIGE POR SU NOMBRE, NO POR SU POSICION EN LA LISTA.

      Esto se aflojo una vez y dejo el sorteo con la voz vieja: la libreria devuelve una LISTA de
      voces, y pedirle a una lista las "claves" devuelve los numeros de posicion ("0", "1", "2"...).
      Ninguno empieza con "es_", asi que la app daba por hecho que no habia ninguna voz en español -y
      las siete si estaban- y caia en la voz del telefono.
    */
    assert.match(vozLibre, /const ids = idsDeCatalogo\(catalogo\);/);
    assert.match(vozLibre, /const clave = \(entrada as \{ key\?: unknown \} \| null\)\?\.key;/);
    assert.doesNotMatch(codigo(vozLibre), /Object\.keys\(catalogo\)/);
    // Primero las latinoamericanas: son las que suenan sin el "z" castellano.
    /* PRIMERO LA ARGENTINA. El dueño pidio "una voz argentina o neutra" y no mexicana. La lista sigue
       siendo un respaldo en cascada: si la argentina no viniera en esta version de la libreria, prueba el
       castellano neutro y recien despues las mexicanas, que eran lo unico que habia antes. */
    assert.match(vozLibre, /"es_AR-daniela-medium",/);
    assert.match(vozLibre, /"es_ES-davefx-medium",/);
    assert.match(vozLibre, /"es_MX-ald-medium"/);
    /*
      Y EL MOTOR SALE DE NUESTRA PROPIA APP, NO DE UN CDN.

      La libreria trae escrito a mano un CDN con la version 1.18.0 del motor, pero el motor que la app
      usa de verdad es otro: en esa version vieja no existe el archivo que el motor pide, asi que el
      motor no arrancaba NUNCA y la voz libre quedaba muerta en cualquier telefono.
    */
    assert.match(vozLibre, /const RUTA_DEL_MOTOR = "\/voz\/wasm\/";/);
    assert.match(vozLibre, /tts\.TtsSession\.create\(\{/);
    assert.match(vozLibre, /onnxWasm: RUTA_DEL_MOTOR,/);
    assert.match(vozLibre, /piperWasm: `\$\{tts\.WASM_BASE\}\.wasm`/);
    // Los archivos se copian solos antes de compilar, igual que el motor del recorte de fondo.
    const paquete = JSON.parse(read("package.json"));
    assert.match(paquete.scripts.prebuild, /copiar-voz-wasm\.mjs/);
    const copiador = read("scripts/copiar-voz-wasm.mjs");
    assert.match(copiador, /ort-wasm-simd-threaded\.mjs/);
    assert.match(copiador, /ort-wasm-simd-threaded\.wasm/);
    assert.match(read(".gitignore"), /public\/voz\//);
    assert.match(vozLibre, /estado = "sin-voz";/);
    assert.match(vozLibre, /await conLimite\(tts\.download\(vozElegida\), 300000\)/);
    // Sin cuentas ni claves: en este camino no hay tokens ni APIs pagas.
    assert.doesNotMatch(codigo(vozLibre), /apiKey|api_key|Bearer|authorization/i);
    // El lienzo la usa asi: prepara solo fuera del aire y canta encadenando las piezas.
    assert.match(maquina, /const firma = piezas\.length > 1 \? piezas\.map\(\(pieza\) => pieza\.clave\)\.join\("\|"\) : "";/);
    assert.match(maquina, /if \(firma && firma !== piezasPedidasRef\.current\) \{/);
    assert.match(relato, /if \(local && motor && local\.estado\(\) === "lista"\) \{/);
    /*
      Y EL RELATO DEVUELVE CUANTO TARDA, que es de donde sale el ritmo del sorteo.
      
      Antes el cuadro cantaba por su cuenta -`void motor.decirPiezas(clips)`, sin esperar a nadie- y el
      show sacaba la bolilla siguiente por reloj. Con dieciseis bolillas los dos relojes se separaban y
      el relato terminaba hablando de un equipo que ya habia salido. Ahora el show lo pide y lo espera.
    */
    assert.match(relato, /if \(clips\.length === claves\.length\) return motor\.decirPiezas\(clips\);/);
    assert.match(reproductor, /const dicho = relatar \? await relatar\(equipo, destino, indice \+ 1, total\) : 0;/);
    assert.ok(
      !/void motor\.decirPiezas\(clips\);/.test(relato),
      "el relato vuelve a dispararse sin esperar, y el show no puede sincronizarse con el"
    );
    /*
      LAS PIEZAS SIGUEN AL TORNEO, NO A UNA LISTA ESCRITA A MANO.

      Esto se hizo mal dos veces, y las dos de la misma manera. Primero fueron 8 grupos y 8 llaves
      escritos a mano, y un eliminatorio de 32 equipos -que arma 16 cruces- se quedaba sin voz de la
      llave 9 en adelante. Despues se estiro esa misma lista a mano, que es el mismo error con otro
      numero: los torneos no son todos iguales (ligas de 4 a 32 equipos, copas de 8/16/32, llaves de
      4/8/16/32), asi que no hay lista que sirva para todos.

      Ahora los destinos salen de `destinosPosibles`, que arma un torneo del tamaño real y le pregunta
      a las mismas funciones que arman el sorteo, y hay una prueba de comportamiento que lo verifica
      torneo por torneo (tests/logic/draw-destinos.test.ts).
    */
    assert.match(relato, /const total = Math\.max\(2, equipos\.length\);/);
    assert.match(relato, /equipos\.forEach\(\(equipo\) => piezas\.push\(\{ clave: `e-\$\{equipo\.shortName\}`, texto: equipo\.nombre \?\? equipo\.shortName \}\)\);/);
    assert.match(relato, /destinos\.forEach\(\(destino\) => piezas\.push\(\{ clave: `d-\$\{destino\}`, texto: `\$\{destino\}\.` \}\)\);/);
    /*
      Y UNA SOLA FUENTE PARA LAS CLAVES.

      Las piezas se armaban en DOS lugares: una lista en el cuadro para generarlas antes del aire y otra en
      el relator para pedirlas durante el show. Alcanzaba con que una letra cambiara en una de las dos para
      que la pieza no se encontrara: la frase entera caia al respaldo del telefono, y ese respaldo NO llega
      al canal. El resultado es que el video se queda sin voz mientras donde estas se escucha perfecto, y
      como el sintoma solo aparece al aire, es de los peores de encontrar.
    */
    assert.match(maquina, /piezasDeVoz = useCallback\(/);
    /* La lista de la maquina sigue saliendo de la MISMA funcion que usa el relator, y ahora incluye el
       torneo porque la pieza de la apertura lo nombra. */
    assert.match(
      maquina,
      /\(\) => piezasDelRelato\(\{ equipos: equiposDeVozRef\.current, destinos: destinosRef\.current, torneo: torneoRef\.current \}\),/
    );
    assert.match(relato, /export function piezasDelRelato\(\{/);
    assert.match(relato, /export function clavesDeLaBolilla\(\{/);
    /* Y LAS CLAVES DE LA ORACION ENTERA SALEN DE UNA SOLA FUNCION TAMBIEN: la usan el que la genera y el
       que la pide. Antes de esto las frases se armaban encadenando cuatro piezas sueltas -el numero, el
       equipo y cada mitad del destino-, y por eso el relato sonaba a audios pegados. */
    assert.match(relato, /export function claveDeLaFrase\(\{ corto, destino, indice \}: \{ corto: string; destino: string; indice: number \}\)/);
    assert.match(relato, /export function frasesDelSorteo\(\{/);
    assert.match(codigo(relato), /return `f-\$\{indice\}-\$\{corto\}-\$\{destino\}`;/);
    assert.doesNotMatch(codigo(maquina), /DESTINOS_DE_VOZ/);
    // Y el tablero recibe las piezas del panel del sorteo, que es quien las saca del torneo.
    assert.match(arena, /destinos=\{panel\.destinos\}/);
    assert.match(arena, /equiposDeVoz=\{panel\.equiposDeVoz\}/);
    const panelSorteo = read("lib/draw-panel.ts");
    assert.match(panelSorteo, /destinos: destinosPosibles\(\{ format, maxTeams, teamCount: total \}\)/);
    assert.match(panelSorteo, /equiposDeVoz: equipos\.map\(\(equipo\) => \(\{ nombre: equipo\.name, shortName: equipo\.short_name \}\)\)/);
    /*
      Y LA VOZ DE RESPALDO SE ESPERA, NO SE ESTIMA.

      Estimar su duracion por cantidad de palabras fue un error que se vio al aire: la estimacion
      quedaba corta, el show sacaba la bolilla siguiente mientras el relator todavia hablaba, y la frase
      nueva se descartaba por estar ocupado. De dieciseis bolillas se cantaban cinco, salteadas.

      Ahora la voz devuelve cuanto TARDO -se espera el aviso de fin del aparato-, asi que el paso
      siguiente arranca cuando esta frase se apago.
    */
    assert.match(relato, /const hablado = vozDelSorteo\(\)\?\.bolilla\(nombre, destino, indice, total\);/);
    assert.match(relato, /if \(hablado\) return hablado;/);
    // El nombre largo del equipo viaja al tablero: es lo que dice el relator.
    assert.match(arena, /const nombresPorShort = new Map\(enrolledTeams\.map\(\(team\) => \[team\.short_name, team\.name\]\)\);/);
    // Y el motor de audio encadena las piezas con su propio reloj, para que suenen como una frase.
    const audio = read("lib/draw-audio.ts");
    assert.match(audio, /async decirPiezas\(piezas: Blob\[\]\) \{/);
    /*
      Y ESPERA A QUE LA FRASE SUENE, que es lo que la vuelve usable como reloj.

      Esto ya se rompio una vez y se escucho al aire: la funcion programaba los audios en el reloj del
      motor y resolvia EN EL ACTO, asi que el show creia que la frase ya estaba dicha cuando recien
      empezaba, sacaba la bolilla siguiente a los dos segundos, y el relato iba quedando atras bolilla
      por bolilla. En la computadora no se notaba porque ahi canta la voz del aparato, que avisa cuando
      termina. Ojo: corregir esto borrando la espera vuelve a romper la sincronia del sorteo entero.
    */
    assert.match(audio, /await new Promise<void>\(\(listo\) => window\.setTimeout\(listo, duracion \* 1000\)\);/);
    assert.ok(
      !/return Math\.max\(0, cursor - arranque\);/.test(audio),
      "decirPiezas vuelve a resolver al programar la frase, sin esperar a que suene: el relato se adelanta"
    );
    assert.match(audio, /let cursor = contexto\.currentTime \+ 0\.06;/);
    assert.match(audio, /cursor \+= bufer\.duration \+ 0\.05;/);
  });

  it("el sorteo tiene relator: canta el torneo, cada bolilla y el cierre", () => {
    /*
      Se pidio agregarle voz al sorteo, "como sea". Se usa la voz del propio telefono.

      DOS COSAS QUE HAY QUE SABER, y estan escritas en el codigo para no olvidarlas:
      1. La voz del telefono NO puede mandarse al canal: sale por el parlante sin pasar por el motor de
         sonido de la pagina, y lo que se transmite es lo que pasa por el motor. Se escucha EN EL LUGAR.
         Para que tambien vaya al canal hay que pasar por archivos de audio o por una voz sintetizada
         por nosotros.
      2. El relator no habla encima de si mismo: si esta diciendo algo, la frase nueva espera.
    */
    const voz = read("lib/draw-voz.ts");
    assert.match(voz, /export function vozDelSorteo\(\): VozDelSorteo \| null \{/);
    assert.match(voz, /const sintesis = window\.speechSynthesis;/);
    /*
      EL ACENTO NO SE DEJA LIBRADO AL APARATO.

      Pedir "es-AR" y confiar en que el navegador acierte fue justo el motivo de que el sorteo sonara
      con el "z" de España: cuando el telefono no tiene la voz argentina, el navegador agarra la
      castellana y nadie se entera. Ahora la voz se elige de la lista del aparato, de la mas cercana a
      la mas lejana, y la de España queda ultima (ni siquiera esta en la lista: se usa solo si no hay
      ninguna otra, y eso lo resuelve `elegirAcento`).
    */
    assert.match(voz, /const ACENTOS_CERCA = \[/);
    assert.match(voz, /const elegida = elegirAcento\(\);/);
    assert.match(voz, /dicho\.voice = elegida;/);
    assert.match(voz, /dicho\.lang = ACENTOS_CERCA\[0\] \?\? "es-AR";/);
    assert.match(voz, /Sorteo de \$\{torneo\}\. Empieza el sorteo\./);
    assert.match(voz, /Bolilla \$\{numero\} de \$\{total\}: \$\{equipo\}\. \$\{paraLeer\(destino\)\}\./);
    /* Y ESPERA A QUE TERMINE LA FRASE, devolviendo cuanto tardo. De ese numero sale el ritmo del sorteo:
       estimarlo por cantidad de palabras fue lo que hizo que el relato salteara bolillas al aire -se
       pedia una frase nueva mientras la anterior sonaba, y se descartaba-. */
    assert.match(voz, /bolilla: \(equipo: string, destino: string, numero: number, total: number\) => Promise<number>;/);
    assert.match(voz, /dicho\.onend = cerrar;/);
    assert.match(voz, /reloj = window\.setTimeout\(cerrar, 20000\);/);
    assert.match(voz, /Sorteo terminado\. Gracias por acompañarnos\./);
    assert.match(voz, /LA VOZ DEL SORTEO NO se puede mandar al canal|NO se puede mandar al canal/);
    /* Y quien la dispara es el SHOW, no el lienzo.
       El lienzo abre y cierra el relato -arranca con el torneo y se despide al cortar- pero la bolilla
       la pide el show, que es el unico que puede esperarla para no sacar la siguiente antes de tiempo. */
    assert.match(maquina, /void anunciarElComienzo\(torneoRef\.current\);/);
    assert.match(maquina, /void anunciarElCierre\(\);/);
    /*
      Y LA APERTURA Y EL CIERRE SALEN POR LA VOZ QUE SI VIAJA AL CANAL.

      Las dos se cantaban con la voz del APARATO, que sale por el parlante sin pasar por el motor de
      sonido: el canal recibia el show entero menos su presentacion y su despedida. Medido con el show
      corriendo en el telefono, antes de este arreglo: de las 16 bolillas, **0** frases por el aparato y
      **16** por la voz libre; y en el cierre, **1** llamada al aparato con "Sorteo terminado. Gracias por
      acompañarnos." -la unica frase que se quedaba afuera del video-.

      Ahora las dos se piden como una bolilla: por la voz libre si la pieza esta, y la del aparato queda de
      respaldo. Es el mismo criterio que gobierna el resto del relato, aplicado a las dos frases que se
      habian quedado sin aplicar.
    */
    assert.match(relato, /export function anunciarElComienzo\(torneo: string\): Promise<number> \{/);
    assert.match(relato, /export function anunciarElCierre\(\): Promise<number> \{/);
    assert.match(codigo(relato), /local\.estado\(\) === "lista"/);
    assert.match(codigo(relato), /return motor\.decirPiezas\(\[pieza\]\);/);
    /*
      Y LA BOLILLA SE CANTA COMO UNA ORACION ENTERA CUANDO EL SORTEO YA ESTA HECHO.

      Con las piezas sueltas cada bolilla eran cuatro audios pegados, y ese pegado es lo que sonaba
      borracho: el audio de cada pieza estaba sano (medido: 22050 Hz, f0 mediana 165,8 Hz, 3,52 silabas
      por segundo). La oracion entera se apoya en la clave de `claveDeLaFrase`, la misma que usa el
      generador: si no coincidiera, la bolilla volveria a las piezas y no habria mejora.
    */
    assert.match(
      codigo(relato),
      /const entera = local\.pieza\(claveDeLaFrase\(\{ corto: equipo\.shortName, destino, indice \}\)\);/
    );
    assert.match(
      codigo(relato),
      /texto: `Bolilla \$\{indice \+ 1\} de \$\{total\}: \$\{bolilla\.nombre \?\? bolilla\.shortName\}, \$\{destino\}\.`/
    );
    assert.match(arena, /relatar: cantarLaBolilla,/);
    assert.match(reproductor, /await relatar\(equipo, destino, indice \+ 1, total\)/);
  });

  it("el sorteo tiene sonido, y el sonido viaja con la transmision", () => {
    /*
      Se pidio "sonido al evento... ruido de bolillero y un ruido realista en cada momento en que va
      funcionando el bolillero", como una produccion de television.

      Dos cosas que no se pueden aflojar:
      1. El sonido esta SINTETIZADO: no se baja ningun archivo. Si el archivo no llega, el vivo queda
         mudo; y ademas no hay derechos de terceros sobre lo que suena.
      2. La pista de audio sale del motor de sonido, NO de un microfono: no se captura nada del
         ambiente. Lo que suena en el canal es lo que el codigo construye, igual que la imagen.
    */
    const audio = read("lib/draw-audio.ts");
    // Los momentos del evento, cada uno con su sonido.
    ["bolillero", "cuenta", "salida", "golpe", "abrir", "revelar", "aterrizar", "sello"].forEach((momento) => {
      assert.match(audio, new RegExp(`\\n\\s*${momento}\\(`), `falta el sonido de "${momento}"`);
    });
    assert.match(audio, /const destino = contexto\.createMediaStreamDestination\(\);/);
    assert.match(audio, /export function sonidoDelSorteo\(\): SonidoDelSorteo \| null \{/);
    // Nada de archivos ni de microfono en este camino.
    assert.doesNotMatch(codigo(audio), /fetch\(|new Audio\(|\.mp3|getUserMedia|getDisplayMedia/);
    // Un compresor antes de salir: un golpe fuerte no puede saturar el audio del canal.
    assert.match(audio, /compresor\.threshold\.value = -12;/);
    // Y la pista se manda con el video por el mismo WebRTC.
    assert.match(panel, /const pistaDeAudio = sonidoDelSorteo\(\)\?\.pistaDeAudio\(\);/);
    /* Y LA PISTA DE AUDIO VIAJA EN EL MISMO FLUJO QUE EL VIDEO.
       Esto estaba fijado AL REVES: la prueba pedia `new MediaStream([pistaDeAudio])`, o sea un flujo
       separado, que es justo lo que rompia el audio en el canal. El motor de sonido alimentaba el parlante
       -por eso el dueño escuchaba la voz dentro del celular- y su propio flujo, pero el puente que reenvia
       a Kick toma los datos del PRIMER flujo: se quedaba con el video y tiraba el audio.
       Ahora la pista se suma al flujo del video ANTES de armar el equipo, asi que las dos viajan juntas en
       la misma seccion del SDP y el puente no tiene de donde elegir. Si alguien vuelve a separarlas,
       el canal se queda sin voz otra vez. */
    assert.match(panel, /if \(pistaDeAudio && !salida\.getAudioTracks\(\)\.length\) salida\.addTrack\(pistaDeAudio\);/);
    assert.match(panel, /for \(const pista of salida\.getTracks\(\)\) equipo\.addTrack\(pista, salida\);/);
    // Sobre el CODIGO, sin comentarios: la explicacion del arreglo nombra el flujo separado a proposito.
    assert.doesNotMatch(codigo(panel), /new MediaStream\(\[pistaDeAudio\]\)/);
    // La escena dispara cada sonido UNA vez, y el bolillero suena mientras gira y calla cuando para.
    assert.match(maquina, /if \(faseSonidoRef\.current < 1\) \{ sonido\.salida\(\); faseSonidoRef\.current = 1; \}/);
    assert.match(maquina, /if \(salida >= 620 && faseSonidoRef\.current < 2\) \{ sonido\.golpe\(\);/);
    assert.match(maquina, /if \(salida >= 1250 && faseSonidoRef\.current < 4\) \{/);
    assert.match(maquina, /sonido\.revelar\(\);/);
    assert.match(maquina, /if \(salida >= 3150 && faseSonidoRef\.current < 5\) \{ sonido\.aterrizar\(\);/);
    assert.match(maquina, /sonido\.bolillero\(true\);/);
    assert.match(maquina, /sonidoDelSorteo\(\)\?\.bolillero\(false\);/);
    // Y al cortar, se calla.
    assert.match(panel, /sonidoDelSorteo\(\)\?\.callar\(\);/);
  });

  it("la marca del canal aparece cada 20 segundos, como el sello de un canal de aire", () => {
    assert.match(maquina, /const cicloSello = transcurrido % 20;/);
    assert.match(maquina, /if \(cicloSello < 5\.4\) \{/);
    assert.match(maquina, /lienzo\.globalAlpha = 0\.42 \* visible;/);
    assert.match(maquina, /lienzo\.fillText\("FULBITO", xSello \+ 20, ySello \+ 24\);/);
    /*
      Y LA OTRA MITAD DE LAS VECES, EL COMERCIAL.
      Se pidio: "agregarle en el banner el link para descargar o transmitir sus torneos de la forma en
      que los estan viendo... como un comercial atractivo". El sello rota: una vuelta la marca con el
      canal, la siguiente el aviso con la direccion. El que esta mirando el sorteo de otro es
      exactamente quien puede querer el suyo.
    */
    assert.match(maquina, /const esMarca = Math\.floor\(transcurrido \/ 20\) % 2 === 0;/);
    assert.match(maquina, /lienzo\.fillText\("¿TU TORNEO ASÍ\?", xSello \+ 20, ySello \+ 24\);/);
    assert.match(maquina, /lienzo\.fillText\("fulbitoarena\.com\.ar", xSello \+ 34 \+ anchoAviso, ySello \+ 24\);/);
  });

  it("el aviso va al canal por el que sale el sorteo, con su enlace y su logo", () => {
    /*
      Se pidio: "el enlace de invitar a la transmision tiene que salir tambien el enlace del canal...
      si el sorteo lo va a hacer por Kick, se tiene que enviar el enlace del canal de Kick. Si el
      usuario hace el sorteo por YouTube, lo tiene que enviar al enlace con YouTube. La imagen: si hace
      el sorteo mediante Kick, una imagen del sorteo con el logo de Kick; si es por YouTube, con el
      logo de YouTube".

      Y una cosa que no se puede aflojar: el canal tiene que ser UNO SOLO. Lo elige el control del aire
      -que es el que decide por donde sale la transmision- y el aviso usa ese mismo. Con dos estados
      separados, el aviso podria mandar a Kick mientras el sorteo sale por YouTube.
    */
    assert.match(arena, /const \[canalAire, setCanalAire\] = useState<"kick" \| "youtube">\("kick"\);/);
    assert.match(arena, /canalesSorteo\.find\(\(channel\) => channel\.provider === canalAire\)\?\.watchUrl/);
    // El mismo canal alimenta el aire y el aviso.
    assert.match(arena, /canal=\{canalAire\}/);
    assert.match(arena, /onCanal=\{setCanalAire\}/);
    assert.doesNotMatch(panel, /useState<"kick" \| "youtube">/);
    // Y la placa lleva el logo del canal que corresponde, del mismo dibujo que usa la transmision.
    assert.match(aviso, /export function dibujarPlacaDelSorteo/);
    assert.match(aviso, /dibujarLogoDeCanal\(ctx, canal, 70, 340, 84\)/);
    const logos = read("lib/canal-logos.ts");
    assert.match(logos, /ctx\.fillStyle = "#53fc18";/);
    assert.match(logos, /ctx\.fillText\("KICK", x \+ Math\.round\(alto \* 0\.42\), y \+ Math\.round\(alto \/ 2\) \+ 1\);/);
    assert.match(logos, /ctx\.fillStyle = "#ff2d2d";/);
    assert.match(logos, /ctx\.fillText\("YouTube", x \+ Math\.round\(alto \* 1\.12\), y \+ Math\.round\(alto \/ 2\) \+ 1\);/);
    // Y el sello que aparece cada tanto en el vivo usa ESE mismo logo.
    assert.match(maquina, /dibujarLogoDeCanal\(lienzo, canalRef\.current, xSello \+ 244, ySello \+ 9, 28\)/);
    // La placa viaja adjunta cuando el telefono acepta imagenes.
    assert.match(aviso, /navigator\.canShare\?\.\(\{ files: \[archivo as File\] \}\)/);
    assert.match(aviso, /new File\(\[bytes\], `sorteo-\$\{canal\}\.png`, \{ type: "image\/png" \}\)/);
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
