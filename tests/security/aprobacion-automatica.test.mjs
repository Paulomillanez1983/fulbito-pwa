import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const raiz = process.cwd();
const SCRIPT = join(raiz, "scripts", "social", "aprobar-auto.mjs");
const FECHA = "2026-11-15";

/*
  LA PIEZA SE APRUEBA SOLA, PERO NO SIEMPRE (28/10/2026).

  ===========================================================================
  LO QUE CAMBIÓ
  ===========================================================================
  El 27/10 se puso el corte de aprobación: `publicar-si-corresponde.mjs` no publica si
  `publicado.json[fecha].aprobado !== true`. El corte estaba bien —el que revisaba era el público— pero
  dejó el día colgando de una persona: si nadie entraba a Actions en modo `aprobar`, a la hora de la
  pieza no salía nada y el día se perdía sin que nada fallara.

  La orden del dueño es la contraria: que se apruebe sola **en base a las exigencias que el motor ya
  tenía escritas**. `aprobar-auto.mjs` no inventa reglas nuevas: lee la evidencia que produjeron los
  dueños de cada regla (las cuatro marcas del manifiesto, los videos, el texto, el vocabulario de
  `lenguaje.mjs`) y decide.

  ===========================================================================
  LO QUE ESTE TEST FIJA
  ===========================================================================
  1. Si cumple todo, se aprueba sola y queda registrado quién aprobó y por qué.
  2. Si falta el 16:9, no se aprueba y lo nombra.
  3. Si falta una de las cuatro marcas, no se aprueba.
  4. Si el texto tiene `undefined` (enlace roto), no se aprueba.
  5. Si quedó una palabra de riesgo para Meta, no se aprueba.
  6. Que falte el video de TikTok NO bloquea: exigirlo dejaría el día sin publicar en ninguna red.
  7. El corte del publicador sigue en pie: sin `aprobado: true`, `publicar-si-corresponde.mjs` no
     publica (`tests/security/no-se-republica.test.mjs` custodia esa mitad).
 */

function armarPieza(opciones = {}) {
  const {
    videos = ["reel", "reel-fb", "reel-yt", "reel-tv", "reel-tk"],
    controles = ["logo:ok", "titular:ok", "llamado:ok", "sitio:ok"],
    texto = "Armá el fixture del torneo en https://fulbitoarena.com.ar",
    estadoManifiesto = "lista para subir",
    titular = "Torneo de barrio en tu cancha"
  } = opciones;

  const dir = mkdtempSync(join(tmpdir(), "aprobar-auto-"));
  const base = `${FECHA}-pilar-angulo`;

  mkdirSync(join(dir, "contenido", "publicar"), { recursive: true });
  mkdirSync(join(dir, "contenido", "reels"), { recursive: true });

  const pieza = {
    fecha: FECHA,
    hora: "12:15",
    ventana: "tarde",
    pilar: "pilar",
    angulo: "angulo",
    titular,
    cta: "Entrá a Fulbito",
    pie: "Copiá el fixture",
    archivo: `contenido/${base}.svg`
  };
  writeFileSync(join(dir, "contenido", "calendario.json"), JSON.stringify({ dias: { [FECHA]: [pieza] } }));

  /* 250 KB: por encima del piso de 20 KB que separa un PNG real de uno vacío. */
  writeFileSync(join(dir, "contenido", "publicar", `${base}.png`), Buffer.alloc(250 * 1024));
  writeFileSync(join(dir, "contenido", "publicar", `${base}.txt`), texto);

  writeFileSync(
    join(dir, "contenido", "publicar", "manifiesto.json"),
    JSON.stringify({
      piezas: [
        {
          fecha: FECHA,
          hora: "12:15",
          pilar: "pilar",
          titular: pieza.titular,
          png: `contenido/publicar/${base}.png`,
          texto: `contenido/publicar/${base}.txt`,
          estado: estadoManifiesto,
          controles
        }
      ]
    })
  );

  /* 200 KB: por encima del piso de 100 KB que separa un video real de un archivo basura. */
  for (const video of videos) {
    writeFileSync(join(dir, "contenido", "reels", `${video}-${base}.mp4`), Buffer.alloc(200 * 1024));
  }

  writeFileSync(join(dir, "contenido", "publicado.json"), JSON.stringify({}));
  return dir;
}

