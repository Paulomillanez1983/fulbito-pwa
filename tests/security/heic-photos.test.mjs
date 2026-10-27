import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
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
    assert.match(heic, /!== "ftyp"/);
    assert.match(heic, /subarray\(8, 12\)/);
    /*
      Y no alcanza con la marca PRINCIPAL.

      Se leen los primeros 64 bytes y se recorren tambien las marcas COMPATIBLES: un mismo archivo HEIF puede
      venir con una marca principal generica (`mif1`, `msf1`) y la que de verdad lo delata -`heic`- mas
      adelante. Mirando solo las 4 letras que siguen a `ftyp`, esos archivos pasaban como "no es HEIC", se
      mandaban al decodificador comun y el navegador los rechazaba con "No pudimos leer esa foto".
    */
    assert.match(heic, /file\.slice\(0, 64\)\.arrayBuffer\(\)/);
    assert.match(heic, /for \(let i = 16; i \+ 4 <= cabecera\.length; i \+= 4\)/);
    // Con la lista completa: faltaban `heif` y las variantes de secuencia.
    for (const marca of ["heic", "heix", "hevc", "hevx", "mif1", "msf1", "heif", "heics", "heifs"]) {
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
    // La comprobacion de formato trabaja sobre la copia en memoria, no sobre el archivo del telefono: leer
    // ese archivo dos veces es justo lo que fallaba en Android.
    assert.match(heic, /if \(!\(await esHeic\(enMemoria\)\)\) return enMemoria;/);
  });

  it("entrega WebP y no JPG, que es lo mas liviano", () => {
    // Medido en el S23 FE con una foto de 50 MP: WebP 105 KB contra JPEG 122 KB a la medida
    // de la carta, y 798 KB contra 895 KB a 2048 px. Gana en las dos medidas.
    assert.match(heic, /toBlob\(resolver, "image\/webp", 0\.92\)/);
    // Y la foto CONVERTIDA sale en WebP. El `"image/jpeg"` que aparece en el archivo es otra cosa: es el
    // tipo que se le pone a la copia en memoria cuando el archivo no trae ninguno, no la salida.
    assert.match(heic, /\.webp`, \{ type: "image\/webp" \}\)/);
    assert.doesNotMatch(heic, /toBlob\(resolver, "image\/jpeg"/);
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
    assert.match(heic, /return \(await convertirHeic\(enMemoria, ladoMaximo\)\) \?\? enMemoria;/);
  });
});

describe("fotos HEIC: conectado en todos los caminos de subida", () => {
  it("la subida compartida lo aplica antes de optimizar", () => {
    /*
      Y antes de todo eso, los bytes se leen UNA sola vez.

      La foto que elige la persona es un archivo del telefono detras de una direccion `content://`, y ese
      permiso se vence. Si se lee tres veces -para ver si es HEIC, para recortar y para subir-, cualquiera de
      las tres puede fallar con `ERR_UPLOAD_FILE_CHANGED` y el cartel culpa al formato. Leyendo los bytes al
      entrar, todo lo que sigue pasa en memoria.
    */
    // Los bytes se leen UNA sola vez, y eso vive en el punto COMPARTIDO -`prepararFotoParaSubir`-, no en la
    // subida: es el punto por el que pasan todas las fotos, y las dos pantallas lo llaman ANTES de recortar
    // el fondo. Ponerlo en la subida dejaba el recorte del fondo con el archivo del telefono, y ahi es donde
    // reventaba (`ERR_ACCESS_DENIED` sobre `blob:`).
    assert.match(heic, /const bytes = await file\.arrayBuffer\(\);/);
    assert.match(heic, /enMemoria = new File\(\[bytes\], file\.name \|\| "foto\.jpg", \{ type: file\.type \|\| "image\/jpeg" \}\);/);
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
    /*
    El texto decia "Preparando tu foto de ALTAS EFICIENCIA", que es jerga de implementacion -es el nombre del
    formato, no algo que la persona elija-. Se cambio el 16/10/2026 por "Preparando tu foto...".
    La prueba cuida lo mismo de siempre: que el camino de HEIC avise que esta preparando la foto.
  */
  assert.match(actions, /Preparando tu foto\.\.\. puede tardar unos segundos\./);
  });

  it("ya no le echa la culpa solo al iPhone", () => {
    // El mensaje viejo decia que pasaba "con las fotos HEIC de iPhone abiertas desde Android".
    // La causa real era la camara del S23 FE guardando en HEIC.
    assert.doesNotMatch(uploader, /fotos HEIC de iPhone abiertas desde Android/);
    assert.doesNotMatch(actions, /fotos HEIC de iPhone abiertas desde Android/);
  });
});

