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
  EL RESULTADO SE PUEDE CORREGIR; EL REGISTRO DEL VIVO, NO.

  ===========================================================================
  EL RECLAMO DEL DUEÑO
  ===========================================================================
  Dijo dos cosas, en dos momentos distintos:

    "no se pueden cambiar los resultados, entonces me parece que esta al pedo"
    "despues tenes el fixture del torneo, un partido bajo el otro. Eso tenemos que mejorarlo"

  ===========================================================================
  1. LOS BOTONES QUE NO SE PODIAN TOCAR
  ===========================================================================
  MEDIDO EN EL TELEFONO EL 07/10/2026, en el amistoso BN15 3-0 CRK ya terminado: el bloque "MARCADOR EN
  VIVO" media 206 px y dibujaba los botones + y - con el mismo aspecto que cuando funcionan, mientras el
  texto de al lado avisaba "el marcador en vivo no se edita". Un control que parece tocable y no lo es es
  una mentira de la interfaz, no una simplificacion.

  ===========================================================================
  2. LA CAUSA DE "NO SE PUEDEN CAMBIAR LOS RESULTADOS"
  ===========================================================================
  Era UNA SOLA CLÁUSULA DE MAS. Las dos banderas del formulario del amistoso eran:

      const liveEnabled  = hasRival && !isFinal && broadcastEnabled;
      const finalEnabled = hasRival && !isFinal && resultEnabled(match, now);

  El `!isFinal` en `finalEnabled` quiere decir que APENAS el partido pasa a final, la app inhabilita el
  mismo formulario que lo acaba de guardar. Quedaba un resultado publicado y sin forma de arreglarlo: la
  unica salida era borrar el amistoso entero.

  ===========================================================================
  3. POR QUE SACAR ESO NO ROMPE NADA (esto es lo que mas importa)
  ===========================================================================
  Son DOS DATOS DISTINTOS que se dibujaban en el mismo lugar:

    - El MARCADOR EN VIVO es el REGISTRO de lo que paso durante la transmision. Alimenta el overlay y los
      clips de repeticion. Si se reescribe, el video que ya salio al aire diria una cosa y la app otra.
      Un registro no se reescribe. `liveEnabled` SIGUE exigiendo `!isFinal`, y esta prueba lo fija.
    - El RESULTADO es un dato del partido. Un amistoso NO TIENE ARBITRO: lo cargan los capitanes, y si se
      equivocan tienen que poder corregirlo.

  Y el freno que queda -`resultEnabled`, o sea "el partido tiene horario y ese horario ya paso"- es
  exactamente el momento en que el resultado se puede cargar. Ni antes ni nunca: cuando corresponde.

  NO SE AGREGO UN FORMULARIO NUEVO: se reusa el que ya existia, porque dos formularios para el mismo dato
  es como se desincronizan dos pantallas.
*/

