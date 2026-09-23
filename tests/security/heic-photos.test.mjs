import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

/**
 * Estas pruebas defienden un arreglo que costo encontrar.
 *
 * Chrome en Android NO sabe leer HEIC. Se midio en el S23 FE con la foto real del usuario: el
 * JPG entra por `<img>` y por `createImageBitmap`, y el HEIC falla por las DOS vias -- "The
 * source image could not be decoded". La camara de ese telefono guarda en ese formato, asi que
 * la foto del jugador rebotaba siempre y no habia ningun ajuste del lado de la app que lo
 * evitara: hay que decodificarlo.
 *
 * Si alguien saca el puente HEIC, la foto vuelve a fallar en silencio para cualquiera con la
 * camara en formato de alta eficiencia. Estas pruebas tienen que frenarlo.
 */
const heic = read("lib/heic.ts");
const uploader = read("lib/photo-upload.ts");
const actions = read("components/arena-actions.tsx");

describe("fotos HEIC: el navegador no las lee, la app si", () => {
  it("reconoce el HEIC por el CONTENIDO y no por el nombre ni el tipo", () => {
    // En Android el selector entrega el HEIC con `file.type` VACIO, y ese tipo vacio fue
    // justamente la pista que costo encontrar el problema: mirar el nombre o el tipo falla.
    assert.match(heic, /file\.slice\(0, 12\)\.arrayBuffer\(\)/);
    assert.match(heic, /!== "ftyp"/);
    assert.match(heic, /subarray\(8, 12\)/);
    for (const marca of ["heic", "heix", "hevc", "hevx", "mif1", "msf1"]) {
      assert.match(heic, new RegExp(`"${marca}"`));
    }
  });

  it("carga el decodificador SOLO si el archivo es HEIC", () => {
    // El decodificador pesa mas de un megabyte. Si se cargara siempre, cada usuario que sube
    // un JPG pagaria ese peso en datos sin ninguna necesidad.
    assert.match(heic, /await import\("libheif-js\/wasm-bundle"\)/);
    // Import estatico NO: eso lo cargaria todo el mundo aunque suba un JPG.
    assert.doesNotMatch(heic, /^import .*libheif-js/m);
    // Y el unico camino hacia el decodificador pasa por la comprobacion de formato.
    assert.match(heic, /if \(!\(await esHeic\(file\)\)\) return file;/);
  });

  it("entrega WebP y no JPG, que es lo mas liviano", () => {
    // Medido en el S23 FE con una foto de 50 MP: WebP 105 KB contra JPEG 122 KB a la medida
    // de la carta, y 798 KB contra 895 KB a 2048 px. Gana en las dos medidas.
    assert.match(heic, /toBlob\(resolver, "image\/webp", 0\.92\)/);
    assert.doesNotMatch(heic, /"image\/jpeg"/);
  });

  it("no se queda sin memoria con fotos enormes", () => {
    // El volcado de pixeles reserva 4 bytes por pixel: una foto de 50 MP pide 200 MB. Sin
    // tope, el navegador del telefono se queda sin memoria y no queda ni el mensaje.
    assert.match(heic, /const MAX_PIXELES = 80_000_000;/);
    assert.match(heic, /ancho \* alto > MAX_PIXELES/);
  });

  it("reduce antes de armar el lienzo grande", () => {
    // Una foto de 50 MP no se dibuja a tamano completo: se escala dentro del propio bitmap.
    // El preset mas grande de la app es 640x760, asi que 2048 sobra.
    assert.match(heic, /resizeWidth/);
    assert.match(heic, /resizeQuality: "high"/);
  });

  it("devuelve el archivo intacto si no es HEIC", () => {
    assert.match(heic, /export async function prepararFotoParaSubir\(file: File/);
    assert.match(heic, /return \(await convertirHeic\(file, ladoMaximo\)\) \?\? file;/);
  });
});

describe("fotos HEIC: conectado en todos los caminos de subida", () => {
  it("la subida compartida lo aplica antes de optimizar", () => {
    assert.match(uploader, /const origen = await prepararFotoParaSubir\(file\);/);
  });

  it("la subida del menu Equipo tambien, incluido el escudo", () => {
    assert.match(actions, /const origen = await prepararFotoParaSubir\(fileValue\);/);
    assert.match(actions, /optimizeImageForUpload\(origen, presetOverride/);
  });

  it("se convierte ANTES de recortar el fondo", () => {
    // El recorte de personas tambien decodifica la foto: si le llega el HEIC, falla igual que
    // la subida y la persona termina con fondo. Tiene que recibir el archivo ya legible.
    const convertir = actions.indexOf("const origen = await prepararFotoParaSubir(fileValue);");
    const recorte = actions.indexOf("const recorte = await createPersonCutout(origen);");
    assert.ok(convertir > 0, "no se convierte el HEIC en la subida del jugador");
    assert.ok(recorte > convertir, "se esta recortando el fondo antes de convertir el HEIC");
    assert.doesNotMatch(actions, /createPersonCutout\(fileValue\)/);
  });

  it("avisa en pantalla porque el paso tarda unos segundos", () => {
    assert.match(actions, /Preparando tu foto de alta eficiencia/);
  });

  it("ya no le echa la culpa solo al iPhone", () => {
    // El mensaje viejo decia que pasaba "con las fotos HEIC de iPhone abiertas desde Android".
    // La causa real era la camara del S23 FE guardando en HEIC.
    assert.doesNotMatch(uploader, /fotos HEIC de iPhone abiertas desde Android/);
    assert.doesNotMatch(actions, /fotos HEIC de iPhone abiertas desde Android/);
  });
});
