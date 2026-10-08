import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

/* El fin de linea se normaliza a proposito: en Windows el working copy puede ser CRLF. */
function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  EL DETALLE DEL AMISTOSO, EN TRES PESTAÑAS.

  MEDIDO EN EL TELEFONO EL 07/10/2026: el detalle media 3.296 px = 4,4 pantallas, en DIEZ bloques apilados
  y todos abiertos a la vez. El dueño: "es un formulario gigante, una pantalla muy grande". El problema no
  era ningun bloque en particular: era que estaban todos al mismo nivel, sin jerarquia.

  ===========================================================================
  LA REGLA DEL DUEÑO, QUE ES LO QUE ESTA PRUEBA CUSTODIA
  ===========================================================================
  "No tengo problema en que rediseñes. Lo que si tengo problemas es que quites funcionalidad." Un rediseño
  con pestañas puede romper eso de dos maneras, y las dos estan cubiertas aca:

  1. DESMONTANDO. Si los paneles se dibujaran solo cuando estan activos -`pestana === "x" ? <.../> : null`-,
     una funcion quedaria inalcanzable si la pestaña no es la que corresponde. Por eso los tres paneles se
     dibujan SIEMPRE y se esconde el que no toca con el atributo `hidden`. Eso se puede contar en el
     codigo, y esta prueba lo cuenta.

  2. SIN EFECTO. El atributo `hidden` del navegador aplica `display: none`, pero CUALQUIER regla con
     `display` en la clase le gana, y estas clases la tienen (`__meta` es grid, `__actions` es flex). Sin
     una regla que le de prioridad al atributo, los tres paneles se seguiran viendo apilados: el cambio no
     haria nada y el codigo no lo delataria. Es el modo de falla mas silencioso de todo el rediseño, asi que
     la prueba exige la regla.

  ===========================================================================
  Y LA PESTAÑA INICIAL ES FIJA, A PROPOSITO
  ===========================================================================
  El replay se carga del lado del cliente, o sea que en el primer dibujado del servidor no se sabe si hay
  replay. Si la pestaña inicial dependiera de eso, el servidor dibujaria una y el navegador otra, y React
  tiraria el error de hidratacion #418. La prueba exige que el arranque sea literal.
*/

describe("el detalle del amistoso esta repartido en tres pestañas", () => {
  const detalle = read("components/friendly-match-detail.tsx");
  const css = read("app/globals.css");

  it("estan las tres pestañas, con su rol y su nombre", () => {
    assert.match(detalle, /role="tablist"/, "falta el grupo de pestañas");
    assert.match(detalle, />\n\s*Marcador\n\s*<\/button>/, "falta la pestaña Marcador");
    assert.match(detalle, />\n\s*Vivo y replay\n\s*<\/button>/, "falta la pestaña Vivo y replay");
    assert.match(detalle, />\n\s*Ficha\n\s*<\/button>/, "falta la pestaña Ficha");
  });

  it("NINGUN BLOQUE SE DESMONTA: los paneles se esconden con `hidden`, no se sacan del arbol", () => {
    /* Nueve bloques repartidos en las tres pestañas. Si el numero baja, alguien mando un bloque a un
       ternario y esa funcion dejo de estar. */
    const escondidos = detalle.match(/hidden=\{pestana !== "/g) ?? [];
    assert.equal(escondidos.length, 9, `tienen que ser 9 bloques escondidos con \`hidden\`, hay ${escondidos.length}`);
    /* Y la prueba que importa: ningun panel puede estar dibujado condicionalmente por la pestaña. Eso
       desmontaria el contenido y lo volveria inalcanzable. */
    assert.doesNotMatch(
      detalle,
      /pestana === "[a-z]+" \? \(/,
      "un panel dibujado con un ternario se desmonta: la pestaña que no esta activa perderia su contenido"
    );
  });

  it("cada bloque sigue existiendo, repartido en la pestaña que le toca", () => {
    // Marcador: el control en vivo y el resultado.
    assert.match(detalle, /<div hidden=\{pestana !== "marcador"\}>\n\s*<LiveScoreControl/, "el control del marcador");
    assert.match(detalle, /<form className="friendly-live-score-form" hidden=\{pestana !== "marcador"\}/, "el formulario del resultado");
    assert.match(detalle, /<section className="friendly-final-result-card" hidden=\{pestana !== "marcador"\}/, "la tarjeta del resultado");
    // Vivo y replay: la transmision y el replay.
    assert.match(detalle, /aria-label="Transmision del amistoso" hidden=\{pestana !== "vivo"\}/, "el panel de transmision");
    assert.match(detalle, /<div hidden=\{pestana !== "vivo"\}>\n\s*<FriendlyReplay/, "el replay");
    // Ficha: cuando, donde, compartir, planteles y borrar.
    assert.match(detalle, /className="friendly-match-detail-console__meta" hidden=\{pestana !== "ficha"\}/, "las tarjetas de horario y cancha");
    assert.match(detalle, /className="friendly-match-detail-console__actions" hidden=\{pestana !== "ficha"\}/, "compartir y ver cancha");
    assert.match(detalle, /className="friendly-match-delete" hidden=\{pestana !== "ficha"\}/, "eliminar el amistoso");
    assert.match(detalle, /<details className="friendly-match-planteles" hidden=\{pestana !== "ficha"\}/, "los planteles");
  });

  it("la cabeza y el tablero NO estan en ninguna pestaña: se ven siempre", () => {
    /* Son la identidad del partido -quienes juegan y como va-, asi que tienen que verse en cualquier
       seccion. Si alguien los metiera en una pestaña, la ficha dejaria de decir de que partido habla. */
    assert.match(detalle, /<header className="friendly-match-detail-console__head">/, "la cabeza");
    assert.match(detalle, /<div className="friendly-match-scoreboard">/, "el tablero");
    assert.doesNotMatch(detalle, /screen-header|scoreboard[^>]*hidden=/, "el tablero no puede esconderse");
  });

  it("la pestaña inicial es fija, para no romper la hidratacion", () => {
    assert.match(
      detalle,
      /useState<"marcador" \| "vivo" \| "ficha">\("marcador"\)/,
      "el arranque tiene que ser literal: si depende de datos del navegador, el servidor y el cliente dibujan distinto"
    );
  });

  it("el CSS le da prioridad al atributo `hidden`, que es lo que hace que el cambio sirva", () => {
    /* Sin esta regla, `display: grid` de `__meta` le gana al `display: none` del atributo y los tres
       paneles se siguen viendo apilados: el rediseño no haria nada y el codigo no lo delataria. */
    assert.match(
      css,
      /\.friendly-match-detail-console \[hidden\] \{\n  display: none !important;\n\}/,
      "falta la regla que hace funcionar el `hidden`: sin ella los paneles quedan todos a la vista"
    );
    assert.match(css, /\.friendly-detail-tabs \{/, "falta el estilo de la barra de pestañas");
    assert.match(css, /\.friendly-detail-tabs button\[aria-selected="true"\] \{/, "falta el estado de la pestaña activa");
  });
});
