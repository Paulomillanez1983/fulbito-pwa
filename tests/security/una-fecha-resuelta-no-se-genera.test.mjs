import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { diaYaResuelto } from "../../scripts/social/dia-resuelto.mjs";
import { videosQueFaltan, VIDEOS_OBLIGATORIOS } from "../../scripts/social/videos-obligatorios.mjs";

const raiz = process.cwd();
const leer = (ruta) => readFileSync(join(raiz, ruta), "utf8");
const GENERAR = leer("scripts/social/generar.mjs");
const APROBAR_AUTO = leer("scripts/social/aprobar-auto.mjs");

/*
  UNA FECHA RESUELTA NO SE VUELVE A GENERAR (28/10/2026).

  ===========================================================================
  LO QUE PASÓ
  ===========================================================================
  El 28/10 la pieza del día se generó dos veces. El Worker la disparó a las 00:05 y el cron de GitHub
  —que ese día llegó SEIS HORAS Y MEDIA tarde— volvió a correr la misma fecha a las 06:30. La segunda
  corrida reescribió `calendario.json` con otra pieza: cambió el tema (de `equipo/reencuentro` a
  `femenino/crecimiento`) y cambió la hora (de 10:00 a 12:15). Si alguien hubiera aprobado la primera,
  habría publicado otra cosa. Quedaron las dos completas en disco: 10 videos y 13 PNG.

  ===========================================================================
  LO QUE ESTE TEST FIJA
  ===========================================================================
  1. Una fecha con pieza, SVG y los cuatro videos está resuelta: no se toca.
  2. Si falta UN video, no está resuelta: se rehace. Un día sin video es un día perdido.
  3. Si falta el SVG, tampoco.
  4. Las piezas viejas, sin `slug`, se resuelven por el nombre del SVG.
  5. La lista de videos es una sola, compartida con la aprobación automática.
  6. `generar.mjs` tiene la salida `--rehacer`, mezcla el calendario y no escribe si no generó nada.
 */

const BASE = "2026-10-28-femenino-crecimiento-a9f8";

const calendarioCon = (pieza = {}) => ({
  dias: {
    "2026-10-28": [
      {
        hora: "12:15",
        titular: "El club que se reencuentra",
        slug: BASE,
        archivo: "contenido/2026-10-28/femenino-crecimiento-arriba.svg",
        ...pieza
      }
    ]
  }
});

/** Disco simulado: solo existe lo que está en el conjunto. */
const existe = (...rutas) => {
  const set = new Set(rutas);
  return (ruta) => set.has(ruta.replace(/\\/g, "/"));
};

const losCuatro = [
  "contenido/reels/reel-2026-10-28-femenino-crecimiento-a9f8.mp4",
  "contenido/reels/reel-fb-2026-10-28-femenino-crecimiento-a9f8.mp4",
  "contenido/reels/reel-yt-2026-10-28-femenino-crecimiento-a9f8.mp4",
  "contenido/reels/reel-tv-2026-10-28-femenino-crecimiento-a9f8.mp4"
];
const SVG = "contenido/2026-10-28/femenino-crecimiento-arriba.svg";

describe("una fecha ya generada no se vuelve a generar", () => {
  it("con pieza, SVG y los cuatro videos, está resuelta", () => {
    const resultado = diaYaResuelto({
      calendario: calendarioCon(),
      fecha: "2026-10-28",
      existe: existe(SVG, ...losCuatro)
    });

    assert.ok(resultado, "no la reconoció como resuelta");
    assert.equal(resultado.base, BASE);
    assert.equal(resultado.previa.titular, "El club que se reencuentra");
  });

  it("si falta un video, NO está resuelta: el día se rehace", () => {
    const sinEl16Por9 = losCuatro.filter((ruta) => !ruta.includes("reel-tv-"));
    const resultado = diaYaResuelto({
      calendario: calendarioCon(),
      fecha: "2026-10-28",
      existe: existe(SVG, ...sinEl16Por9)
    });

    assert.equal(resultado, null, "dio por buena una pieza sin el video horizontal");
  });

  it("si falta el SVG, NO está resuelta", () => {
    const resultado = diaYaResuelto({
      calendario: calendarioCon(),
      fecha: "2026-10-28",
      existe: existe(...losCuatro)
    });

    assert.equal(resultado, null, "dio por buena una pieza cuyo SVG no existe");
  });

  it("una fecha sin pieza en el calendario no está resuelta", () => {
    const resultado = diaYaResuelto({
      calendario: calendarioCon(),
      fecha: "2026-10-29",
      existe: existe(SVG, ...losCuatro)
    });

    assert.equal(resultado, null);
  });

  it("una pieza vieja, sin slug, se resuelve por el nombre del SVG", () => {
    /* Las piezas de antes del 27/10 no tienen `slug` en el calendario, así que los videos se llaman
       como el SVG. Es el caso que el fallback tiene que cubrir. */
    const videosViejos = losCuatro.map((ruta) =>
      ruta.replace(BASE, "femenino-crecimiento-arriba")
    );
    const resultado = diaYaResuelto({
      calendario: calendarioCon({ slug: undefined }),
      fecha: "2026-10-28",
      existe: existe(SVG, ...videosViejos)
    });

    assert.ok(resultado, "no supo deducir el nombre base");
    assert.equal(resultado.base, "femenino-crecimiento-arriba");
  });

  it("el video de TikTok no hace falta para darla por resuelta", () => {
    const resultado = diaYaResuelto({
      calendario: calendarioCon(),
      fecha: "2026-10-28",
      existe: existe(SVG, ...losCuatro)
    });

    assert.ok(resultado, "exigió el video de TikTok, que está apagado");
  });
});

