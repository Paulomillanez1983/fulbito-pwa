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
    assert.match(arena, /<strong>\{isReady \? "Sortear ahora" : `Faltan \$\{maxTeams - teamCount\} equipos`\}<\/strong>/);
    assert.match(arena, /isReady \? "Un toque: reparte al azar y queda guardado" : "Se habilita con el cupo completo"/);
    assert.match(arena, /El sorteo lo hace quien organiza el torneo\. Cuando lo haga, acá aparece el fixture\./);
  });

  it("el sorteo se transmite por los canales de Fulbito, sin pedirle links a nadie", () => {
    // El cuadro de texto suelto que habia era lo que hacia preguntar "que ingreso?". La
    // transmision es de Fulbito: no hay nada que el organizador tenga que pegar.
    assert.match(arena, /El sorteo se transmite en vivo en nuestros canales/);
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

  it("la simulacion va plegada y aclarada", () => {
    // Antes estaba en la misma fila de botones que las acciones del torneo y el "Demo 62s"
    // parecia una de ellas.
    assert.match(arena, /<details className="draw-demo">/);
    assert.match(arena, /Probar el show sin guardar nada/);
    assert.match(arena, /Es una prueba de cómo sale una bolilla por equipo\. No toca el torneo/);
    assert.match(css, /\.draw-demo summary \{/);
  });

  it("el bolillero vive en su archivo y la home lo importa", () => {
    // El panel del sorteo empujo a `arena-experience.tsx` contra su presupuesto de tamano.
    assert.match(bolillero, /export function DrawBolillero3D\(/);
    assert.match(bolillero, /export function buildSimulatedDrawTeams\(/);
    assert.match(bolillero, /export function findDrawDestination\(/);
    assert.match(bolillero, /await loadThreeModule\(\)/);
    assert.match(read("components/arena-experience.tsx"), /import \{ buildSimulatedDrawTeams, DrawBolillero3D, findDrawDestination, resolveDrawDurationSeconds, resolveDrawRoundLabel, type DrawReveal \} from "@\/components\/draw-bolillero";/);
    // Y el archivo grande tiene que seguir entrando en su presupuesto.
    const tamano = Buffer.byteLength(read("components/arena-experience.tsx"), "utf8");
    assert.ok(tamano < 270000, `arena-experience.tsx pesa ${tamano} bytes`);
  });
});
