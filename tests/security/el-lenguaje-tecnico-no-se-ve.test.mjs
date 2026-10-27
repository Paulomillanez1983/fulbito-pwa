import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/** El codigo, sin comentarios: un comentario puede -y debe- nombrar formatos; la pantalla no. */
function codigo(fuente) {
  return fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

function archivos(dir, acc = []) {
  for (const entrada of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (entrada.name === "node_modules" || entrada.name.startsWith(".")) continue;
    const rel = `${dir}/${entrada.name}`;
    if (entrada.isDirectory()) archivos(rel, acc);
    else if (/\.tsx?$/.test(entrada.name)) acc.push(rel);
  }
  return acc;
}

/**
 * EL LENGUAJE TECNICO NO SE VE EN LA PANTALLA (16/10/2026)
 *
 * PEDIDO DEL DUENO, textual: "saca el lenguaje tecnico, por ejemplo foto, fulbito, arena, .webp, para que el
 * usuario no vea que es lo que subimos. Tiene que decir 'foto', nada mas 'elegida'... que no vea el lenguaje
 * tecnico".
 *
 * LO QUE SE ENCONTRO, y ninguno de estos casos era teorico:
 *
 *   - El campo de foto mostraba EL NOMBRE DEL ARCHIVO debajo de la previa. Al sacarse una foto con la camara,
 *     ahi decia literalmente `fulbito-camara.webp`: extension incluida, y el nombre interno de paso.
 *   - Dos mensajes de error interpolaban los datos del archivo: "No pudimos leer esa foto (269920.jpg,
 *     123 KB, image/jpeg)". Nombre, peso y tipo, en la cara de la persona.
 *   - El campo del escudo pedia "JPG, PNG, WebP, HEIC o AVIF. Hasta 5 MB.": cinco formatos y un peso.
 *   - La carta decia "La imagen WebP ya quedo descargada" y "Carta descargada en WebP."
 *   - El aviso de la foto decia "Preparando tu foto de alta eficiencia" -"alta eficiencia" es el nombre del
 *     formato, no algo que la persona elija- y "no pudimos recortar el fondo".
 *
 * LA REGLA QUE FIJA ESTA PRUEBA: en lo que la persona LEE -mensajes, ayudas, etiquetas y errores- no puede
 * aparecer un formato, un peso ni una palabra de como se guarda. En los comentarios y en el codigo, si: ahi
 * es donde tienen que estar, y por eso esta prueba los ignora.
 */
const VOCABULARIO_PROHIBIDO = [
  /\bwebp\b/i,
  /\bjpe?g\b/i,
  /\bpng\b/i,
  /\bheic\b/i,
  /\bavif\b/i,
  /\bKB\b/,
  /\bMB\b/,
  /image\//,
  /alta eficiencia/i,
  /reencuadr/i,
  /optimiz/i,
  /\bblob\b/i
];

/** Las lineas donde el codigo le habla a la persona: mensajes, ayudas, etiquetas y errores. */
const LE_HABLA_A_LA_PERSONA =
  /(setMessage\(|setStatus\(|setShareMessage\(|setPhotoWarning\(|helper=|label=|placeholder=|aria-label=|throw new Error\()/;

/** El texto suelto entre etiquetas de JSX: `<span>asi</span>`. */
const TEXTO_DE_JSX = />[^<>{]*[a-zA-Záéíóúñ]{3,}[^<>{}]*</;

describe("el lenguaje tecnico no se ve en la pantalla", () => {
  const archivosDeInterfaz = archivos("components").concat([
    "lib/image-optimizer.ts",
    "lib/foto-de-pantalla.ts",
    "lib/photo-cutout.ts"
  ]);

  it("ningun mensaje, ayuda, etiqueta o error nombra un formato ni un peso", () => {
    const fugas = [];

    for (const archivo of archivosDeInterfaz) {
      const lineas = codigo(read(archivo)).split("\n");
      lineas.forEach((linea, indice) => {
        if (!LE_HABLA_A_LA_PERSONA.test(linea)) return;
        for (const prohibido of VOCABULARIO_PROHIBIDO) {
          if (prohibido.test(linea)) {
            fugas.push(`${archivo}:${indice + 1}: ${linea.trim().slice(0, 130)}`);
            break;
          }
        }
      });
    }

    assert.deepEqual(
      fugas,
      [],
      "hay lenguaje tecnico en lo que la persona lee. Un formato, un peso o la palabra 'optimizar' le " +
        `cuentan como guardamos las cosas por dentro:\n${fugas.join("\n")}`
    );
  });

  it("el texto suelto de la pantalla tampoco lo nombra", () => {
    const fugas = [];

    for (const archivo of archivosDeInterfaz) {
      codigo(read(archivo))
        .split("\n")
        .forEach((linea, indice) => {
          if (!TEXTO_DE_JSX.test(linea)) return;
          for (const prohibido of VOCABULARIO_PROHIBIDO) {
            if (prohibido.test(linea)) {
              fugas.push(`${archivo}:${indice + 1}: ${linea.trim().slice(0, 130)}`);
              break;
            }
          }
        });
    }

    assert.deepEqual(fugas, [], `hay lenguaje tecnico escrito en la pantalla:\n${fugas.join("\n")}`);
  });

  it("el campo de foto dice 'Foto elegida.', no el nombre del archivo", () => {
    const acciones = codigo(read("components/arena-actions.tsx"));
    assert.match(
      acciones,
      /<small>\{filename \? "Foto elegida\." : currentSrc \? "Tocá para elegir otra foto\." : helper\}<\/small>/,
      "el campo de foto volvio a mostrar el nombre del archivo: al sacarse una foto con la camara decia " +
        "'fulbito-camara.webp', con la extension incluida"
    );
    assert.doesNotMatch(
      acciones,
      /<small>\{filename \|\|/,
      "volvio el patron que imprimia el nombre del archivo tal cual"
    );
  });

  it("ningun mensaje de error lleva los datos del archivo", () => {
    const acciones = codigo(read("components/arena-actions.tsx"));
    assert.doesNotMatch(
      acciones,
      /describirArchivo\([^)]*\)\s*\)/,
      "un mensaje de error volvio a interpolar el nombre, el peso y el tipo del archivo"
    );
    assert.doesNotMatch(
      acciones,
      /throw new Error\(\s*`[^`]*\$\{fileValue\.(name|size|type)\}/,
      "un error vuelve a mostrar los datos internos del archivo a la persona"
    );
    /* El dato no se pierde: va a la consola, que es donde sirve para diagnosticar. */
    assert.match(
      acciones,
      /console\.error\("Fulbito: no se pudo leer la foto"/,
      "los datos del archivo se borraron en vez de mudarse: tienen que quedar en la consola"
    );
  });
});
