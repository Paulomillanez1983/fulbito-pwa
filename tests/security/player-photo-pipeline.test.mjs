import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/**
 * Estas pruebas defienden tres arreglos que salieron de probar el flujo real en el telefono del
 * usuario, con su foto y su equipo. Ninguno se veia desde las pruebas de datos: hubo que MIRAR la
 * pantalla y la base para encontrarlos.
 *
 *  1. La previa del formulario salia ROTA con una foto HEIC: el usuario elegia su foto y veia un
 *     cuadro vacio, o sea "no funciona".
 *  2. El club habia cargado "Lorenzo" a mano y el usuario registro su ficha despues: la app creo
 *     una SEGUNDA ficha, el plantel mostraba una y la cancha la otra, asi que la foto "cambiaba en
 *     un solo lugar".
 *  3. El modelo del recorte de fondo se bajaba de un CDN de Google: si tardaba, la foto subia CON
 *     fondo. Intermitente, que es el peor sintoma.
 */
const actions = read("components/arena-actions.tsx");
const cutout = read("lib/photo-cutout.ts");
const copiado = read("scripts/copiar-mediapipe-wasm.mjs");

describe("foto del jugador: la previa tiene que verse", () => {
  it("convierte el archivo AL ELEGIRLO, no al guardar", () => {
    // Antes se creaba el objeto URL del HEIC y el navegador no lo puede mostrar: previa rota.
    const previa = actions.indexOf("async function setPreviewFromFile(");
    const conversion = actions.indexOf("const listo = await prepararFotoParaSubir(file);");
    assert.ok(previa > 0, "no existe setPreviewFromFile");
    assert.ok(conversion > previa, "la previa no convierte el archivo antes de mostrarlo");
  });

  it("deja el archivo ya convertido en el formulario", () => {
    // Asi el guardado no repite los segundos de conversion y sube lo mismo que se vio.
    assert.match(actions, /if \(listo !== file\) setInputFile\(listo\);/);
    assert.match(actions, /return URL\.createObjectURL\(listo\);/);
  });

  it("avisa mientras prepara, porque tarda unos segundos", () => {
    assert.match(actions, /setStatus\("Preparando la foto\.\.\."\);/);
  });
});

describe("ficha del jugador: una sola por cuenta", () => {
  it("reclama la ficha que ya existe en vez de duplicarla", () => {
    // La fila que carga el club a mano no tiene `profile_id`, y el upsert por (team_id,
    // profile_id) no la reconoce: creaba un jugador repetido. El equipo quedaba con dos.
    assert.match(actions, /\.is\("profile_id", null\)/);
    assert.match(actions, /normalizar\(ficha\.display_name\) === normalizar\(displayName\)/);
    assert.match(actions, /normalizar\(ficha\.alias\) === normalizar\(alias\)/);
    assert.match(actions, /\.update\(\{ profile_id: userId \}\)\.eq\("id", candidata\.id\)/);
  });

  it("reclama ANTES de guardar", () => {
    const reclamo = actions.indexOf('const { data: sinDueno } = await supabase');
    const guardado = actions.indexOf('upsert(payload, { onConflict: "team_id,profile_id" })');
    assert.ok(reclamo > 0, "no se busca la ficha sin dueño");
    assert.ok(guardado > reclamo, "se guarda la ficha antes de intentar reclamar la existente");
  });

  it("exige nombre Y apodo, para no reclamar una ficha ajena", () => {
    // Comparar solo por nombre reclamaria a cualquier tocayo del equipo.
    assert.match(actions, /if \(selfRegister && !existingSelfPlayer && displayName && alias\)/);
    // Y compara en memoria, no con `ilike`: "_" y "%" son comodines en SQL.
    assert.doesNotMatch(actions, /ilike\("display_name"/);
  });
});

describe("limite de 3 cambios de foto: es un limite, no un aviso", () => {
  it("no sube la foto cuando el mes ya esta usado", () => {
    // El mensaje decia "quedo la foto anterior" y la foto se subia igual: el texto mentia y el
    // limite del plan no existia. Se corrige el comportamiento, no el texto.
    assert.match(actions, /let sinCambiosDisponibles = false;/);
    assert.match(actions, /sinCambiosDisponibles = true;/);
    assert.match(actions, /if \(hasTeamProAccess\(teamId\) && !sinCambiosDisponibles\) \{/);
  });

  it("lo dice sin mentir", () => {
    assert.match(actions, /Ya usaste los 3 cambios de foto de este mes: la foto quedo como estaba\./);
    // Se apunta al MENSAJE y no a todo el archivo: el texto viejo aparece en el comentario que
    // explica el cambio, y ahi es util.
    assert.doesNotMatch(actions, /photoWarning = " Ya usaste los 3 cambios de foto de este mes: quedo la foto anterior/);
  });

  it("el dueño del club queda afuera: es quien administra las fotos", () => {
    // El conteo vive en una tabla que nadie puede borrar por politica de la base (asi no se burla
    // el limite). Sin esta salida, un conteo equivocado dejaria al club sin tocar la foto hasta el
    // mes siguiente, que es exactamente lo que paso al probar el flujo real.
    assert.match(actions, /const esDuenoDelClub = Boolean\(currentTeam && currentTeam\.owner_id === userId\);/);
    assert.match(actions, /if \(\(count \?\? 0\) >= 3 && !esDuenoDelClub\) \{/);
  });

  it("tampoco se le muestra el contador, porque no tiene limite", () => {
    // Mostrarle "ya usaste los 3 cambios" al dueño asusta al pedo: parece que la app no va a
    // guardar, cuando si va a guardar.
    assert.match(actions, /equipo\.id === playerTeamId\)\?\.owner_id === data\.user\.id\) \{/);
    assert.match(actions, /setPhotoChangesLeft\(null\);/);
  });
});

describe("recorte de fondo: el modelo tambien es nuestro", () => {
  it("no depende de ningun CDN externo", () => {
    assert.match(cutout, /modelAssetPath: "\/mediapipe\/models\/selfie_segmenter\.tflite"/);
    assert.doesNotMatch(cutout, /storage\.googleapis\.com/);
  });

  it("el modelo esta en el repositorio y es un TFLite de verdad", () => {
    const modelo = join(root, "vendor", "mediapipe", "selfie_segmenter.tflite");
    assert.ok(existsSync(modelo), "falta vendor/mediapipe/selfie_segmenter.tflite");
    assert.ok(statSync(modelo).size > 100_000, "el modelo quedo truncado");
    // Firma TFL3: los 4 bytes despues del primer entero de 32 bits.
    const firma = readFileSync(modelo).subarray(4, 8).toString("ascii");
    assert.equal(firma, "TFL3", `el archivo no es un modelo TFLite (firma: ${firma})`);
  });

  it("se copia a public en la compilacion, porque esa carpeta no se versiona", () => {
    assert.match(copiado, /join\("vendor", "mediapipe", "selfie_segmenter\.tflite"\)/);
    assert.match(copiado, /join\("public", "mediapipe", "models", "selfie_segmenter\.tflite"\)/);
    assert.match(copiado, /FALTA vendor\/mediapipe\/selfie_segmenter\.tflite/);
  });
});
