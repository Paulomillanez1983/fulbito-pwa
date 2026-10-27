import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

function codigo(fuente) {
  return fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/**
 * LA FOTO SE PUEDE SACAR CON LA CAMARA, CON UNA GUIA (16/10/2026).
 *
 * PEDIDO DEL DUENO, textual: "si el usuario no tiene una foto que le guste y se quiere sacar una foto, el que
 * la saque y que tenga una guia, una silueta, para que quede perfecta en la card... se tiene que subir en
 * WebP: tiene que ser del mayor nivel la foto, pero subirse al menor costo en WebP".
 *
 * POR QUE NO ALCANZABA CON EL CARGADOR. Hoy se elige una foto de la galeria, y por eso pasan cosas como las
 * que se midieron: de tres jugadores con foto, DOS subieron una foto de una pantalla. Un cargador de archivos
 * no puede pedir nada; una camara con guia si, y ademas fija el encuadre, que es lo unico que no se puede
 * arreglar despues: la carta recorta el 8% de cada lado.
 *
 * QUE MIRA ESTA PRUEBA. La cuenta del recorte y la silueta se prueban con casos en
 * `tests/logic/foto-con-camara.test.ts`. Aca se vigilan las cuatro cosas que harian que esto saliera mal sin
 * que ningun test se entere, y que no se ven leyendo la pantalla:
 *
 *   1. Que la camara sea la FRONTAL: nadie se saca la foto de la cara con la de atras.
 *   2. Que las pistas del video se PAREN al cerrar. Si no, la luz de la camara queda prendida y parece que
 *      la app la dejo grabando, que es lo peor que puede hacer una app con una camara.
 *   3. Que la captura salga en WEBP, con el respaldo en JPEG para un navegador que no sepa escribirlo:
 *      quedarse sin foto es peor que subir un JPEG.
 *   4. Que la captura entre por el MISMO camino que una foto de la galeria. Dos caminos serian dos calidades
 *      distintas de foto en la misma app.
 */
describe("la foto se puede sacar con la camara", () => {
  const acciones = codigo(read("components/arena-actions.tsx"));
  const css = read("app/globals.css");
  const ruta = "components/camara-de-foto.tsx";

  it("existe la camara y la usa el campo de foto", () => {
    assert.ok(existsSync(join(root, ruta)), "desaparecio la camara con la guia");
    assert.match(acciones, /import \{ CamaraDeFoto \} from "@\/components\/camara-de-foto";/, "el campo de foto no abre la camara");
    assert.match(acciones, /<CamaraDeFoto/, "la camara no se monta en ninguna pantalla");
  });

  it("pide la camara FRONTAL", () => {
    const camara = codigo(read(ruta));
    assert.match(
      camara,
      /facingMode: "user"/,
      "la camara dejo de ser la frontal: nadie se saca la foto de la cara con la de atras"
    );
  });

  it("APAGA la camara al cerrar: para las pistas del video", () => {
    const camara = codigo(read(ruta));
    assert.match(
      camara,
      /stream\?\.getTracks\(\)\.forEach\(\(track\) => track\.stop\(\)\)/,
      "la camara no se apaga al cerrar: la luz del telefono queda prendida y parece que la app sigue grabando"
    );
  });

  it("captura en WEBP, con respaldo en JPEG", () => {
    const camara = codigo(read(ruta));
    assert.match(
      camara,
      /lienzo\.toBlob\(resolver, "image\/webp", CALIDAD_DE_CAPTURA\)/,
      "la captura dejo de salir en WebP, que es lo pedido"
    );
    assert.match(
      camara,
      /lienzo\.toBlob\(resolver, "image\/jpeg", 0\.95\)/,
      "se perdio el respaldo en JPEG: un navegador que no sepa escribir WebP dejaria a la persona sin foto"
    );
  });

  it("la guia no miente: el cuadrado visible es el que se captura", () => {
    const camara = codigo(read(ruta));
    assert.match(camara, /recorteCuadradoDelVideo\(video\.videoWidth, video\.videoHeight\)/, "la captura dejo de recortar el cuadrado central");
    assert.match(camara, /siluetaDeLaGuia\(\)/, "la silueta dejo de derivarse de las constantes de la guia");
    assert.match(
      css,
      /\.camara-de-foto__video \{[\s\S]*?object-fit: cover;/,
      "la previa dejo de mostrar el cuadrado central con `cover`: la guia mostraria un encuadre y se guardaria otro"
    );
  });

  it("la captura entra por el mismo camino que una foto de la galeria", () => {
    const desde = acciones.indexOf("<CamaraDeFoto");
    assert.ok(desde !== -1);
    const bloque = acciones.slice(desde, desde + 900);
    assert.match(
      bloque,
      /setInputFile\(archivo\)/,
      "la foto sacada con la camara no viajaria con el formulario: se veria la previa y no se guardaria"
    );
    assert.match(
      bloque,
      /void setPreviewFromFile\(archivo\)/,
      "la captura dejo de pasar por el mismo camino que las demas: no tendria recorte de fondo ni optimizacion en WebP"
    );
  });

  it("solo aparece en la foto del jugador, nunca en el escudo", () => {
    const desde = acciones.indexOf("media-field-actions__camara");
    assert.ok(desde !== -1, "desaparecio el boton de sacarse una foto");
    const bloque = acciones.slice(Math.max(0, desde - 600), desde);
    assert.match(
      bloque,
      /variant === "avatar" \? \(/,
      "el boton de la camara dejo de estar limitado a la foto del jugador: un escudo no tiene cara que encuadrar"
    );
  });

  it("pone `muted` como PROPIEDAD: es la diferencia entre que haya imagen o no", () => {
    const camara = codigo(read(ruta));
    /*
     * MEDIDO EN EL TELEFONO EL 16/10/2026. La app mostraba la camara en NEGRO -`videoWidth` 0, `readyState` 0,
     * sin un solo evento- mientras el permiso estaba dado y el stream existia. La misma prueba, hecha con un
     * video creado a mano que ponia `muted` como PROPIEDAD, dio 145 cuadros en 5 segundos a 1280x1280.
     *
     * El motivo: en React, `muted` en el JSX queda como ATRIBUTO -que es `defaultMuted`-, y la politica de
     * reproduccion automatica mira la PROPIEDAD `video.muted`. Si el navegador cree que el video tiene sonido,
     * no lo reproduce solo: `play()` no arranca y la camara se ve negra. Se pone en los dos lados para no
     * depender de como lo trate esta version de React.
     */
    assert.match(
      camara,
      /video\.muted = true;/,
      "la camara volvio a quedar en negro: sin `muted` como propiedad, el navegador bloquea la reproduccion " +
        "automatica y el video nunca entrega un cuadro, aunque el permiso este dado"
    );
    assert.match(camara, /video\.defaultMuted = true;/, "falta `defaultMuted`: el atributo sigue siendo el respaldo");
  });

  it("la foto sacada NO se pierde si un re-render recrea el input", () => {
    const acciones = codigo(read("components/arena-actions.tsx"));
    /*
     * DEFECTO MEDIDO EN EL TELEFONO EL 16/10/2026: al sacarse una foto con la camara, la previa la mostraba y
     * el marco viajaba, pero el input terminaba con CERO archivos -comprobado en el DOM: un solo input
     * `playerPhoto`, visible, y `files.length` en 0-. El formulario se enviaba sin la foto y la ficha quedaba
     * con las imagenes de antes: la persona se sacaba la foto, la veia, guardaba, y su foto no se guardaba.
     *
     * La causa: `input.files` vive en el NODO, no en React, asi que un re-render que recree el nodo -cerrar la
     * camara, o el refresco que sigue al guardado- se lleva el archivo sin avisar. El seguro es recordar el
     * archivo y volver a ponerlo despues de cada render.
     */
    assert.match(
      acciones,
      /archivoElegidoRef\.current = file;/,
      "el archivo elegido dejo de recordarse: un re-render puede vaciar el input y la foto no se guardaria"
    );
    assert.match(
      acciones,
      /if \(elegido && inputRef\.current && inputRef\.current\.files\?\.\[0\] !== elegido\)/,
      "desaparecio el seguro que vuelve a poner el archivo en el input despues de cada render"
    );
  });

  it("nunca deja la pantalla trabada en 'Preparando la camara...'", () => {
    const camara = codigo(read(ruta));
    /*
     * DEFECTO PROPIO, MEDIDO EN EL TELEFONO EL 16/10/2026: la version anterior ataba el "listo" a
     * `await video.play()`. `play()` puede quedar PENDIENTE para siempre -el navegador decide cuando arranca-,
     * y esa promesa pendiente dejaba la pantalla en "Preparando la camara..." sin decir nada y sin ninguna
     * salida. Ahora "listo" lo dicen los CUADROS, y si no llegan hay aviso y salida.
     */
    assert.match(
      camara,
      /void video\.play\(\)\.catch\(\(\) => null\)/,
      "volvio a esperarse la promesa de `play()`: si el navegador no la resuelve, la pantalla queda trabada"
    );
    assert.match(
      camara,
      /video\.addEventListener\("canplay", cuandoHayaImagen\)/,
      "el video tiene que anunciar que esta listo por sus eventos, no por una promesa"
    );
    assert.match(
      camara,
      /const ESPERA_MAXIMA_DE_IMAGEN = \d+;/,
      "desaparecio el tope de espera: sin el, no hay forma de avisar que la camara no da imagen"
    );
    assert.match(
      camara,
      /* El aviso decia "La camara no esta dando imagen. Revisa el permiso del navegador": "imagen" y "permiso
         del navegador" son vocabulario de implementacion. Ahora dice lo que la persona ve y puede hacer. */
      /No estamos viendo tu cámara/,
      "desaparecio el aviso de que la camara no da imagen: la persona no tendria como saber que pasa"
    );
    assert.match(camara, /camara-de-foto__galeria/, "desaparecio la salida a la galeria");
    assert.match(
      camara,
      /\{sinImagen \? null : \(/,
      "sin imagen se sigue mostrando el disparo deshabilitado: decir 'Preparando la camara...' debajo del " +
        "aviso de que la camara no da imagen es contradecirse en la misma pantalla"
    );
    assert.match(css, /\.camara-de-foto__galeria \{/, "la salida a la galeria quedo sin estilos");
  });

  it("se ve como una pantalla completa, aislada de todo lo demas", () => {
    assert.match(css, /\.camara-de-foto \{[\s\S]*?position: fixed;/, "la camara dejo de ocupar la pantalla completa");
    assert.match(
      css,
      /\.camara-de-foto__marco \{[\s\S]*?aspect-ratio: 1;/,
      "el marco dejo de ser cuadrado: la guia mostraria un recorte que no es el que se guarda"
    );
    assert.match(css, /\.camara-de-foto__disparo \{/, "el disparo quedo sin estilos");
  });
});
