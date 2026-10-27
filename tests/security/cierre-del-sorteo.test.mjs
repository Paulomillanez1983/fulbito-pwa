import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8").replace(/\r\n/g, "\n");

const cuadro = leer("components/draw-machine-canvas.tsx");
const fixtures = leer("lib/fixtures.ts");
// La placa vive aparte desde que se dibuja con escudos: asi se puede capturar sin hacer un sorteo entero.
const placa = leer("lib/placa-de-cierre.ts");

/**
 * EL CIERRE DEL SORTEO: EL FIXTURE Y EL SALUDO A LOS EQUIPOS.
 *
 * Cuando cae la ultima bolilla, el cuadro se da vuelta y muestra el fixture entero -las cuatro zonas,
 * sus equipos y las fechas de cada una- y se despide deseandole suerte a todos. Antes el sorteo
 * terminaba con una lista de zonas: lindo, pero el equipo que acababa de salir sorteado todavia no
 * sabia cuando juega ni contra quien.
 *
 * Lo que estas pruebas cuidan es la parte dificil, que no es el dibujo: es CUANDO se enciende. El
 * tablero puede estar lleno por dos motivos opuestos -porque el sorteo acaba de terminar, o porque el
 * torneo ya venia sorteado- y confundirlos dejaria un cartel de cierre tapando el tablero para
 * siempre.
 */
