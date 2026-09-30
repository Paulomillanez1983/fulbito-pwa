import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8");

const cuadro = leer("components/draw-machine-canvas.tsx");
const fixtures = leer("lib/fixtures.ts");

/**
 * EL CIERRE DEL SORTEO: EL FIXTURE Y EL SALUDO A LOS EQUIPOS.
 *
 * Cuando cae la ultima bolilla, el cuadro se da vuelta y muestra el fixture entero -las cuatro zonas,
 * sus equipos y las fechas de cada una- y se despide deseandole suerte a todos. Antes el sorteo
 * terminaba con una lista de zonas: lindo, pero el equipo que acababa de salir sorteado todavia no
 * sabia cuando juega ni contra quien.
 *
 * Lo que estas pruebas cuidan es la parte dificil, que no es el dibujo: es CUANDO se enciende. El
 * tablero puede estar lleno por dos motivos opuestos -porque el sorteo acaba de terminar, o porque el
 * torneo ya venia sorteado- y confundirlos dejaria un cartel de cierre tapando el tablero para
 * siempre.
 */
describe("el cierre del sorteo en el aire", () => {
  it("solo se enciende si el sorteo termino EN ESTA pantalla", () => {
    // La ultima bolilla: cuando el indice que salio es el ultimo de los que habia que sacar.
    assert.match(cuadro, /actual\.index >= actual\.total - 1/);
    assert.match(cuadro, /vioLaUltimaBolillaRef\.current = true;/);
    // Y el tablero tiene que estar completo de verdad: ninguna columna con lugares vacios.
    assert.match(cuadro, /columna\.equipos\.every\(\(equipo\) => !SIN_EQUIPO\.test\(equipo\.shortName\)\)/);
    // No se enciende mientras la maquina gira, ni dos veces.
    assert.match(cuadro, /vioLaUltimaBolillaRef\.current && tableroCompleto && !girandoRef\.current && cierreDesdeRef\.current === 0/);
    // Y se dibuja una vez y se va: si no, el cartel taparia el tablero para siempre.
    assert.match(cuadro, /desdeElCierre >= 0 && desdeElCierre < CIERRE_MS/);
  });

  it("las fechas que salen al aire son las mismas que se juegan, no una copia", () => {
    /*
     * El cuadro no puede recalcular la rotacion: llama a la misma funcion que el fixture de la base.
     * Una segunda implementacion haria que el fixture del canal y el del sistema fueran distintos.
     */
    assert.match(cuadro, /const fechas = fechasTodosContraTodos\(/);
    assert.match(cuadro, /import \{ fechasTodosContraTodos \} from "@\/lib\/fixtures";/);
    // Y esa funcion es una sola: por dentro usa la rotacion que ya existia.
    assert.match(fixtures, /export function fechasTodosContraTodos\(nombres: string\[\]\)/);
    assert.match(fixtures, /return roundRobinPairs\(fichas\)\.map\(/);
  });

  it("cierra con el fixture y con el saludo, en ese orden y a pantalla completa", () => {
    assert.match(cuadro, /EL FIXTURE/);
    assert.match(cuadro, /¡QUE EMPIECE EL TORNEO!/);
    assert.match(cuadro, /Suerte a todos los equipos\./);
    // El cierre tapa todo: es una placa, no un cartelito encima del tablero.
    assert.match(cuadro, /lienzo\.fillRect\(0, 0, ancho, alto\);\s*\n\s*const luzDelCierre/);
    // Y entra y sale con fundido: al canal no le puede llegar un corte seco.
    assert.match(cuadro, /lienzo\.globalAlpha = Math\.min\(1, desdeElCierre \/ 600\) \* Math\.min\(1, \(CIERRE_MS - desdeElCierre\) \/ 900\)/);
  });

  it("el sorteo OFICIAL tambien hace salir las bolillas", () => {
    /*
     * EL ERROR QUE ESTAS PRUEBAS EXISTEN PARA QUE NO VUELVA.
     *
     * `setCurrentReveal` es la unica linea que hace salir una bolilla del bolillero. Estaba escrita
     * adentro del camino de la DEMO, y el camino oficial -el que se transmite y el que se guarda- no
     * la llamaba nunca: el sorteo se guardaba bien y el publico miraba una maquina quieta diciendo
     * "SIN EXTRAER" para siempre.
     *
     * Ahora la animacion es una sola, en `lib/sorteo-en-vivo`, y la usan los dos caminos. Lo que se
     * fija aca es que el oficial la use de verdad.
     */
    const pantalla = leer("components/arena-experience.tsx");
    const reproductor = leer("lib/sorteo-en-vivo.ts");

    // El camino oficial reproduce el sorteo guardado.
    assert.match(pantalla, /const duracionDelSorteo = reproducirSorteoGuardado\(\{/);
    assert.match(pantalla, /guardado: result\.draw,/);
    assert.match(pantalla, /import \{ reproducirSorteo, reproducirSorteoGuardado \} from "@\/lib\/sorteo-en-vivo";/);

    // Y las dos caminos escriben la extraccion por el MISMO lugar.
    assert.match(pantalla, /setExtraccion: setCurrentReveal,/);
    assert.match(reproductor, /escenario\.setExtraccion\(\{ team: equipo, destination: destino, index: indice \+ 1, total \}\);/);

    // La recarga del fixture ya no puede cortar el show: espera a que termine, y transmitiendo no pasa.
    assert.match(pantalla, /if \(!alAire\) window\.setTimeout\(\(\) => window\.location\.reload\(\), \(duracionDelSorteo \+ 34\) \* 1000\);/);
    assert.ok(
      !/window\.setTimeout\(\(\) => window\.location\.reload\(\), 1200\)/.test(pantalla),
      "volvio la recarga a los 1,2 segundos, que corta el sorteo apenas empieza"
    );
  });

  it("no le agrega peso a la pantalla que tiene el tope", () => {
    /*
     * El cierre vive en el cuadro, que es el que se transmite, y no en `arena-experience`: ese archivo
     * tiene un tope de tamano que tiene que seguir bajando, y meterle una escena mas lo haria subir.
     * Ademas, aca es donde tiene que estar: el canal muestra el cuadro, no la pantalla.
     */
    assert.ok(
      statSync(join(root, "components/arena-experience.tsx")).size < 270000,
      "la pantalla se paso del tope de 270.000 bytes"
    );
  });
});