describe("la foto que el decodificador moderno no abre, se lee igual", () => {
  it("se prueba por DOS decodificadores distintos, no dos veces el mismo", () => {
    /*
      EL DEFECTO, TAL CUAL LO VIO EL CANAL EN LA PANTALLA DEL TELEFONO:

        "No pudimos leer esa foto (269920.jpg, 123 KB, image/jpeg)"

      Un JPEG normal -nombre normal, peso normal, tipo correcto- que el telefono no podia abrir.

      Y el arreglo NO era reintentar: los dos intentos que habia usaban EL MISMO decodificador
      (`createImageBitmap`), asi que fallaban los dos por la misma razon y el segundo intento no aportaba
      nada.

      Ahora se prueban dos caminos distintos: `createImageBitmap` y el elemento de imagen con `decode()`.
      Son decodificadores diferentes dentro del navegador, y hay fotos que uno abre y el otro no. Ademas
      `<img>` respeta solo la orientacion que la foto trae en sus datos (EXIF), asi que la cara no sale
      girada. Lo que devuelve cualquiera de los dos se dibuja igual, asi que la foto SIGUE saliendo WebP
      liviana: no se toco la conversion.
    */
    const optimizador = read("lib/image-optimizer.ts");

    // Un camino moderno...
    assert.match(optimizador, /return await createImageBitmap\(file, \{ imageOrientation: "from-image", resizeQuality: "high" \}\);/);
    // ...y el otro, que es otro decodificador del navegador.
    assert.match(optimizador, /const url = URL\.createObjectURL\(file\);/);
    assert.match(optimizador, /await imagen\.decode\(\);/);
    assert.match(optimizador, /URL\.revokeObjectURL\(url\);/);

    // El tipo devuelto tiene que aceptar los dos, o el camino se rompe al dibujar.
    assert.match(optimizador, /async function readBitmap\(file: File\): Promise<ImageBitmap \| HTMLImageElement>/);
    assert.match(optimizador, /bitmap: ImageBitmap \| HTMLImageElement,/);
    assert.match(optimizador, /function resolveDrawRect\(bitmap: ImageBitmap \| HTMLImageElement,/);

    // Y soltar el recurso no puede pedirle `close()` a un elemento de imagen, que no lo tiene: seria
    // reventar justo despues de haber arreglado la lectura.
    assert.match(optimizador, /function liberarBitmap\(leido: ImageBitmap \| HTMLImageElement\)/);
    assert.ok(
      !/(^|\s)bitmap\.close\(\);/m.test(optimizador),
      "no se le puede pedir close() directo: lo leido puede ser un elemento de imagen"
    );

    // El recorte automatico y la conversion siguen intactos: la foto sale WebP como siempre.
    assert.match(optimizador, /canvas\.toBlob\(resolve, "image\/webp", Number\(quality\.toFixed\(2\)\)\);/);
  });
});

/*
 * EL SELECTOR NO ELIGE POR NOSOTROS, Y NINGUNA RUTA SE OLVIDA DEL PUENTE.
 *
 * DOS DEFECTOS QUE SE REFUERZAN ENTRE SI, y por eso van en la misma prueba.
 *
 * 1) Un `accept` con lista de formatos NO es una validacion: es un filtro del selector de archivos del
 *    sistema, y actua ANTES de que la foto llegue a la app. Con `image/png,image/jpeg,image/webp`, la foto
 *    HEIC -la que saca la camara del S23 FE del dueño- aparece escondida o en gris y no se puede elegir. La
 *    portada del torneo era la unica que filtraba, y por eso era la unica que fallaba: los campos del
 *    profesor y de la tienda ya usaban `image/*`, y nunca dieron problema.
 *
 * 2) Y abrir el selector SIN arreglar la subida no arregla nada: son la misma cosa. Cada vez que se saca un
 *    filtro, la ruta que atiende ese campo EMPIEZA a recibir HEIC -y ahora de verdad le llegan-, asi que si
 *    no pasa por el puente la foto se rompe en el decodificador con "The source image cannot be decoded".
 *    Por eso la segunda prueba no mira un archivo: recorre todo el codigo.
 */

/** Carpetas que no son codigo de la app: la copia de auditoria, las dependencias y las propias pruebas. */
const IGNORADAS = new Set(["node_modules", ".next", ".git", "vendor", "audit", "tests", "public", "assets"]);

function archivosDeCodigo(dir = "") {
  const salida = [];
  for (const entrada of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (IGNORADAS.has(entrada.name)) continue;
    const relativo = dir ? `${dir}/${entrada.name}` : entrada.name;
    if (entrada.isDirectory()) salida.push(...archivosDeCodigo(relativo));
    else if (/\.(ts|tsx)$/.test(entrada.name)) salida.push(relativo);
  }
  return salida;
}

describe("el selector de fotos no elige por vos", () => {
  it("ningun campo de imagen filtra por lista de formatos", () => {
    /*
     * LA LISTA EXPLICITA ES EL DEFECTO, no un detalle de estilo.
     *
     * Quien decide que formatos sabe leer la app es la app, que los convierte a WebP antes de guardarlos.
     * El selector del sistema no tiene por que adivinar por nosotros, y cuando adivina, esconde la foto del
     * telefono -que es justo la que la persona quiere subir-. La unica lista que se acepta es `image/*`, y
     * `application/pdf` donde el campo tambien recibe un comprobante.
     */
    const infractores = [];
    for (const archivo of archivosDeCodigo()) {
      for (const coincidencia of read(archivo).matchAll(/accept="([^"]*)"/g)) {
        const valor = coincidencia[1];
        if (valor === "image/*" || valor === "image/*,application/pdf") continue;
        infractores.push(`${archivo}: accept="${valor}"`);
      }
    }
    assert.deepEqual(
      infractores,
      [],
      `el selector vuelve a esconder las fotos del telefono antes de que lleguen a la app:\n${infractores.join("\n")}`
    );
  });
});