describe("el cierre del sorteo en el aire", () => {
  it("solo se enciende si el sorteo termino EN ESTA pantalla", () => {
    // La ultima bolilla: cuando el indice que salio es el ultimo de los que habia que sacar.
    assert.match(cuadro, /actual\.index >= actual\.total - 1/);
    assert.match(cuadro, /vioLaUltimaBolillaRef\.current = true;/);
    // Y el tablero tiene que estar completo de verdad: ninguna columna con lugares vacios.
    assert.match(cuadro, /columna\.equipos\.every\(\(equipo\) => !SIN_EQUIPO\.test\(equipo\.shortName\)\)/);
    // No se enciende mientras la maquina gira, ni dos veces.
    assert.match(cuadro, /vioLaUltimaBolillaRef\.current && tableroCompleto && !girandoRef\.current && puenteDesdeRef\.current === 0/);
    // Y se dibuja una vez y se va: si no, el cartel taparia el tablero para siempre.
    assert.match(cuadro, /desdeElCierre >= 0 && desdeElCierre < CIERRE_MS/);
    /* ANTES DEL CUADRO VA EL PUENTE, y esto es lo que cambio de orden: la salida del bolillero y la
       entrada del fixture ya no son dos cosas pegadas. El reloj del cierre arranca recien cuando el puente
       termino, asi que el cuadro NO puede aparecer antes que la marca. Si alguien invierte esas dos fases,
       el publico ve el fixture y despues la marca: al reves de lo pedido. */
    assert.match(cuadro, /export const PUENTE_MS = 2600;/);
    /* EL PUENTE NO LE ROBA TIEMPO AL FIXTURE. Esto es el arreglo de una regresion que reporto el dueño
       ("ahora no se ve el fixture al final ni el logo de cierre"): el puente retrasaba la placa 2,6 s y
       ese retraso se le descontaba al fixture, que vive en una ventana de 26 s. Ahora los dos relojes
       arrancan en el mismo instante y el puente se dibuja ENCIMA, despues de la placa. Si alguien vuelve a
       poner el arranque de la placa detras del puente, el fixture se recorta otra vez. */
    assert.match(cuadro, /cierreDesdeRef\.current = puenteDesdeRef\.current;/);
    assert.match(cuadro, /const desdeElPuente = puenteDesdeRef\.current \? performance\.now\(\) - puenteDesdeRef\.current : -1;/);
  });

  it("la cinta lleva el logo, el torneo centrado y la tarjeta avisa la ultima bola", () => {
    /*
     * TRES PEDIDOS DEL DUEÑO, TRES COSAS QUE SE FIJAN ACA.
     *
     * - El logo original de la app en lugar del texto "FULBITO ARENA" (con el texto de respaldo, para que
     *   nunca quede un hueco si la imagen no llego: es la cinta que se ve todo el show).
     * - El nombre del torneo CENTRADO en la cinta, no pegado a la marca.
     * - La ultima bolilla anunciada como ULTIMA BOLA en dorado: es el momento que el publico espera y
     *   antes se veia igual que la primera ("EXTRACCION 16/16").
     */
    // Y el logo con movimiento circular lento, "como un globo terraqueo": una vuelta cada 24 segundos,
    // con un arco dorado barriendo el anillo (es lo que da la sensacion de giro continuo).
    assert.match(cuadro, /const giroDelLogo = \(performance\.now\(\) \/ 24000\) \* Math\.PI \* 2;/);
    assert.match(cuadro, /lienzo\.translate\(60, centroDelLogo\);/);
    assert.match(cuadro, /dibujarLogo\(lienzo, 0, 0, 40\);/);
    /* Y EL LOGO SE PIDE SIN ESPERAR A ESTAR LISTO. Esto se midio en el telefono: con la guarda adelante
       ("si ya esta lista"), la cinta mostraba el texto y el logo NO aparecia nunca, porque la imagen la
       crea `dibujarLogo` la primera vez que se la llama: guardada detras de su propia condicion, jamas se
       pedia. El texto es solo el respaldo de un frame. */
    assert.match(cuadro, /if \(!\(marca && marca\.complete && marca\.naturalWidth > 0\)\) \{/);
    assert.match(cuadro, /lienzo\.fillText\("FULBITO ARENA", 34, 39\);/);
    assert.match(cuadro, /lienzo\.fillText\(torneoRef\.current\.slice\(0, 42\), ancho \/ 2, 40\);/);
    assert.match(cuadro, /const esLaUltima = Boolean\(actual && actual\.total > 0 && actual\.index >= actual\.total - 1\);/);
    assert.match(cuadro, /`ULTIMA BOLA · \$\{actual\.index\}\/\$\{actual\.total\}`/);
    // Y el marco de la tarjeta: fondo propio, filete doble y banda dorada detras del rotulo.
    assert.match(cuadro, /const fondoTarjeta = lienzo\.createLinearGradient\(panelX, 96, panelX, 96 \+ panelAlto\);/);
    assert.match(cuadro, /lienzo\.roundRect\(panelX \+ 8, 104, panelAncho - 16, panelAlto - 16, 16\);/);
  });

  it("la cinta es un pase promocional y el fondo de la tarjeta trabaja", () => {
    /*
     * DOS PEDIDOS DEL DUEÑO.
     *
     * 1. "La parte superior: utilizarla como esta, pero hacer tambien un pase, que cada 4 segundos parezca
     *    FULBITO LATAM, despues fulbitoarena.com.ar, y despues un banner, como si fuese televisivo, siempre
     *    promocionando la app."
     *    Se fija lo que no se puede perder: el pase TIENE que incluir el torneo -si no, se cambia
     *    informacion por publicidad-, la duracion de 4 segundos, los textos de marca y direccion, y que el
     *    reloj sea `performance.now()` y no el del show: si fuera el del show, la cinta quedaria congelada
     *    cuando el sorteo esta quieto, justo cuando mas se la mira.
     *
     * 2. "En el recuadro del equipo, aprovechar el fondo." Se fija que el fondo tenga las cuatro cosas:
     *    reflector, marca de agua del numero, tira de avance (una marca por bolilla) y las diagonales.
     *    La tira de avance es la que convierte el aire muerto en informacion: cuanto falta.
     */
    assert.match(cuadro, /const PASE_MS = 4000;/);
    assert.match(cuadro, /const ahoraDeLaCinta = performance\.now\(\);/);
    assert.match(cuadro, /{ grande: "FULBITO LATAM", chico: "EL SORTEO OFICIAL EN VIVO", dorado: true },/);
    assert.match(cuadro, /\{ grande: "fulbitoarena\.com\.ar", dorado: true \},/);
    assert.match(cuadro, /banner: "DESCARGALA GRATIS"/);
    // El torneo sigue en el pase: es el dato que el publico necesita para saber que esta mirando.
    assert.match(cuadro, /lienzo\.fillText\(torneoRef\.current\.slice\(0, 42\), ancho \/ 2, 40\);/);
    // El fondo de la tarjeta.
    assert.match(cuadro, /const reflector = lienzo\.createRadialGradient\(centro, centroTarjeta, 18, centro, centroTarjeta, 215\);/);
    assert.match(cuadro, /lienzo\.font = "900 150px system-ui, sans-serif";/);
    // La tira va pegada al borde de abajo: a 30 px del borde caia encima de "Llave N / visitante"
    // (las dos cosas van centradas, asi que se pisaban). Esto se vio en la captura del canvas real.
    assert.match(cuadro, /const yMarcas = 96 \+ panelAlto - 13;/);
    assert.match(cuadro, /lienzo\.roundRect\(arranqueMarcas \+ marca \* paso - anchoMarca \/ 2, yMarcas, anchoMarca, 6, 3\);/);
  });

  it("la transmision se corta sola siete segundos despues de la placa", () => {
    /*
     * EL PEDIDO: "que la transmision en vivo tenga el corte automatico una vez que haya terminado el
     * sorteo... siete segundos despues de terminar la placa, adaptado al tipo de sorteo".
     *
     * LO QUE ESTAS LINEAS CUIDAN, que es lo que aca puede hacer daño de verdad: cortar de mas no se ve
     * raro, se pierde el show. Por eso se fija que el corte no se dispare si NO hay nada al aire, que se
     * limpie solo si el organizador corta a mano, y que el tiempo salga de UNA constante compartida con el
     * cuadro. Si alguien alarga la placa en el cuadro y no aca, la transmision se corta EN MEDIO del cuadro,
     * en vivo: por eso la duracion no puede quedar escrita dos veces.
     */
    const panel = leer("components/draw-broadcast.tsx");
    /* EL AVISO SALE DE LA PLACA MISMA, no de una resta de tiempos. Esto es lo que se arreglo despues de la
       regresion: el panel estimaba cuando terminaba el cierre sumando duraciones, y esa cuenta podia cortar
       la transmision con el fixture todavia en pantalla. */
    assert.match(panel, /if \(cuadroRef\.current\?\.dataset\.cierre !== "listo"\) return;/);
    assert.match(panel, /const segundos = 7;/);
    assert.match(panel, /corteAutomaticoRef\.current = window\.setTimeout\(cortar, segundos \* 1000\);/);
    // Una sola vez, y se limpia si el organizador corta a mano.
    assert.match(panel, /if \(corteYaPedidoRef\.current\) return;/);
    assert.match(panel, /window\.clearTimeout\(corteAutomaticoRef\.current\);/);
    // Y el cuadro publica el aviso en su propio lienzo: cuando el cierre empieza y cuando termina.
    assert.match(cuadro, /lienzo\.canvas\.dataset\.cierre = "en-curso"/);
    assert.match(cuadro, /lienzo\.canvas\.dataset\.cierre = "listo"/);
    assert.match(cuadro, /export const CIERRE_MS = 26000;/);
  });

  it("las fechas que salen al aire son las mismas que se juegan, no una copia", () => {
    /*
     * El cuadro no puede recalcular la rotacion: llama a la misma funcion que el fixture de la base.
     * Una segunda implementacion haria que el fixture del canal y el del sistema fueran distintos.
     */
    assert.match(placa, /const fechas = fechasTodosContraTodos\(/);
    assert.match(placa, /import \{ fechasTodosContraTodos \} from "@\/lib\/fixtures";/);
    // Y esa funcion es una sola: por dentro usa la rotacion que ya existia.
    assert.match(fixtures, /export function fechasTodosContraTodos\(nombres: string\[\]\)/);
    assert.match(fixtures, /return roundRobinPairs\(fichas\)\.map\(/);
  });

  it("cierra con el fixture y con el saludo, en ese orden y a pantalla completa", () => {
    assert.match(placa, /EL FIXTURE ESTÁ LISTO/);
    assert.match(placa, /¡QUE EMPIECE EL TORNEO!/);
    // Y el marketing: a donde ir a ver el torneo, con los logos del mismo dibujo que usa el sello.
    assert.match(placa, /Todo el torneo, en vivo por/);
    assert.match(placa, /dibujarLogoDeCanal\(lienzo, canal, primerLogo, 654, 30\)/);
    // Cada equipo entra con su ESCUDO, por el mismo camino que el tablero del sorteo.
    assert.match(placa, /dibujarEscudo\(lienzo, equipo\.badgeUrl/);
    // El cierre tapa todo: es una placa, no un cartelito encima del tablero.
    assert.match(placa, /lienzo\.fillRect\(0, 0, ancho, alto\);/);
    // Y el cuadro se la pide a la placa en vez de dibujarla adentro.
    assert.match(cuadro, /dibujarPlacaDeCierre\(lienzo, \{/);
    assert.match(cuadro, /import \{ dibujarPlacaDeCierre \} from "@\/lib\/placa-de-cierre";/);
    // Y entra y sale con fundido: al canal no le puede llegar un corte seco.
    assert.match(cuadro, /lienzo\.globalAlpha = Math\.min\(1, desdeElCierre \/ 600\) \* Math\.min\(1, \(CIERRE_MS - desdeElCierre\) \/ 900\)/);
  });

  it("el fixture entra entero y el cierre lleva el logo de la app", () => {
    /*
     * LO QUE ESTAS LINEAS CUIDAN, Y POR QUE SE MIDIO.
     *
     * La placa mostraba CUATRO columnas y el resto se perdia. En una copa de 32 (ocho zonas) o en una
     * eliminacion de 16 (ocho llaves) eso es la MITAD del fixture, en la pantalla que existe justamente
     * para que el equipo que acaba de salir sepa contra quien juega: se pidio que el fixture se vea, y a
     * medias no se ve. Ahora entran las ocho y, cuando hay mas de cuatro, se achica la tarjeta en vez de
     * recortar el fixture (ocho de 146 con 12 de aire = 1252 de los 1280 del cuadro).
     *
     * Y la marca: era un aro dibujado a mano con el texto "FULBITO ARENA". Ahora va el logo de la app -el
     * archivo del propio proyecto, servido del mismo origen, asi que no ensucia el lienzo y el navegador
     * sigue dejando transmitir- y el nombre con el que sale el canal.
     */
    assert.match(placa, /const visibles = columnas\.slice\(0, 8\);/);
    assert.ok(
      !/columnas\.slice\(0, 4\)/.test(placa),
      "la placa volvio a mostrar solo cuatro columnas: media copa de 32 queda afuera"
    );
    assert.match(placa, /dibujarLogo\(lienzo, 76, 56, 34\);/);
    assert.match(placa, /lienzo\.fillText\("LATAM", 108 \+ anchoMarca, 50\);/);
    /* EL LOGO, CON LA RUTA DE VERDAD.
       Estaba pedido como `/logo-fulbito-transparente.png` y el archivo vive en `public/assets/`: daba
       404, la imagen no cargaba nunca y el logo no se dibujaba -y como `dibujarLogo` siempre se pasa,
       tampoco caia al aro de respaldo-. O sea que "que cierre con el logo de la app" no se cumplia y no
       habia ninguna senal de que algo faltara. Se verifico en el taller que con `/assets/...` el logo
       carga (`logo: "ok"` en el diagnostico de la captura). */
    assert.match(cuadro, /imagen\.src = "\/assets\/logo-fulbito-transparente\.png";/);
    // Y sigue siendo del mismo origen: una imagen de otro dominio marcaria el lienzo y se cae la transmision.
    assert.ok(!/imagen\.src = "https?:\/\//.test(cuadro), "el logo dejo de ser un archivo propio");
  });

  it("la placa se adecua al torneo y a la cantidad de equipos", () => {
    /*
     * EL DUEÑO LO PIDIO EXPLICITAMENTE: "tiene que ser dinamico, el usuario puede elegir un tipo de
     * torneo o una cantidad de equipos; no tiene que ser el mismo siempre".
     *
     * - ELIMINACION DIRECTA: los cruces YA estan sorteados y se conocen, asi que sale el CUADRO -el arbol
     *   de llaves con sus conectores-. Se arma con los cruces reales del sorteo, asi que CRECE SOLO:
     *   medido en el taller, 16 equipos dan 3 rondas (Cuartos, Semifinales, Final) y 7 llaves, y 32
     *   equipos dan 4 rondas (Octavos, Cuartos, Semifinales, Final) y 15 llaves. Es la misma funcion, sin
     *   una lista de tamanos escrita a mano.
     * - COPA CON ZONAS Y LIGA: sale la placa de zonas, con las zonas que tenga el torneo (hasta ocho, y
     *   cuando hay mas de cuatro se achica la tarjeta). Aca NO se dibuja un cuadro a proposito: quien
     *   clasifica de cada zona se sabe cuando se juega, y dibujar "1A = Canals" seria inventar un
     *   clasificado en la pantalla que mas gente mira.
     */
    assert.match(cuadro, /import \{ dibujarPlacaDeLlaves \} from "@\/lib\/placa-de-llaves";/);
    assert.match(cuadro, /import \{ armarCuadro \} from "@\/lib\/cuadro-de-llaves";/);
    assert.match(cuadro, /const esCuadroDeLlaves =/);
    assert.match(cuadro, /cuadro: armarCuadro\(cruces\),/);
    assert.match(cuadro, /dibujarPlacaDeCierre\(lienzo, \{/);

    const llaves = leer("lib/cuadro-de-llaves.ts");
    assert.match(llaves, /export function armarCuadro\(cruces: PartidoDeLlave\[\]\): CuadroDeLlaves \{/);
    assert.match(llaves, /export function totalDeLlaves\(rondas: RondaDeLlave\[\]\): number \{/);
    assert.match(llaves, /export function nombreDeRonda\(partidos: number\): string \{/);
    // El arbol se arma halvando: cada ronda tiene la mitad de partidos que la anterior.
    assert.match(llaves, /while \(/);
  });

  it("el tablero del sorteo dibuja TODAS las partes del fixture", () => {
    /*
     * EL DUEÑO LO REPORTO MIRANDO LA PANTALLA DEL BOLILLERO: "no dibuja en la pantalla las otras partes
     * del fixture". La causa era literal, una sola linea: `tableroRef.current.slice(0, 4)`.
     *
     * Con una eliminacion de 16 son OCHO llaves y con una copa de 32 son OCHO zonas: en los dos casos el
     * tablero dibujaba cuatro columnas y las otras cuatro no existian en pantalla. Y no es un detalle de
     * la vista previa: es el MISMO canvas que sale al aire, asi que el publico veia medio fixture.
     *
     * Ahora se dibujan todas, en grilla: las de grupo entran todas en una fila de columnas angostas -con
     * la letra achicada al ancho, o el nombre se sale de la pastilla- y las de llave van de a cuatro, en
     * dos filas, porque cada llave ocupa una sola fila y necesita ancho para los dos nombres y el VS.
     */
    assert.match(cuadro, /const filas = tableroRef\.current;/);
    assert.ok(
      !/tableroRef\.current\.slice\(/.test(cuadro),
      "el tablero volvio a recortar columnas: media copa de 32 o media eliminacion de 16 no se dibuja"
    );
    assert.match(cuadro, /const porFila = esGrupos \? Math\.min\(filas\.length, 8\) : Math\.min\(filas\.length, 4\);/);
    assert.match(cuadro, /const cuantasFilas = Math\.ceil\(filas\.length \/ porFila\);/);
    assert.match(cuadro, /const x = arranque \+ \(columna % porFila\) \* pasoCol;/);
    assert.match(cuadro, /const base = tableroY \+ 8 \+ Math\.floor\(columna \/ porFila\) \* \(altoBloque \+ 12\);/);
    // La letra acompaña al ancho: si no, con ocho zonas el nombre se sale de la pastilla.
    assert.match(cuadro, /const letraEquipo = Math\.max\(11, Math\.min\(20, anchoCol \/ 14\)\);/);
  });

  it("el sorteo OFICIAL tambien hace salir las bolillas", () => {
    /*
     * EL ERROR QUE ESTAS PRUEBAS EXISTEN PARA QUE NO VUELVA.
     *
     * `setCurrentReveal` es la unica linea que hace salir una bolilla del bolillero. Estaba escrita
     * adentro del camino de la DEMO, y el camino oficial -el que se transmite y el que se guarda- no
     * la llamaba nunca: el sorteo se guardaba bien y el publico miraba una maquina quieta diciendo
     * "SIN EXTRAER" para siempre.
     *
     * Ahora la animacion es una sola, en `lib/sorteo-en-vivo`, y la usan los dos caminos. Lo que se
     * fija aca es que el oficial la use de verdad.
     */
    // El panel del sorteo se mudo a su propio archivo el 07/10/2026, para bajar el peso de la pantalla grande.
// La pantalla lo importa y lo dibuja, asi que la fuente del sorteo es la pantalla MAS el panel: las guardas
// de "esto NO debe estar" quedan mas estrictas, porque ahora revisan los dos archivos.
const pantalla = `${leer("components/arena-experience.tsx")}\n${leer("components/torneo/sorteo-en-inicio.tsx")}`;
    const reproductor = leer("lib/sorteo-en-vivo.ts");

    // El camino oficial reproduce el sorteo guardado, y el relato lo pide y lo ESPERA el show.
    assert.match(pantalla, /reproducirSorteoGuardado\(\{/);
    assert.match(pantalla, /guardado: result\.draw,/);
    assert.match(pantalla, /relatar: cantarLaBolilla,/);
    assert.match(reproductor, /const dicho = relatar \? await relatar\(equipo, destino, indice \+ 1, total\) : 0;/);
    assert.match(pantalla, /import \{ reproducirSorteo, reproducirSorteoGuardado \} from "@\/lib\/sorteo-en-vivo";/);

    // Y las dos caminos escriben la extraccion por el MISMO lugar.
    assert.match(pantalla, /setExtraccion: setCurrentReveal,/);
    assert.match(reproductor, /escenario\.setExtraccion\(\{ team: equipo, destination: destino, index: indice \+ 1, total \}\);/);

    /*
     * La recarga del fixture ya no puede cortar el show.
     *
     * Antes se calculaba por adelantado cuanto iba a durar el sorteo y se recargaba justo despues. Ese
     * numero dejo de existir cuando el ritmo paso a depender del relato: ahora la recarga cuelga del fin
     * REAL del show, que es `alTerminar`.
     */
    assert.match(pantalla, /if \(!alAire\) window\.setTimeout\(\(\) => window\.location\.reload\(\), 27000\);/);
    /*
     * Y LA PLACA TIENE QUE LLEGAR A VERSE.
     *
     * El cuadro se desmonta apenas termina el show -lo reemplaza la tarjeta de "Sorteo finalizado"- y la
     * placa la dibuja el cuadro: sin esto, la placa existia en el codigo pero no se veia nunca, ni en la
     * app ni al aire. Mientras la placa esta en pantalla, el cuadro se queda montado.
     */
    assert.match(pantalla, /\{drawCompleted && !cierreEnPantalla \? \(/);
    assert.match(pantalla, /window\.setTimeout\(\(\) => setCierreEnPantalla\(false\), 26000\);/);
    assert.ok(
      !/window\.setTimeout\(\(\) => window\.location\.reload\(\), 1200\)/.test(pantalla),
      "volvio la recarga a los 1,2 segundos, que corta el sorteo apenas empieza"
    );
  });

  it("no le agrega peso a la pantalla que tiene el tope", () => {
    /*
     * El cierre vive en el cuadro, que es el que se transmite, y no en `arena-experience`: ese archivo
     * tiene un tope de tamano que tiene que seguir bajando, y meterle una escena mas lo haria subir.
     * Ademas, aca es donde tiene que estar: el canal muestra el cuadro, no la pantalla.
     */
    assert.ok(
      statSync(join(root, "components/arena-experience.tsx")).size < 270000,
      "la pantalla se paso del tope de 270.000 bytes"
    );
  });
});