describe("el resultado se puede corregir", () => {
  const detalle = read("components/friendly-match-detail.tsx");

  it("LA CAUSA: `finalEnabled` ya no exige que el partido NO sea final", () => {
    assert.match(
      detalle,
      /const finalEnabled = hasRival && resultEnabled\(match, now\);/,
      "si vuelve el `!isFinal`, vuelve el resultado que no se puede arreglar"
    );
    assert.doesNotMatch(
      detalle,
      /const finalEnabled = hasRival && !isFinal/,
      "el `!isFinal` en finalEnabled es exactamente el defecto que se arreglo"
    );
  });

  it("PERO EL REGISTRO DEL VIVO SIGUE BLOQUEADO: `liveEnabled` conserva el `!isFinal`", () => {
    /* Esta es la mitad que NO se puede aflojar: el marcador en vivo alimenta el overlay y las repeteciones
       y un registro no se reescribe. Si alguien saca esto, el arreglo se convierte en un desastre. */
    assert.match(
      detalle,
      /const liveEnabled = hasRival && !isFinal && broadcastEnabled;/,
      "el marcador en vivo de un partido cerrado NO se toca"
    );
  });

  it("el formulario que ya existia es el que corrige: no se agrego uno nuevo", () => {
    assert.match(detalle, /\(!isFinal \|\| corrigiendo\) \? \(/, "el porton que reabre el formulario");
    /* Una sola `<form className="friendly-live-score-form">` en todo el archivo. */
    assert.equal(
      (detalle.match(/<form className="friendly-live-score-form"/g) ?? []).length,
      1,
      "tiene que haber UN solo formulario de resultado: dos es como se desincronizan dos pantallas"
    );
  });

  it("la tarjeta del resultado publicado ofrece corregirlo", () => {
    assert.match(detalle, /className="friendly-final-result-card__corregir"/, "falta el boton de corregir");
    assert.match(detalle, /onClick=\{\(\) => setCorrigiendo\(true\)\}/, "y tiene que poder abrir el formulario");
    /* Y solo para quien maneja el partido: un espectador no corrige un resultado. */
    assert.match(detalle, /\{canManage && finalEnabled \? \(/, "corregir es de quien maneja el partido");
  });

  it("con el partido cerrado NO se dibuja el boton de 'actualizar en vivo'", () => {
    /* Es el mismo criterio que el control del marcador: un boton que no puede funcionar no se dibuja. */
    assert.match(detalle, /\{isFinal \? null : \(\n\s*<button disabled=\{pending \|\| !liveEnabled\} name="intent" type="submit" value="live">/, "el boton en vivo no se dibuja con el partido cerrado");
    assert.match(detalle, /name="intent" type="submit" value="final">\n\s*\{isFinal \? "Guardar la correccion" : "Guardar resultado final"\}/, "y el de guardar dice que esta corrigiendo");
  });
});

describe("el guardado no puede mentir sobre si guardo", () => {
  const detalle = read("components/friendly-match-detail.tsx");

  /*
    ESTO SALIO DE AUDITAR LAS POLITICAS DE LA BASE, NO DE MIRAR EL CODIGO.

    Las politicas de `friendly_matches` se revisaron en Supabase el 07/10/2026. La unica politica de UPDATE
    deja escribir solo si sos admin, el creador del amistoso, o el dueno de alguno de los dos equipos. Y el
    detalle que cambia todo: para cualquier OTRO usuario autenticado, la escritura afecta CERO filas y
    PostgREST responde EXITO, no un error.

    El codigo guardaba asi:

        const { error } = await supabase.from("friendly_matches").update(payload).eq("id", match.id);
        if (error) throw error;
        setMessage("Resultado final guardado.");

    `error` venia null tanto si guardaba como si no, asi que la pantalla afirmaba "Resultado final
    guardado", recargaba, y el marcador seguia igual. Mentir sobre un guardado es PEOR que fallar: el error
    se ve, la mentira no.
  */

  it("el guardado pide la fila de vuelta con `.select`, que es lo unico que distingue guardar de creerlo", () => {
    assert.match(
      detalle,
      /\.update\(payload\)\n\s*\.eq\("id", match\.id\)\n\s*\.select\("id"\);/,
      "sin `.select` no hay forma de saber si se escribio una fila"
    );
    assert.doesNotMatch(
      detalle,
      /const \{ error \} = await supabase\.from\("friendly_matches"\)\.update\(payload\)\.eq\("id", match\.id\);/,
      "guardar sin mirar la respuesta era el defecto"
    );
  });

  it("si no se escribio ninguna fila, lo dice y NO recarga", () => {
    assert.match(detalle, /if \(!guardadas \|\| guardadas\.length === 0\) \{/, "tiene que detectar el caso de cero filas");
    assert.match(
      detalle,
      /No se guardo\. Solo puede cargar el resultado quien organiza el amistoso o es dueno de uno de los equipos\./,
      "y decir el motivo real, no un 'error inesperado'"
    );
    /* El `return` es lo que evita la recarga: sin el, la pantalla volveria con el marcador viejo y la
       persona creeria que el problema es de la pantalla, no de sus permisos. */
    assert.match(
      detalle,
      /setMessage\("No se guardo\. Solo puede cargar el resultado[\s\S]{0,80}?\);\n\s*return;/,
      "y cortar antes de la recarga"
    );
  });

  it("el mensaje de exito sigue estando para cuando SI guardo", () => {
    assert.match(detalle, /setMessage\(intent === "final" \? "Resultado final guardado\."/, "el exito no se perdio");
  });
});

describe("el control del marcador no dibuja botones muertos", () => {
  const control = read("components/live-score-control.tsx");

  it("un partido con el resultado ya cerrado no dibuja el bloque", () => {
    assert.match(
      control,
      /const registroCerrado = Boolean\(resultLockedAt\) \|\| status === "final";/,
      "el bloque tiene que reconocer el cierre definitivo"
    );
    assert.match(control, /if \(registroCerrado\) return null;/, "y apagarse entero");
  });

  it("los botones de mas y menos solo existen con la ventana abierta", () => {
    assert.match(
      control,
      /\{windowState\.open \? \(\n\s*<div className="live-score-control__buttons">/,
      "los botones tienen que depender de la ventana"
    );
    /* Y ya no pueden quedar apagados por la ventana: o estan y funcionan, o no estan. */
    assert.doesNotMatch(
      control,
      /disabled=\{busy \|\| !windowState\.open\}/,
      "un boton dibujado y apagado por la ventana es el defecto que se saco"
    );
  });

  it("NO SE PERDIO LA CAPACIDAD DE CARGAR: el toque sigue guardando", () => {
    /* El unico camino que escribe. Tiene que seguir, con su guarda y su endpoint. */
    assert.match(control, /async function touch\(slot: "home" \| "away", delta: 1 \| -1\) \{/, "falta la funcion que carga el gol");
    assert.match(control, /if \(busy \|\| !windowState\.open\) return;/, "y su guarda de ventana");
    assert.match(control, /await fetch\("\/api\/live\/score"/, "y el endpoint que lo guarda");
  });

  it("los otros cierres SI siguen informando: solo se apaga el definitivo", () => {
    /* "Se habilita 45 minutos antes" y "la ventana ya cerro" le dicen al que maneja cuando va a poder
       cargar. Eso no es ruido: es lo unico util que queda. Lo que se apaga es el cierre definitivo. */
    const lib = read("lib/live-score.ts");
    assert.match(lib, /La carga en vivo se habilita 45 minutos antes del horario\./, "el aviso de 'todavia no'");
    assert.match(lib, /La ventana del partido ya cerro: el marcador en vivo queda bloqueado\./, "y el de 'ya paso'");
  });
});
