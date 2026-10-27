import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (p) => readFileSync(join(root, p), "utf8").replace(/\r\n/g, "\n");

/*
  QUE NINGUNA PIEZA SALGA DOS VECES.

  ===========================================================================
  LO QUE SE MIDIO EL 27/10/2026
  ===========================================================================
  173 piezas en `contenido/historial.json` → 164 firmas distintas → 9 repetidas.
  Tres clases de repetición, todas reales:

    a) El mismo día: `2027-05-01 club|todas-categorias|0.1.0` dos veces. Como el nombre del SVG y el
       del reel no llevan id (`<pilar>-<angulo>-<layout>.svg`, `reel-<fecha>-<pilar>-<angulo>.mp4`),
       la segunda corrida PISA los archivos de la primera: uno de los dos videos nunca existió.
    b) A meses: `profe|encontrable|0.1.1` el 2027-05-03 y otra vez el 2027-10-11. Es el camino de
       "reciclar" cuando el banco se agota, que se llamaba con `usadas: new Set()` —sin memoria—.
    c) Dos piezas distintas con el mismo `id` pero distinta foto/música/estilo: el `id` de motor.mjs
       solo mira tres ejes, así que no las distingue.

  ===========================================================================
  LO QUE ESTE TEST FIJA
  ===========================================================================
  1. Toda pieza se firma por ocho ejes, no por tres.
  2. Si la firma ya salió, la pieza se REHACE cambiando estilos y gancho —nunca se aborta el día—.
     Si después de diez variantes sigue igual, se publica con aviso: publicar todos los días manda.
  3. La firma y la semilla quedan en el historial (sin eso no se puede auditar).
  4. No se repite el mismo pilar+ángulo el mismo día (el choque de archivos).
  5. El gancho usa la semilla de la pieza, no `Math.random()`.
  6. El reciclaje no puede tocar material de los últimos 90 días.

  Si alguien desarma cualquiera de las seis, esto se pone en rojo.
*/

const GENERAR = "scripts/social/generar.mjs";
const FIRMA = "scripts/social/firma.mjs";
const GANCHOS = "scripts/social/ganchos.mjs";

describe("la variedad del motor se puede auditar y no se repite", () => {
  it("la firma mira ocho ejes, no los tres del id", () => {
    const codigo = read(FIRMA);
    for (const eje of ["id", "foto", "musica", "gancho", "estilos", "formato", "layout", "tipografia"]) {
      assert.match(codigo, new RegExp(`\\["${eje}",`), `la firma tiene que incluir el eje ${eje}`);
    }
    assert.match(codigo, /export function firmaDePieza/, "falta firmaDePieza()");
  });

  it("una firma repetida se rehace: el día se publica igual", () => {
    const codigo = read(GENERAR);
    assert.match(codigo, /import \{[^}]*firmaDePieza[^}]*\} from "\.\/firma\.mjs"/, "generar.mjs no importa la firma");
    assert.match(codigo, /const firmasUsadas = new Set\(/, "no se cargan las firmas del historial");
    assert.match(codigo, /if \(firmasUsadas\.has\(pieza\.firma\)\)/, "no se compara la firma nueva");

    /* Regla del dueño (27/10/2026): si son iguales se REHACE, no se aborta. Nunca un día vacío. */
    assert.doesNotMatch(codigo, /No se genera ni se publica/, "volvió el aborto: repetir una firma no puede dejar el día sin publicar");
    assert.match(codigo, /Se rehace/, "falta el reintento cuando la firma se repite");

    /* Los dos ejes que se pueden cambiar sin redibujar la portada. */
    assert.match(codigo, /let estilosDelDia = elegirEstilosDelDia/, "los estilos tienen que poder reasignarse");
    /* Desde el 27/10 el gancho es uno por red: el reintento reasigna el mapa entero. */
    assert.match(codigo, /let ganchosDelDia = ganchosPorRed\(/, "el reparto de ganchos tiene que poder reasignarse");
    assert.match(codigo, /const intentos = \[/, "falta la lista de variantes a probar");
    assert.match(codigo, /for \(const intento of intentos\)/, "falta el bucle de reintento");

    /* Y si ni así alcanza: se publica con aviso, porque el objetivo es publicar todos los días. */
    assert.match(codigo, /::warning::/, "el caso sin salida tiene que avisar");
    assert.match(codigo, /Se publica igual/, "el caso sin salida tiene que seguir adelante, no cortar");
  });

  it("la firma y la semilla viajan al historial", () => {
    const codigo = read(GENERAR);
    assert.match(codigo, /firma: p\.firma \?\? null/, "el historial no guarda la firma");
    assert.match(codigo, /^\s*semilla,$/m, "el historial no guarda la semilla");
  });

  it("no se repite el mismo pilar y ángulo el mismo día", () => {
    const codigo = read(GENERAR);
    assert.match(
      codigo,
      /\.filter\(\(p\) => p\.fecha === fechaTexto\)/,
      "falta excluir los ángulos ya usados en la fecha que se está generando"
    );
  });

  it("la foto se cambia ANTES de dibujar la portada", () => {
    const codigo = read(GENERAR);
    assert.match(codigo, /const visualesUsadas = new Set\(/, "no se cargan los pares texto+foto ya usados");
    assert.match(codigo, /claveVisual\(p\.id, p\.imagen\)/, "la clave visual del historial no se usa");
    assert.match(codigo, /fotoDistinta\(\{/, "no se pide una foto distinta");
    assert.match(codigo, /imagen = alternativa\.foto;/, "no se cambia la foto");

    /* El orden es la garantía: si el control quedara después de escribir el SVG, cambiar la foto ya
       no serviría de nada. */
    const control = codigo.indexOf("let alternativa = fotoDistinta({");
    const dibujo = codigo.indexOf("writeFileSync(join(carpetaDia, nombre), svg");
    assert.ok(control > 0 && dibujo > 0, "no se encontraron los dos puntos en el archivo");
    assert.ok(control < dibujo, "el control de foto tiene que correr antes de escribir el SVG");
  });

  it("el gancho sale de la semilla de la pieza", () => {
    assert.match(read(GANCHOS), /export function elegirGancho\(usados = \[\], rng = Math\.random\)/, "elegirGancho no acepta el rng de la pieza");
    assert.match(read(GENERAR), /elegirGancho\(usados, rng\)/, "generar.mjs no le pasa la semilla al gancho");
  });

  it("el reciclaje no repite lo reciente", () => {
    const codigo = read(GENERAR);
    assert.doesNotMatch(codigo, /generarPieza\(\{ rng, usadas: new Set\(\), pilarPreferido/, "el reciclaje volvió a llamarse sin memoria");
    assert.match(codigo, /usadasRecientes/, "el reciclaje no filtra por antigüedad");
    assert.match(codigo, /90 \* 86400000/, "el corte de 90 días desapareció");
  });
});