/** Corre el script con el directorio de prueba como raíz y devuelve lo que imprimió. */
function correr(dir, extra = []) {
  return execFileSync(process.execPath, [SCRIPT, `--fecha=${FECHA}`, ...extra], {
    cwd: dir,
    encoding: "utf8"
  });
}

const estadoDe = (dir) => JSON.parse(readFileSync(join(dir, "contenido", "publicado.json"), "utf8"));

describe("la pieza se aprueba sola por sus exigencias", () => {
  it("con todo en su lugar, se aprueba y deja el motivo escrito", () => {
    const dir = armarPieza();
    try {
      const salida = correr(dir);
      const dia = estadoDe(dir)[FECHA];

      assert.equal(dia?.aprobado, true, "no se aprobó una pieza que cumple todo");
      assert.equal(dia.aprobadoPor, "motor", "no quedó registrado que aprobó el motor");
      assert.ok(dia.aprobadoEl, "no quedó la fecha de aprobación");
      assert.ok(Array.isArray(dia.aprobadoPorque) && dia.aprobadoPorque.length >= 4, "no quedó el motivo");
      assert.match(salida, /Aprobada 2026-11-15/, "no lo dijo en el log");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("sin el 16:9 no se aprueba, y dice cuál falta", () => {
    const dir = armarPieza({ videos: ["reel", "reel-fb", "reel-yt"] });
    try {
      const salida = correr(dir);
      assert.notEqual(estadoDe(dir)[FECHA]?.aprobado, true, "aprobó una pieza sin el video horizontal");
      assert.match(salida, /reel-tv-/, "no nombró el video que falta");
      assert.match(salida, /::warning::/, "no avisó a la vista");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("si falta una de las cuatro marcas, no se aprueba", () => {
    const dir = armarPieza({ controles: ["logo:falta", "titular:ok", "llamado:ok", "sitio:ok"] });
    try {
      const salida = correr(dir);
      assert.notEqual(estadoDe(dir)[FECHA]?.aprobado, true, "aprobó una pieza sin logo");
      assert.match(salida, /faltan marcas: logo:falta/, "no nombró la marca que falta");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("un texto con enlace roto no se aprueba", () => {
    const dir = armarPieza({ texto: "Mirá https://undefined" });
    try {
      const salida = correr(dir);
      assert.notEqual(estadoDe(dir)[FECHA]?.aprobado, true, "aprobó una pieza con el enlace roto");
      assert.match(salida, /enlace roto/, "no dijo que el texto estaba roto");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("una palabra de riesgo para Meta frena la aprobación", () => {
    const dir = armarPieza({ titular: "Gran premio para el campeón del barrio" });
    try {
      const salida = correr(dir);
      assert.notEqual(estadoDe(dir)[FECHA]?.aprobado, true, "aprobó una pieza con vocabulario de azar");
      assert.match(salida, /riesgo para Meta/, "no dijo que había una palabra de riesgo");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("que falte el video de TikTok no bloquea la aprobación", () => {
    const dir = armarPieza({ videos: ["reel", "reel-fb", "reel-yt", "reel-tv"] });
    try {
      const salida = correr(dir);
      assert.equal(estadoDe(dir)[FECHA]?.aprobado, true, "TikTok apagado dejó el día sin aprobar");
      assert.match(salida, /TikTok está apagado/, "no avisó que el video de TikTok no está");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("--simular no escribe nada", () => {
    const dir = armarPieza();
    try {
      const salida = correr(dir, ["--simular"]);
      assert.notEqual(estadoDe(dir)[FECHA]?.aprobado, true, "--simular aprobó de verdad");
      assert.match(salida, /SIMULACIÓN/, "no dijo que era una simulación");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
