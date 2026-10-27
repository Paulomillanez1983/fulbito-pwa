import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

describe("inicio: la pantalla esta organizada en secciones", () => {
  /*
    El panel del sorteo vive en su PROPIO archivo desde el 07/10/2026: se mudo para bajar el peso de la
    pantalla grande, que estaba a 10 bytes del tope de 270.000. "El sorteo esta en la app" sigue siendo
    cierto -la pantalla lo importa y lo dibuja-, asi que la fuente del sorteo es la pantalla MAS el panel.

    Concatenar NO debilita las guardas de "esto NO debe estar": las vuelve mas estrictas, porque ahora
    revisan los dos archivos donde ese texto podria haberse colado.
  */
  const arena = `${read("components/arena-experience.tsx")}\n${read("components/torneo/sorteo-en-inicio.tsx")}`;
  const css = read("app/globals.css");

  it("cada bloque de la home tiene titulo", () => {
    // Era una pila de ocho bloques sin un solo titulo: habia que leerla entera para saber que
    // habia en cada lugar.
    assert.match(arena, /function HomeSection\(\{ children, hint, title \}/);
    // La agenda sigue teniendo su titulo, pero el BLOQUE entero aparece solo cuando hay partido:
    // con el calendario vacio, un bloque que dice "todavia no" ocupaba el primer lugar y empujaba
    // hacia abajo lo que si contesta.
    assert.match(arena, /<HomeSection hint="Lo que viene" title="Tu agenda">/);
    /*
      "LO TUYO" SALIO DEL INICIO EL 07/10/2026. Pedido del dueño: "la parte de lo tuyo si ya tenemos el
      acceso al mismo lugar en la barra inferior lo sacamos de la ui y dejamos en la barra inferior".
      Tenia razon: su unico dato -"Torneo en curso"- llevaba a la pestaña Torneos, que esta a un toque en la
      barra de abajo. Repetir en el cuerpo un destino que ya esta a la vista gasta el primer scroll.

      Lo que reemplaza a esa guarda: el bloque no esta, y la barra -que es donde ese destino vive- sigue.
    */
    assert.doesNotMatch(arena, /title="Lo tuyo"/, "lo tuyo salio del inicio: su destino esta en la barra de abajo");
    assert.match(arena, /<GameTabbar/, "la barra inferior es donde vive ese destino: no puede desaparecer");
    assert.match(arena, /title="¿Qué querés hacer\?">/);
    assert.match(css, /\.home-section__head h3 \{/);
  });

  it("la agenda va primero", () => {
    // Antes estaba tercera: despues de dos bloques de eleccion de modo. Es lo unico que
    // contesta "que tengo ahora".
    const agenda = arena.indexOf('title="Tu agenda"');
    const modos = arena.indexOf('title="¿Qué querés hacer?"');
    assert.ok(agenda > 0 && modos > agenda, "la agenda tiene que ir antes de los modos");
  });
});

describe("sorteo: el panel explica en que estado esta y que falta", () => {
  /*
    El panel del sorteo vive en su PROPIO archivo desde el 07/10/2026: se mudo para bajar el peso de la
    pantalla grande, que estaba a 10 bytes del tope de 270.000. "El sorteo esta en la app" sigue siendo
    cierto -la pantalla lo importa y lo dibuja-, asi que la fuente del sorteo es la pantalla MAS el panel.

    Concatenar NO debilita las guardas de "esto NO debe estar": las vuelve mas estrictas, porque ahora
    revisan los dos archivos donde ese texto podria haberse colado.
  */
  const arena = `${read("components/arena-experience.tsx")}\n${read("components/torneo/sorteo-en-inicio.tsx")}`;
  const css = read("app/globals.css");
  const bolillero = read("components/draw-bolillero.tsx");
  const panel = read("components/draw-broadcast.tsx");

  it("encabezado en palabras de la app, con estado a la vista", () => {
    // "Fulbito Live Draw" y "cupo completo para sorteo oficial" se entendian solo si ya sabias
    // como funcionaba el sorteo.
    assert.match(arena, /<span className="draw-panel__kicker"><RadioTower size=\{14\} \/>Fulbito TV · Sorteo<\/span>/);
    assert.match(arena, /"El sorteo ya esta hecho y guardado: cada equipo sabe donde juega\."/);
    assert.match(arena, /Ya estan los equipos anotados\. El bolillero reparte al azar quien va con quien\./);
    // El texto del faltante ya NO se escribe a mano en la pantalla: sale de `sePuedeSortearElCampo`,
    // que es la misma regla que aplica la ruta del sorteo. Y esto no es teoria: la ruta se arreglo
    // primero y la pantalla siguio pidiendo el cupo lleno, asi que para el usuario no cambio nada.
    assert.match(arena, /\$\{motivoDelCampo\} Mientras tanto podes ver como funciona\./);
    assert.match(arena, /const motivoDelCampo = campoAlcanza\.ok \? "" : campoAlcanza\.motivo;/);
    assert.match(arena, /sePuedeSortearElCampo\(activeDrawTournament\.format, teamCount\)/);
    assert.match(arena, /savedDraw \? "Sorteo hecho" : isReady \? "Listo para sortear" : `\$\{teamCount\} de \$\{maxTeams\} equipos`/);
  });

  it("los tres pasos, con el que toca marcado", () => {
    // Contesta "y ahora que hago": anotar los equipos, sortear, ver el fixture.
    assert.match(arena, /<ol className="draw-steps" aria-label="Como funciona el sorteo">/);
    for (const paso of ["Anotar los equipos", "Sortear", "Ver el fixture"]) {
      assert.ok(arena.includes(`<b>${paso}</b>`), `falta el paso ${paso}`);
    }
    assert.match(arena, /isReady \? "te toca" : "falta cupo"/);
    assert.match(css, /\.draw-steps li\.is-now \{[\s\S]{0,120}var\(--gold\)/);
  });

  it("la accion dice que hace, y el que no organiza sabe por que no la tiene", () => {
    // El boton del bolillero ya NO se apaga cuando falta cupo. Antes decia "Se habilita con el
    // cupo completo" y quedaba deshabilitado, asi que con 4 de 16 equipos el bolillero nunca se
    // movia. Ahora: con el cupo completo sortea y guarda; sin el cupo corre el show igual.
    // El boton que hacia el sorteo oficial sin transmitir ya no existe: el unico boton hace las dos
    // cosas, y la accion oficial la recibe el control del aire.
    assert.match(arena, /onSortearOficial=\{createOfficialDraw\}/);
    // Y ese unico boton vive en el control del aire: dice que hace en cada estado.
    assert.match(panel, /\? "Sortear y transmitir en vivo" : "Transmitir en vivo"/);
    assert.doesNotMatch(arena, /Se habilita con el cupo completo/);
    /*
      Y EN VIVO ES UN HECHO, NO UN ADORNO.
      Mientras corria el ENSAYO -con la transmision apagada- el boton decia "EN VIVO · 00:41 / La
      transmision esta corriendo y no guarda nada". Se vio en una captura del telefono. Nadie puede
      confiar en el indicador que dice si estas saliendo al canal si miente; ahora el ensayo dice
      PRUEBA, y EN VIVO aparece solo cuando la transmision esta de verdad conectada.
    */
    assert.match(arena, /const alAire = aire\.estado === "al-aire";/);
    assert.match(panel, /`Al aire · \$\{reloj\(segundos\)\}`/);
    assert.match(panel, /estado === "error" \? "No salió" : "Listo"/);
    assert.doesNotMatch(arena, /La transmision esta corriendo y no guarda nada/);
    assert.match(arena, /El sorteo lo hace quien organiza el torneo\. Cuando lo haga, acá aparece el fixture\./);
  });

  it("el sorteo se transmite por los canales de Fulbito, sin pedirle links a nadie", () => {
    // El cuadro de texto suelto que habia era lo que hacia preguntar "que ingreso?". La
    // transmision es de Fulbito: no hay nada que el organizador tenga que pegar.
    //
    // Dejo de ser un desplegable que solo abria una lista de enlaces, y despues dejo de tener su
    // propio boton: ahora el boton vive en el control del aire, que es UN solo lugar. Aca quedan los
    // canales y el texto que explica que no hay nada que pegar.
    assert.match(panel, /Transmitir en vivo/);
    assert.match(arena, /<DrawBroadcast/);
    assert.match(arena, /No hay nada que cargar: la transmisión es de Fulbito/);
    assert.match(arena, /officialChannelsFrom\(data\.liveChannels\)/);
    assert.match(arena, /Ver el sorteo completo en Fulbito TV/);
    assert.match(arena, /body: JSON\.stringify\(\{ youtubeWatchUrl: officialWatchUrl\(data\.liveChannels\) \}\)/);
    assert.doesNotMatch(arena, /youtube\.com\/live/);
    assert.match(css, /\.draw-channels a \{/);
  });

  it("las direcciones de los canales viven en un solo archivo", () => {
    // Estaban copiadas en cuatro componentes. Una direccion vieja en cualquiera de esos lugares
    // se lleva puesta la monetizacion: es a donde entra la gente para mirar y suscribirse.
    const canales = read("lib/live-channels.ts");
    // El canal de YouTube tiene que ser el que transmite de verdad: el que administra la cuenta
    // de Fulbito y autorizo el permiso. Con `@FulbitoLIVE` el vivo salia por un canal y el boton
    // de suscribirse mandaba a otro, que es justo donde se pierde la monetizacion.
    assert.match(canales, /export const fulbitoYouTubeChannelUrl = "https:\/\/www\.youtube\.com\/@fulbitolatam";/);
    // Solo se vigila la linea de la constante: el comentario de arriba si puede nombrar el
    // canal viejo para explicar por que se cambio.
    assert.doesNotMatch(canales, /fulbitoYouTubeChannelUrl = "[^"]*@FulbitoLIVE/);
    assert.match(canales, /export const fulbitoKickChannelUrl = "https:\/\/kick\.com\/fulbitolatam";/);
    assert.match(canales, /export function officialChannelsFrom\(channels: LiveStreamChannel\[\] \| null \| undefined\): OfficialChannel\[\] \{/);
    assert.match(canales, /export function officialWatchUrl\(channels: LiveStreamChannel\[\] \| null \| undefined\) \{/);
    for (const componente of [
      "components/arena-experience.tsx",
      "components/friendly-match-detail.tsx",
      "components/match-replay-panel.tsx",
      "components/sponsor-experience.tsx"
    ]) {
      assert.doesNotMatch(read(componente), /youtube\.com\/@FulbitoLIVE/, `${componente} todavia tiene la direccion escrita a mano`);
      assert.doesNotMatch(read(componente), /kick\.com\/fulbitolatam/, `${componente} todavia tiene la direccion escrita a mano`);
    }
  });

  it("el show ya no va plegado: el bolillero se mueve aunque falte cupo", () => {
    /*
      Antes la simulacion vivia dentro de un <details> que decia "Probar el show sin guardar
      nada", y el boton del bolillero estaba deshabilitado hasta juntar el cupo. Con 4 de 16
      equipos eso significaba que el bolillero NUNCA se movia: la parte que se quiere mirar era
      la que no se veia.

      Decidido: se destraba el show -las bolillas se mueven- pero el sorteo OFICIAL sigue
      exigiendo el cupo completo, porque un fixture repartido con 4 de 16 equipos es un dato mal
      y queda guardado.
    */
    assert.doesNotMatch(arena, /<details className="draw-demo">/);
    assert.doesNotMatch(arena, /Probar el show sin guardar nada/);
    // No hay un boton de sorteo en el panel que se apague solo: el unico vive en el control del aire.
    assert.doesNotMatch(arena, /disabled=\{demoRunning && !isReady\}/);
    // El que arranca el show se puede cortar, y eso tambien esta a la vista.
    assert.match(arena, /className="draw-skip-demo" onClick=\{finishDemoDrawNow\}/);
    // Y el boton viejo del panel del sorteo se retiro con su CSS: hay UN solo lugar para sortear.
    assert.doesNotMatch(css, /\.draw-official-start\s*[,{]/);
    // El boton de transmitir vive en el control del aire.
    assert.match(css, /\.draw-broadcast__acciones \{/);
    assert.doesNotMatch(css, /\.draw-demo \{/);
  });

  it("el bolillero es uno solo, vive en su archivo, y la home lo importa", () => {
    /*
      El panel del sorteo empujo a `arena-experience.tsx` contra su presupuesto de tamano, y el
      bolillero se fue a su propio archivo.
      Despues hubo DOS bolilleros -el 3D de la app, con three.js, y el dibujado para la transmision-
      y encima distintos: lo que el organizador veia en su pantalla no era lo que salia al canal. Se
      unifico en uno: `DrawMachineCanvas`, el mismo que se transmite. Este archivo queda con el tipo y
      las cuatro ayudas del sorteo.
    */
    assert.match(bolillero, /export type DrawReveal/);
    assert.match(bolillero, /export function buildSimulatedDrawTeams\(/);
    assert.match(bolillero, /export function findDrawDestination\(/);
    assert.doesNotMatch(bolillero, /DrawBolillero3D/);
    assert.doesNotMatch(bolillero, /loadThreeModule/);
    assert.match(read("components/draw-machine-canvas.tsx"), /export const DrawMachineCanvas = forwardRef/);
    assert.match(read("components/arena-experience.tsx"), /import \{ DrawMachineCanvas \} from "@\/components\/draw-machine-canvas";/);
    // Y el archivo grande tiene que seguir entrando en su presupuesto.
    const tamano = Buffer.byteLength(read("components/arena-experience.tsx"), "utf8");
    assert.ok(tamano < 270000, `arena-experience.tsx pesa ${tamano} bytes`);
  });
});

describe("sorteo: hay UN SOLO boton de sorteo en toda la aplicacion", () => {
  const css = read("app/globals.css");
  const panel = read("components/draw-broadcast.tsx");

  it("el boton viejo del panel del sorteo no existe mas (ni su CSS)", () => {
    /*
      Estaba `position: absolute; left: 50%; bottom: -18px; transform: translateX(-50%)`. Mientras el
      bloque fue la maquina 3D cuadrada (278 px) eso zafaba; cuando el bloque paso a medir lo que mide
      el cuadro 16:9, el boton le cayo ENCIMA a la franja de abajo del grafico.

      Y el primer intento de arreglo uso un selector de HERMANO
      (`...:has(.draw-machine-canvas) + .draw-official-start`) que no se aplicaba nunca, porque el
      boton vive ADENTRO del bloque de la maquina. La captura del telefono lo delato: seguia pegado
      al borde inferior y con la linea cortada.
    */
    /*
      Eran DOS botones: el del panel del sorteo -"el sorteo en la aplicacion"- y el del control del
      aire -"el sorteo en vivo". Se pidio que quede uno solo. Se fue el del panel, con su CSS: el que
      queda arranca el show Y sale al aire, y con el cupo completo hace el sorteo de verdad despues de
      la cuenta.

      (Su historia, por si alguien quiere revivirla: ese boton era un elemento absoluto de 210 px que
      le caia encima al grafico y mostraba el texto cortado -"...no toc..."-. Se arreglo poniendolo en
      el flujo, y despues se retiro: con dos botones para lo mismo, el organizador no sabia cual
      apretar. Esto es lo que impide que vuelva a haber dos.)
    */
    assert.doesNotMatch(css, /\.draw-official-start\s*[,{]/);
    assert.doesNotMatch(read("components/arena-experience.tsx"), /draw-official-start/);
  });

  it("el unico boton hace las dos cosas: el sorteo y el vivo", () => {
    assert.match(panel, /<button className="is-primary"/);
    /*
      Y EL ORDEN DE LOS TRES CASOS IMPORTA.

      El primero es el que estaba roto: si el torneo YA tiene su sorteo guardado -el caso normal, porque
      se sortea y despues se transmite-, antes caia en `onSortearOficial()`, que arranca con
      `if (!canManage || savedDraw) return;`. O sea: salia al aire, contaba 24...1 y despues no hacia
      NADA, en silencio. El publico veia un tablero quieto para siempre: "nunca sortea".
    */
    assert.match(panel, /if \(tieneSorteoGuardado\) onReproducirGuardado\?\.\(\);/);
    assert.match(panel, /else if \(isReady\) onSortearOficial\(\);/);
    assert.match(panel, /else if \(!enMarcha\) onArrancarShow\(\);/);
  });

  it("el aire cuenta el sorteo ya hecho, y el panel no se apaga por tener sorteo", () => {
    /*
    El panel del sorteo vive en su PROPIO archivo desde el 07/10/2026: se mudo para bajar el peso de la
    pantalla grande, que estaba a 10 bytes del tope de 270.000. "El sorteo esta en la app" sigue siendo
    cierto -la pantalla lo importa y lo dibuja-, asi que la fuente del sorteo es la pantalla MAS el panel.

    Concatenar NO debilita las guardas de "esto NO debe estar": las vuelve mas estrictas, porque ahora
    revisan los dos archivos donde ese texto podria haberse colado.
  */
  const arena = `${read("components/arena-experience.tsx")}\n${read("components/torneo/sorteo-en-inicio.tsx")}`;
    // El handler que reproduce el show sobre el sorteo guardado: las bolillas salen igual, sin tocar
    // la base ni volver a sortear (eso lo cuida el 409 de la ruta).
    assert.match(arena, /function reproducirElSorteoGuardado\(\)/);
    assert.match(arena, /const guardado = savedDraw \?\? officialDraw;/);
    // Y queda cableado al panel del aire.
    assert.match(arena, /onReproducirGuardado=\{reproducirElSorteoGuardado\}/);
    assert.match(arena, /tieneSorteoGuardado=\{Boolean\(savedDraw\)\}/);
    // Y el panel ya NO se apaga cuando el torneo tiene su sorteo hecho: era lo que dejaba al
    // organizador sin poder ver ni transmitir lo que ya habia sorteado.
    assert.doesNotMatch(arena, /canManage && !savedDraw && panel\.amerita \? \(/);
  });
});