describe("ninguna ruta manda la foto del telefono cruda al decodificador", () => {
  it("toda llamada al optimizador sale de un archivo que conoce el puente", () => {
    /*
     * ESTA ES LA PRUEBA QUE HABRIA ATRAPADO LOS CINCO CAMINOS QUE FALTABAN.
     *
     * El puente estaba escrito tres veces -jugador, tienda, portada- y cinco rutas lo seguian sin tener:
     * el logo de un auspiciante, la foto de una cancha desde el panel del admin, la misma desde el alta del
     * dueño y los dos comprobantes de pago. Ninguna se veia rara por separado; todas hacian lo mismo que
     * hacia la portada del torneo antes del 08/10/2026 -mandar el archivo crudo-, y ninguna tenia una
     * prueba que la mirara.
     *
     * La regla es una sola y no depende de la memoria de nadie: si un archivo llama al optimizador, ese
     * archivo tiene que pasar por `prepararFotoParaSubir`. La excepcion es el propio optimizador -que es
     * quien la define- y `lib/heic.ts`, que es el puente.
     */
    const EXENTOS = new Set(["lib/image-optimizer.ts", "lib/heic.ts"]);
    const sinPuente = [];
    for (const archivo of archivosDeCodigo()) {
      if (EXENTOS.has(archivo)) continue;
      const fuente = read(archivo);
      // Se busca la LLAMADA, no el import: un archivo puede importarla y no usarla.
      if (!/(?<!function )optimizeImageForUpload\(/.test(fuente)) continue;
      if (fuente.includes("prepararFotoParaSubir")) continue;
      sinPuente.push(archivo);
    }
    assert.deepEqual(
      sinPuente,
      [],
      `estos archivos mandan la foto del telefono directo al decodificador -un HEIC de Android la rompe-:\n${sinPuente.join("\n")}`
    );
  });
});

/*
 * LO QUE LA APP CUENTA TIENE QUE SER CIERTO, PORQUE ES SU PARTE DEL TRABAJO.
 *
 * El aviso de la portada del torneo decia "la foto quedo en WebP (16286 KB a 16286 KB)". Se descubrio en
 * el TELEFONO, eligiendo una foto de verdad: era una JPG de 16 MB que no se habia convertido a nada.
 *
 * La causa: `prepararFotoParaSubir` SIEMPRE devuelve un archivo nuevo -lee los bytes en memoria para no
 * depender del permiso del selector-, asi que preguntar `listo !== file` es preguntar "¿es otro objeto?",
 * y eso es verdad hasta para una JPG. La pregunta correcta es por el FORMATO de salida.
 *
 * Un mensaje que dice un peso y un formato que no son no es un detalle cosmetico: es la unica prueba que
 * el usuario tiene de que el trabajo se hizo.
 */
describe("el aviso de la portada dice la verdad sobre el formato", () => {
  it("no dice 'quedo en WebP' cuando no se convirtio nada", () => {
    const utilidades = read("components/payment-plan-form-utils.tsx");
    assert.match(
      utilidades,
      /const convertida = listo\.type === "image\/webp" && file\.type !== "image\/webp";/,
      "el aviso volvio a preguntar por la identidad del objeto en vez del formato: le dice WebP a una JPG"
    );
    assert.doesNotMatch(
      utilidades,
      /listo !== file\s*\n\s*\? `Listo: la foto quedo en WebP/,
      "el aviso de conversion volvio a colgar de `listo !== file`, que es verdad siempre"
    );
  });
});
