import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

/*
  El fin de linea se normaliza a proposito: en Windows el working copy es CRLF, y una regex multilinea sin
  normalizar no encuentra nada -o encuentra por casualidad-, asi que el veredicto dependeria del sistema
  operativo. Ver `scripts/revisar-tests-crlf.mjs`.
*/
function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  LA CARTA DEL GOL: UNA SOLA PIEZA, UNA SOLA FUENTE DE NUMEROS, Y SE PUEDE MIRAR SIN FILMAR.

  POR QUE ESTA PRUEBA EXISTE, CON EL PROBLEMA QUE LA ORIGINO

  La tarjeta del gol se dibujaba adentro de `components/phone-broadcast.tsx`, que es la pantalla del
  telefono que transmite. Eso tenia dos consecuencias malas, y las dos son las que esta prueba evita:

    1. Para ver como quedaba la carta habia que SALIR AL AIRE y meter un gol. Revisar un diseño costaba un
       partido. (Ahora: `node mirar-tarjeta-del-gol.mjs` escribe una foto de la carta, con el mismo codigo
       que sale al aire.)
    2. Los numeros de la carta -el OVR, las seis barras y el rasgo- podian calcularse en un lado y en otro
       por separado. El OVR del aire y el de la ficha del jugador en la app tienen que ser el MISMO numero
       para el mismo jugador; si se calculan dos veces, un dia dicen cosas distintas.

  QUE CUSTODIA, ENTONCES

    a. Que el dibujo viva en `lib/gol-tarjeta.ts` y que la pantalla del telefono solo delegue.
    b. Que los numeros salgan de `lib/player-card-data`, que es la misma pieza que usa la carta de la app.
    c. Que el plantel que viaja al vivo lleve los datos crudos que esas cuentas necesitan (goles, tarjetas y
       los partidos jugados del equipo), y la foto de la CARTA ademas de la cara.
    d. Que la herramienta para mirar la carta siga existiendo y dibuje el codigo de verdad.
    e. Que la formula del OVR tenga UNA sola definicion en el codigo: si alguien la vuelve a escribir
       adentro de un componente, esto lo dice.
*/

