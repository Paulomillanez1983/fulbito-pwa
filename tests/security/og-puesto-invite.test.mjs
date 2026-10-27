import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const root = process.cwd();
const require = createRequire(import.meta.url);

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

describe("la invitacion por puesto dice que puesto se busca", () => {
  const mapa = read("lib/og-puesto.ts");
  const metadatos = read("lib/og-metadata.ts");
  const enlace = read("lib/use-team-player-invite.ts");
  const pantallaApp = read("app/app/page.tsx");

  it("traduce el puesto escrito a mano al archivo de imagen", () => {
    // El puesto es TEXTO LIBRE en la base: en un mismo plantel conviven "MP", "Mp", "Pivot" y
    // "Volante". Sin el mapa, media invitacion caeria en la imagen generica y escribir el puesto no
    // cambiaria nada. Estas son las formas que la app usa de verdad.
    for (const [escrito, esperado] of [
      ["arquero", "arquero"],
      ["portero", "arquero"],
      ["golero", "arquero"],
      ["mp", "volante"],
      ["pivot", "volante"],
      ["mediocampista", "volante"],
      ['"5"', "volante"],
      ["delantero", "delantero"],
      ["punta", "delantero"]
    ]) {
      // La ultima entrada del mapa no lleva coma final: de ahi el `,?`.
      assert.match(
        mapa,
        new RegExp(`\\n\\s*"?${escrito.replace(/"/g, "")}"?: "${esperado}",?`),
        `"${escrito}" tiene que caer en ${esperado}`
      );
    }
    // Y sin acentos ni mayusculas: "Delantero", "delantero" y "DELANTERO" son lo mismo.
    assert.match(mapa, /normalize\("NFD"\)/);
    assert.match(mapa, /\.toLowerCase\(\)/);
    // Lo que no se reconoce devuelve null y sale la tarjeta generica, no una imagen que no va.
    assert.match(mapa, /export function ogPuestoDe\(position\?: string \| null\): OgPuesto \| null \{/);
    assert.match(mapa, /if \(!slug\) return null;/);
  });

  it("arma la direccion de la imagen por puesto", () => {
    assert.match(mapa, /return puesto \? `\/og\/puesto-\$\{puesto\.slug\}\.jpg` : null;/);
  });

  it("la pantalla que contesta la invitacion es la que arma el preview", () => {
    // El enlace del club es /?join=...&team=...&puesto=arquero, pero la raiz redirige a /app?...: el
    // rastreador de WhatsApp lee el HTML de la pantalla que finalmente contesta, no el de la raiz.
    // Por eso los metadatos cuelgan de /app y el armado vive en el modulo compartido.
    /*
      Se mira QUE SE IMPORTE el armado del puesto, no como esta escrita la llave.
      Antes esto exigia el import exacto de un solo nombre, y se puso en rojo cuando alguien sumo
      `ogMetadataDeProfes` al mismo import — un cambio legitimo, en otro tema, que no toca nada de lo que
      esta prueba custodia. Es la misma clase de prueba rigida que la de `stores.test.mjs`: la prueba no
      estaba mal por lo que cuidaba, sino por atarse a la forma.
      (Y como el archivo estaba fuera de la lista, nadie lo miraba: quedo en rojo sin que se notara.)
    */
    assert.match(pantallaApp, /import \{[^}]*\bogMetadataDePuesto\b[^}]*\} from "@\/lib\/og-metadata";/);
    assert.match(
      pantallaApp,
      /export async function generateMetadata\(\{ searchParams \}: AppPageProps\): Promise<Metadata> \{[\s\S]*?return ogMetadataDePuesto\(firstParam\(params\.puesto\)\);/
    );
    // Un puesto que no se reconoce no puede pisar el preview de la marca con uno inventado.
    assert.match(metadatos, /if \(!puesto\) return \{\};/);
    assert.match(metadatos, /const imagen = `\/og\/puesto-\$\{puesto\.slug\}\.jpg`;/);
  });

  it("el enlace que sale por WhatsApp lleva el puesto", () => {
    assert.match(enlace, /const puesto = ogPuestoDe\(position\)\?\.slug;/);
    assert.match(enlace, /const puestoQuery = puesto \? `&puesto=\$\{encodeURIComponent\(puesto\)\}` : "";/);
    assert.match(enlace, /&team=\$\{encodeURIComponent\(teamCode\)\}\$\{puestoQuery\}`/);
    // El aviso ofrece ESE puesto y no un "sumate al equipo" generico, que se pierde.
    assert.match(enlace, /Falta un \$\{position\.toLowerCase\(\)\} en \$\{teamName\}\$\{donde\} y el puesto es tuyo\./);
    // Los botones de puesto del plantel tienen que usar este armado.
    const experiencia = read("components/arena-experience.tsx");
    assert.match(experiencia, /buildPositionInviteHref, useTeamPlayerInviteHref \} from "@\/lib\/use-team-player-invite";/);
    assert.match(experiencia, /const inviteHrefPorPuesto = \(position: string\) =>/);
  });
});

describe("las cuatro imagenes de puesto", () => {
  const generador = read("scripts/renderizar-og-puestos.mjs");

  it("existen, en la medida que piden las redes y con el peso que acepta WhatsApp", async () => {
    const sharp = require("sharp");
    for (const slug of ["arquero", "defensa", "volante", "delantero"]) {
      const destino = join(root, `public/og/puesto-${slug}.jpg`);
      const { size } = statSync(destino);
      const { width, height, format } = await sharp(destino).metadata();
      assert.equal(width, 1200, `${slug}: ancho`);
      assert.equal(height, 630, `${slug}: alto`);
      assert.equal(format, "jpeg", `${slug}: formato`);
      assert.ok(size < 300 * 1024, `${slug} pesa ${Math.round(size / 1024)} KB`);
    }
  });

  it("el generador cuida la medida y el peso por su cuenta", () => {
    assert.match(generador, /1200/);
    assert.match(generador, /630/);
  });
});