describe("la lista de videos tiene un solo dueño", () => {
  it("son los cuatro: IG/FB, Facebook, Short y 16:9", () => {
    const nombres = VIDEOS_OBLIGATORIOS.map(([nombre]) => nombre);
    assert.equal(nombres.length, 4);
    assert.ok(nombres.some((n) => n.includes("Instagram")));
    assert.ok(nombres.some((n) => n.includes("Short")));
    assert.ok(nombres.some((n) => n.includes("16:9")));
  });

  it("nombra lo que falta, con el nombre legible", () => {
    /* `existe` recibe el nombre del archivo, no la ruta: el que sabe dónde viven los reels es el
       llamador (`diaYaResuelto`). */
    const enDisco = existe("contenido/reels/reel-x.mp4", "contenido/reels/reel-fb-x.mp4");
    const faltan = videosQueFaltan("x", (archivo) => enDisco(`contenido/reels/${archivo}`));

    assert.equal(faltan.length, 2);
    assert.ok(faltan.some((n) => n.includes("Short")));
    assert.ok(faltan.some((n) => n.includes("16:9")));
  });

  it("la aprobación automática usa el módulo y no tiene su propia lista", () => {
    assert.match(APROBAR_AUTO, /from "\.\/videos-obligatorios\.mjs"/);
    assert.doesNotMatch(APROBAR_AUTO, /const VIDEOS_OBLIGATORIOS = \[/, "volvió a duplicar la lista");
  });
});

describe("generar.mjs respeta la guarda y no pierde el calendario", () => {
  it("ofrece --rehacer como única salida", () => {
    assert.match(GENERAR, /args\.includes\("--rehacer"\)/);
    assert.match(GENERAR, /if \(!rehacer\)/, "no consulta el flag antes de saltear");
  });

  it("consulta la guarda dentro del bucle, antes de generar", () => {
    const bucle = GENERAR.indexOf("for (let i = 0; i < cantidad; i += 1)");
    const guarda = GENERAR.indexOf("const resuelto = fechaResuelta(");
    const primerRender = GENERAR.indexOf("dibujarPieza(");
    assert.ok(bucle > 0 && guarda > bucle, "la guarda no está dentro del bucle");
    assert.ok(primerRender > guarda, "la guarda corre después de empezar a dibujar");
  });

  it("si no generó nada, sale antes de escribir el calendario", () => {
    const salida = GENERAR.indexOf("if (!piezas.length)");
    /* La marca es el `JSON.stringify` del calendario: el archivo se escribe con CRLF, así que buscar
       el `writeFileSync(` con salto de línea no es confiable. */
    const escrito = GENERAR.indexOf("JSON.stringify({ generado:");
    assert.ok(salida > 0, "no hay salida temprana cuando no se generó nada");
    assert.ok(escrito > salida, "escribe el calendario antes de la salida temprana");
  });

  it("mezcla el calendario en vez de pisarlo", () => {
    assert.match(GENERAR, /\.\.\.\(calendarioPrevio\.dias \?\? \{\}\), \.\.\.porDia/);
    assert.doesNotMatch(GENERAR, /dias: porDia \}/, "volvió a escribir solo lo de esta corrida");
  });
});