describe("la carta del gol", () => {
  const tarjeta = read("lib/gol-tarjeta.ts");
  const componente = read("components/phone-broadcast.tsx");
  const overlay = read("lib/live-overlay.ts");
  const piezaDeDatos = read("lib/player-card-data.ts");
  const cartas = read("lib/share-card-renderers.ts");
  const herramienta = read("mirar-tarjeta-del-gol.mjs");

  it("la pantalla del telefono delega el dibujo en la pieza de la carta", () => {
    assert.match(componente, /import \{\s*\n\s*dibujarGolDelEquipo,\s*\n\s*dibujarGolTarjeta as dibujarTarjetaDelGol,\s*\n\s*type GolEnPantalla\s*\n\} from "@\/lib\/gol-tarjeta";/);
    assert.match(componente, /dibujarTarjetaDelGol\(lienzo, gol, ancho, alto, avance, dibujarEscudo\);/);
    // Y no quedo una segunda copia del dibujo adentro del componente: la unica definicion esta en la pieza.
    assert.doesNotMatch(componente, /lienzo\.fillText\("FULBITO"/);
    assert.doesNotMatch(componente, /const IRIS = \[/);
    assert.equal((componente.match(/function dibujarGolTarjeta\(/g) ?? []).length, 1);
  });

  it("los numeros de la carta tienen una sola definicion en todo el codigo", () => {
    /*
      La cuenta del OVR vivia en `share-card-renderers` (la carta de la app) y en `arena-experience` (la
      ficha) -dos copias, que es lo que este archivo viene a evitar para el vivo-. Ahora la definicion
      canonica es `lib/player-card-data`: la carta de la app la importa de ahi, y la del vivo tambien.
    */
    assert.match(piezaDeDatos, /export function getPlayerRating\(player: JugadorParaLaCarta, team\?: EquipoParaLaCarta\): number \{/);
    assert.match(piezaDeDatos, /export function playerGameStats\(player: JugadorParaLaCarta, team\?: EquipoParaLaCarta\): PlayerStatLine\[\] \{/);
    assert.match(piezaDeDatos, /export function playerTraitTitle\(player: JugadorParaLaCarta, team\?: EquipoParaLaCarta\): string \{/);

    // La carta que se comparte desde Equipo ya NO define la cuenta por su cuenta: la importa.
    assert.match(cartas, /import \{ getPlayerRating, playerGameStats, playerTraitTitle \} from "@\/lib\/player-card-data";/);
    assert.ok(
      !/^function getPlayerRating\(/m.test(cartas),
      "la carta de la app no puede volver a calcular el OVR por su cuenta: tiene que usar lib/player-card-data"
    );
    assert.ok(
      !/^function playerGameStats\(/m.test(cartas),
      "la carta de la app no puede volver a calcular las barras por su cuenta"
    );

    // Y el vivo la usa desde la pantalla, no desde la pieza de dibujo.
    assert.match(componente, /import \{ playerCardNumbers \} from "@\/lib\/player-card-data";/);
    assert.match(componente, /const numeros = jugador\s*\?\s*playerCardNumbers\(/);
    assert.doesNotMatch(tarjeta, /function getPlayerRating\(/);
  });

  it("el plantel que viaja al vivo lleva los datos crudos que la carta necesita", () => {
    // Los goles y las tarjetas del jugador, y los partidos jugados del equipo: la entrada de las cuentas.
    assert.match(overlay, /select\([\s\S]{0,220}goals,yellow_cards,red_cards[\s\S]{0,40}\)/);
    assert.match(overlay, /goals: Number\(member\.goals \?\? 0\),/);
    assert.match(overlay, /yellowCards: Number\(member\.yellow_cards \?\? 0\),/);
    assert.match(overlay, /redCards: Number\(member\.red_cards \?\? 0\)/);
    assert.match(overlay, /played: number;/);
    // La foto de la carta, con el mismo criterio que la carta de la app.
    assert.match(overlay, /cardPhotoUrl: playerCardImage\(member\)/);
    // Y el apodo y el puesto completo, que son las dos lineas de arriba de la carta.
    assert.match(overlay, /alias: \(member\.alias \?\? ""\)\.trim\(\),/);
    assert.match(overlay, /positionLong: \(member\.position \?\? ""\)\.trim\(\),/);
  });

  it("los partidos jugados se cuentan con la misma regla que la tabla de posiciones", () => {
    /*
      Si `played` se contara distinto, el OVR del aire no seria el de la app: la cuenta le suma hasta 10
      puntos por experiencia. La regla de la tabla (`lib/standings.ts`) es: terminado y con marcador. Y se
      cuenta con un select chico, no bajando el torneo entero: el overlay se pide cada pocos segundos.
    */
    assert.match(overlay, /function loadPlayedCounts\(/);
    assert.match(overlay, /\.eq\("status", "final"\)/);
    assert.match(overlay, /\.not\("home_score", "is", null\)/);
    assert.match(overlay, /\.not\("away_score", "is", null\)/);
    // Con torneo se cuenta de una sola lectura; sin torneo, dos conteos exactos que no bajan filas.
    assert.match(overlay, /\.select\("home_team_id,away_team_id"\)/);
    assert.match(overlay, /count: "exact", head: true/);
  });

  it("la foto de la carta no ensucia el canvas: se pide por nuestra direccion", () => {
    // Es la razon por la que existe el proxy: una imagen de otro dominio marca el canvas y el navegador
    // prohibe transmitirlo. Vale para la foto del jugador igual que para el escudo.
    assert.match(componente, /imagen\.src = `\/api\/live\/escudo\?url=\$\{encodeURIComponent\(url\)\}`;/);
    assert.match(componente, /const fotoDeLaCarta = jugador\?\.cardPhotoUrl \|\| jugador\?\.photoUrl \|\| "";/);
    assert.match(componente, /foto: fotoDeLaCarta \? cargarRetrato\(fotoDeLaCarta\) : null/);
    assert.match(componente, /if \(jugador\.cardPhotoUrl\) cargarRetrato\(jugador\.cardPhotoUrl\);/);
  });

  it("la carta se puede mirar sin filmar, y la herramienta dibuja el codigo de verdad", () => {
    /*
      Un diseño que solo se puede revisar saliendo al aire se revisa mal (o no se revisa). La herramienta
      compila la pieza y la dibuja en un Chromium: si dibujara su propia version del diseño, mostraria una
      carta que no es la que sale al aire y no serviria de nada. Por eso se le exige que compile
      `lib/gol-tarjeta.ts` y que llame a `dibujarGolTarjeta`.
    */
    assert.match(herramienta, /"lib\/gol-tarjeta\.ts"/);
    assert.match(herramienta, /dibujarGolTarjeta\(lienzo, gol, ancho, alto, 0\.5, dibujarEscudo\);/);
    assert.match(herramienta, /const canvas = document\.getElementById\("video"\);/);
    // Y tiene que poder mostrar el caso del hat trick y el del numero que no esta en el plantel.
    assert.match(herramienta, /--hat-trick/);
    assert.match(herramienta, /--sin-numeros/);
  });

  it("sin numeros la carta no inventa un OVR: se dibuja sin el disco y sin las barras", () => {
    // El caso real: el que transmite canta un gol de un numero que no esta cargado. Hay numero y escudo,
    // pero no hay goles ni tarjetas, asi que un OVR seria un dato que nadie calculo.
    assert.match(tarjeta, /const conNumeros = gol\.ovr > 0;/);
    assert.match(tarjeta, /if \(conNumeros\) \{/);
    assert.match(tarjeta, /const barras = conNumeros \? \(gol\.stats \?\? \[\]\)\.slice\(0, 6\) : \[\];/);
    // El estado por defecto del que canta sin plantel: sin numeros.
    assert.match(componente, /ovr: numeros\?\.ovr \?\? 0,/);
    assert.match(componente, /stats: numeros\?\.stats \?\? \[\]/);
  });

  it("el gol del equipo es el escudo y la palabra, no una carta", () => {
    /*
      LO QUE PIDIO EL DUEÑO DEL CANAL. Cuando se canta un gol todavia no se sabe quien lo hizo, y salia la
      misma carta grande con el nombre del club en el lugar del jugador: una carta sin cara, sin OVR y sin
      numeros. Visto transmitiendo, la pidio sacar: "solamente el escudo del equipo, que diga Gol".

      La pildora es eso: el escudo del clubito y la palabra GOL. Sin disco de OVR, sin nombre grande, sin las
      seis barras y sin el sello: nada de la carta.
    */
    assert.match(tarjeta, /export function dibujarGolDelEquipo\(/);
    assert.match(tarjeta, /const texto = "GOL";/);
    assert.match(tarjeta, /lienzo\.fillText\(texto, x \+ relleno \+ escudoRadio \* 2 \+ altoPildora \* 0\.34/);
    assert.match(tarjeta, /x \+ relleno \+ escudoRadio,\s*\n\s*y \+ altoPildora \/ 2,\s*\n\s*escudoRadio/);
    // La pildora, no un rectangulo de carta: el radio es la mitad del alto.
    assert.match(tarjeta, /lienzo\.roundRect\(x, y, anchoPildora, altoPildora, altoPildora \/ 2\);/);

    // Y no dibuja nada de la carta.
    const pildora = tarjeta.slice(tarjeta.indexOf("export function dibujarGolDelEquipo("), tarjeta.indexOf("export function dibujarGolTarjeta("));
    for (const pieza of ["discoRadio", "OVR", "barras", "FULBITO", "nombreChico", "lineaPuesto", "rasgo"]) {
      assert.ok(!pildora.includes(pieza), `la pildora del gol del equipo no puede dibujar ${pieza}`);
    }
  });

  it("la carta manda: la pildora solo sale cuando no hay carta", () => {
    // Dos graficos grandes en el mismo lugar serian un bulto. La regla es explicita en el dibujo.
    assert.match(componente, /if \(golDelEquipo && !golRef\.current\) \{/);
    // Sin autor se arma la pildora (y se apaga la carta); con autor, la carta (y se apaga la pildora).
    assert.match(componente, /golRef\.current = \{ \.\.\.enPantalla, inicio: Date\.now\(\) - inicioRef\.current \};/);
    assert.match(componente, /golDelEquipoRef\.current = null;/);
    assert.match(componente, /golDelEquipoRef\.current = \{\s*\n\s*\.\.\.enPantalla,\s*\n\s*inicio: Date\.now\(\) - inicioRef\.current,\s*\n\s*ms: overlayGolDurationMs/);
  });

  it("la pildora tambien queda durante la repeticion: es la marca de la repeticion", () => {
    /*
      La repeticion graba la camara limpia y los graficos los dibuja la pantalla en vivo por encima, asi que
      la pildora puede quedar durante todo el video. Es lo que dice de quien fue el gol que se esta viendo
      de nuevo -lo que pidio el dueño del canal: "debe quedar en la repeticion"-.
    */
    assert.match(componente, /const finDelVideo = repeticionRef\.current\.fin;/);
    assert.match(componente, /const aparece = Math\.max\(ahora, golRef\.current \? golRef\.current\.inicio \+ overlayGolDurationMs : ahora\);/);
    assert.match(componente, /golDelEquipoRef\.current = \{ \.\.\.equipoDelGol, inicio: aparece, ms: finDelVideo - aparece \};/);
    // Arranca cuando la carta se va, no antes: se calcula, no se adivina.
    assert.match(componente, /const equipoDelGol = golRef\.current \?\? golDelEquipoRef\.current;/);
    // Y se borra solo cuando termina su tiempo (el de la repeticion).
    assert.match(componente, /const avancePildora = \(desde - golDelEquipo\.inicio\) \/ golDelEquipo\.ms;/);
    assert.match(componente, /if \(avancePildora > 1\) golDelEquipoRef\.current = null;/);
    // Deshacer un gol tambien borra su pildora: no se puede marcar un gol que se acaba de anular.
    assert.match(componente, /golDelEquipoRef\.current = null;\s*\n\s*const guardado = await guardarGol\(lado, -1\);/);
  });

  it("en el hat trick la carta gira y atras dice HAT TRICK", () => {
    /*
      Lo pidio el dueño del canal: con tres goles, la carta da vuelta, atras dice HAT TRICK y vuelve a la
      carta del jugador, con un giro lento. El volteo se calcula en `volteoDeHatTrick` (probado en
      `tests/logic/volteo-hat-trick.test.ts`) y acá se custodia que el dibujo sea el que corresponde: que el
      angostamiento se aplique a la carta ENTERA -no a un pedazo-, que la cara cambie cuando no se nota, y
      que la espalda diga lo que tiene que decir.
    */
    assert.match(tarjeta, /const volteo = hatTrick \? volteoDeHatTrick\(avance\) : \{ escalaX: 1, dorso: false \};/);
    // El giro es de la carta entera: el angostamiento envuelve todo lo que se dibuja.
    assert.match(tarjeta, /lienzo\.translate\(eje, 0\);\s*\n\s*lienzo\.scale\(Math\.max\(0\.02, volteo\.escalaX\), 1\);\s*\n\s*lienzo\.translate\(-eje, 0\);/);
    // La espalda se dibuja sola y se sale: nunca las dos caras a la vez.
    assert.match(tarjeta, /if \(volteo\.dorso\) \{\s*\n\s*dibujarElDorso\(/);
    assert.match(tarjeta, /function dibujarElDorso\(/);
    // Lo que dice la espalda: el grito, de quien es, cuantos goles lleva y el sello.
    assert.match(tarjeta, /lienzo\.fillText\("HAT TRICK", x \+ tarjetaAncho \/ 2, y \+ tarjetaAlto \* 0\.46/);
    assert.match(tarjeta, /const suelto = \[gol\.numero !== null \? `#\$\{gol\.numero\}` : "", `\$\{gol\.delJugador\} GOLES`\]/);
    // Y el borde dorado entero, que es lo que hace reconocer la carta de lejos.
    assert.match(tarjeta, /lienzo\.strokeStyle = "rgba\(255, 213, 86, \.95\)";\s*\n\s*lienzo\.lineWidth = borde \* 1\.5;/);
    // El giro NO existe fuera del hat trick: un gol comun no gira.
    assert.doesNotMatch(tarjeta, /volteoDeHatTrick\((?!avance)/);
  });

  it("el clip de cada gol se aparta cuando su ventana existe, para que la cola no lo pierda", () => {
    /*
      EL PROBLEMA, MEDIDO. El video se guarda en tramos de 5 segundos y el buffer conserva 30 segundos; la
      ventana de un gol es de 13. Como cada repeticion ocupa la pantalla 18,7 segundos, la cola se drena mas
      lento de lo que se llena: con tres goles seguidos, el tercero cumplia 42 segundos de espera, el buffer
      ya habia tirado su video y se quedaba SIN repeticion (con un mensaje que ademas era falso).

      LA SOLUCION. Apenas el gol cumple sus 4 segundos, su ventana esta entera en el buffer: ese es el
      momento de apartarla y guardarla CON el gol en la cola. Como son los mismos objetos inmutables que el
      buffer iba a descartar, apartarlos no copia video: solo mantiene vivo el pedazo. Asi la cola puede ser
      larga y cada gol reproduce su clip entero.
    */
    // La cola ya no guarda una hora suelta: guarda el gol con su clip apartado.
    assert.match(componente, /const golesPendientesRef = useRef<Array<\{ gol: number; tramos: Array<\{ t: number; dato: Blob \}> \| null \}>>\(\[\]\);/);
    assert.match(componente, /if \(ahora >= vencido && !pendiente\.tramos\) \{/);
    assert.match(componente, /pendiente\.tramos = trozosRef\.current\.filter\(/);
    // Y la repeticion acepta el material ya apartado, en vez de buscarlo en el buffer de ese momento.
    assert.match(componente, /async function pasarRepeticion\(desde: number, hasta: number, tramosListos\?: Array<\{ t: number; dato: Blob \}>\) \{/);
    assert.match(componente, /const tramos = tramosListos \?\? trozosRef\.current\.filter\(/);
    assert.match(componente, /void pasarRepeticion\(pendiente\.gol - repeticionAntesSegundos \* 1000, hasta, tramos\);/);
    // Sin material sale de la cola al instante y dice la verdad: no frena a los que vienen atras.
    assert.match(componente, /if \(tramos\.length < 2\) \{\s*\n\s*\/\/ Sin material no hay repeticion posible/);
    // Y la cola tiene tope: cada gol en espera se queda con ~4 MB de video en memoria.
    assert.match(componente, /const repeticionesEnColaMaximas = 6;/);
    assert.match(componente, /if \(golesPendientesRef\.current\.length >= repeticionesEnColaMaximas\) \{/);
  });
});
