import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

describe("inicio: la pantalla esta organizada en secciones", () => {
  const arena = read("components/arena-experience.tsx");
  const css = read("app/globals.css");

  it("cada bloque de la home tiene titulo", () => {
    // Era una pila de ocho bloques sin un solo titulo: habia que leerla entera para saber que
    // habia en cada lugar.
    assert.match(arena, /function HomeSection\(\{ children, hint, title \}/);
    // La agenda sigue teniendo su titulo, pero el BLOQUE entero aparece solo cuando hay partido:
    // con el calendario vacio, un bloque que dice "todavia no" ocupaba el primer lugar y empujaba
    // hacia abajo lo que si contesta.
    assert.match(arena, /<HomeSection hint="Lo que viene" title="Tu agenda">/);
    assert.match(arena, /<HomeSection hint="Tus equipos, tus partidos y tus torneos" title="Lo tuyo">/);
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
  const arena = read("components/arena-experience.tsx");
  const css = read("app/globals.css");
  const bolillero = read("components/draw-bolillero.tsx");
  const panel = read("components/draw-broadcast.tsx");

  it("encabezado en palabras de la app, con estado a la vista", () => {
    // "Fulbito Live Draw" y "cupo completo para sorteo oficial" se entendian solo si ya sabias
    // como funcionaba el sorteo.
    assert.match(arena, /<span className="draw-panel__kicker"><RadioTower size=\{14\} \/>Fulbito TV · Sorteo<\/span>/);
    assert.match(arena, /"El sorteo ya esta hecho y guardado: cada equipo sabe donde juega\."/);
    assert.match(arena, /Ya estan los equipos anotados\. El bolillero reparte al azar quien va con quien\./);
    assert.match(arena, /Faltan \$\{maxTeams - teamCount\} equipo\$\{maxTeams - teamCount === 1 \? "" : "s"\} para poder sortear\. Mientras tanto podes ver como funciona\./);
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
    assert.match(arena, /onClick=\{isReady \? createOfficialDraw : runDemoDraw\}/);
    assert.match(arena, /isReady\s*\n\s*\? "Sortear ahora"\s*\n\s*: "Ver el sorteo funcionando"/);
    assert.match(arena, /Prueba con \$\{teamCount\} de \$\{maxTeams\} equipos: no toca el torneo/);
    assert.match(arena, /"Un toque: reparte al azar y queda guardado"/);
    assert.doesNotMatch(arena, /Se habilita con el cupo completo/);
    /*
      Y EN VIVO ES UN HECHO, NO UN ADORNO.
      Mientras corria el ENSAYO -con la transmision apagada- el boton decia "EN VIVO · 00:41 / La
      transmision esta corriendo y no guarda nada". Se vio en una captura del telefono. Nadie puede
      confiar en el indicador que dice si estas saliendo al canal si miente; ahora el ensayo dice
      PRUEBA, y EN VIVO aparece solo cuando la transmision esta de verdad conectada.
    */
    assert.match(arena, /const alAire = aire\.estado === "al-aire";/);
    assert.match(arena, /\? `EN VIVO · \$\{relojSorteo\}`/);
    assert.match(arena, /\? `PRUEBA · \$\{relojSorteo\}`/);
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
    assert.match(arena, /"Un toque: reparte al azar y queda guardado"/);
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
    assert.match(arena, /disabled=\{demoRunning && !isReady\}/);
    // El que arranca el show se puede cortar, y eso tambien esta a la vista.
    assert.match(arena, /className="draw-skip-demo" onClick=\{finishDemoDrawNow\}/);
    assert.match(css, /\.draw-official-start\.is-show \{/);
    // El boton de transmitir ya no vive en `.draw-stream__start`: vive en el control del aire.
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

describe("sorteo: el boton del bolillero va debajo del cuadro y su texto no se corta", () => {
  const css = read("app/globals.css");

  it("el boton esta en el flujo, no colgado del borde", () => {
    /*
      Estaba `position: absolute; left: 50%; bottom: -18px; transform: translateX(-50%)`. Mientras el
      bloque fue la maquina 3D cuadrada (278 px) eso zafaba; cuando el bloque paso a medir lo que mide
      el cuadro 16:9, el boton le cayo ENCIMA a la franja de abajo del grafico.

      Y el primer intento de arreglo uso un selector de HERMANO
      (`...:has(.draw-machine-canvas) + .draw-official-start`) que no se aplicaba nunca, porque el
      boton vive ADENTRO del bloque de la maquina. La captura del telefono lo delato: seguia pegado
      al borde inferior y con la linea cortada.
    */
    assert.match(css, /\.draw-official-start \{[^}]*position: relative/);
    assert.match(css, /\.draw-official-start \{[^}]*width: 100%/);
    assert.doesNotMatch(css, /\.draw-official-start \{[^}]*position: absolute/);
    assert.doesNotMatch(css, /\.draw-official-start \{[^}]*bottom: -/);
  });

  it("el texto del boton envuelve en vez de cortarse", () => {
    // Con `white-space: nowrap` y 210 px de ancho, "Prueba con 4 de 16 equipos: no toca el torneo"
    // salia como "...no toc...". Un texto cortado no se lee.
    assert.doesNotMatch(css, /\.draw-official-start span \{[^}]*white-space: nowrap/);
    assert.match(css, /\.draw-official-start span \{[^}]*text-wrap: balance/);
  });
});
