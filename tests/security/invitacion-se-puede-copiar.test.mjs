import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/*
 * LA INVITACION TIENE QUE PODER COPIARSE (14/10/2026).
 *
 * EL PROBLEMA QUE ESTO CUSTODIA, contado por el dueno: "en la pantalla de la computadora, en la parte
 * inferior, tengo el acceso a WhatsApp". Es decir: usa la APLICACION de WhatsApp en la PC, con su
 * propia sesion, y esa ventana no se puede manejar desde la app.
 *
 * El unico camino que habia era el boton de WhatsApp, que arma un `wa.me`: en la computadora eso abre
 * **WhatsApp Web**, que exige escanear un QR y no siempre esta vinculado. Resultado medido en este
 * mismo trabajo: el navegador del dueño mostraba el QR, y el mensaje no salia.
 *
 * Copiar y pegar no depende de nada de eso: funciona en cualquier equipo, con cualquier WhatsApp, sin
 * sesion en el navegador y sin que el sistema acepte compartir archivos. Por eso el boton de copiar
 * tiene que estar, y tiene que estar ADEMAS del de WhatsApp —no en su lugar—: en el telefono, el de
 * WhatsApp sigue siendo el camino corto.
 *
 * Se custodia en los DOS lugares que invitan equipos a una copa, porque son dos copias de la misma
 * accion y arreglar una sola deja la otra mintiendo.
 */

const raiz = process.cwd();
const leer = (ruta) => readFileSync(join(raiz, ruta), "utf8").replace(/\r\n/g, "\n");

/* Los comentarios se sacan: lo que se custodia es el codigo, no lo que dice el comentario. */
const sinComentarios = (texto) =>
  texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("la invitacion del torneo se puede copiar", () => {
  const panel = sinComentarios(leer("components/payment-plan-form-utils.tsx"));
  const menu = sinComentarios(leer("components/user-menu.tsx"));
  const css = leer("app/globals.css");

  it("el panel de la invitacion ofrece copiar, y sigue ofreciendo WhatsApp", () => {
    assert.match(
      panel,
      /copiado \? "¡Copiado!" : "Copiar invitación"/,
      "el panel de la invitacion no ofrece copiar: en la PC el unico camino es WhatsApp Web y su QR"
    );
    assert.match(
      panel,
      /className="whatsapp-invite-copiar"/,
      "el boton de copiar perdio su estilo: queda un boton pelado al lado del de WhatsApp"
    );
    /* El de WhatsApp NO se reemplaza: en el telefono es el camino corto. */
    assert.match(
      panel,
      /whatsappShareHref\(text\)/,
      "desaparecio el boton de WhatsApp: en el telefono el usuario perdio el camino de un toque"
    );
    assert.match(
      panel,
      /navigator\.clipboard\.writeText\(textoDeLaInvitacion\)/,
      "el boton de copiar no copia el texto de la invitacion"
    );
  });

  it("el menu tambien ofrece copiar, sin sacar el de WhatsApp", () => {
    assert.match(
      menu,
      /copiado \? "¡Copiado!" : "Copiar invitación"/,
      "el menu no ofrece copiar la invitacion: es el otro lugar desde donde se invita y queda sin el camino que no falla"
    );
    assert.match(
      menu,
      /navigator\.clipboard\.writeText\(texto\)/,
      "el boton de copiar del menu no copia nada"
    );
    assert.match(
      menu,
      /whatsappShareHref\(text\)/,
      "el menu perdio el boton de WhatsApp: los dos caminos tienen que convivir"
    );
  });

  it("el texto de la invitacion se guarda para poder copiarlo despues", () => {
    /*
     * El texto se armaba DENTRO del efecto y se usaba para el `href`: si no se guarda, el boton de
     * copiar no tiene que copiar. Es el error facil de cometer al agregar el boton, y no se ve hasta
     * que alguien lo toca y no pasa nada.
     */
    assert.match(panel, /setTextoDeLaInvitacion\(text\)/, "el panel no guarda el texto de la invitacion");
    assert.match(menu, /setTexto\(text\)/, "el menu no guarda el texto de la invitacion");
  });

  it("el aviso de copiado se apaga solo", () => {
    /* Un cartel de "copiado" prendido para siempre miente apenas se copia otra cosa. */
    assert.match(panel, /setTimeout\(\(\) => setCopiado\(false\)/, "el aviso del panel no se apaga");
    assert.match(menu, /setTimeout\(\(\) => setCopiado\(false\)/, "el aviso del menu no se apaga");
  });

  it("si el portapapeles falla, se avisa en vez de quedarse callado", () => {
    assert.match(
      panel,
      /No lo pudimos copiar solo: seleccioná el texto y copialo a mano\./,
      "si el portapapeles no esta permitido, el usuario no se entera de que tiene que copiar a mano"
    );
  });

  it("el boton de copiar tiene estilo propio en el tema", () => {
    assert.match(
      css,
      /\.whatsapp-invite-copiar \{/,
      "el boton de copiar quedo sin estilo en globals.css"
    );
    assert.match(
      css,
      /\.whatsapp-invite-copiar \{[^}]*min-height: 42px/,
      "el boton de copiar no comparte la altura del de WhatsApp: se leen como cosas distintas"
    );
  });
});
