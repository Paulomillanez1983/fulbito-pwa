import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const arenaActions = readFileSync(join(root, "components/arena-actions.tsx"), "utf8").replace(/\r\n/g, "\n");

/**
 * CADA FICHA TIENE DUENO.
 *
 * El alta de un jugador tiene dos caminos y hay que poder distinguirlos:
 *
 *   - El jugador carga SU PROPIA ficha  -> `profile_id: userId`   (la ficha queda atada a una cuenta)
 *   - El dueno carga la ficha DE OTRO   -> `profile_id: null`     (ficha sin dueno)
 *
 * La marca que los separa es un input oculto `selfRegister`. `createPlayer` lo lee y decide con el.
 *
 * POR QUE ESTA PRUEBA EXISTE
 *
 * Esa linea se perdio una vez. El 28/9, al reformatear ese bloque, se borro
 * `<input name="selfRegister" type="hidden" value="1" />` sin que ninguna prueba lo notara: el
 * formulario seguia dibujandose, el typecheck pasaba y las 896 pruebas pasaban. El efecto era
 * silencioso y grave — la marca no llegaba NUNCA, asi que el camino "mi ficha" quedaba muerto y TODO
 * se guardaba como si el dueno cargara a otro. En la app se veia, pero en el codigo no se notaba.
 *
 * Esta prueba fija las tres piezas que tienen que estar juntas. Si alguien vuelve a borrar la marca,
 * o la mueve fuera del modo correcto, o cambia la lectura, falla aca y no en la pantalla.
 */
describe("El alta de un jugador distingue su propia ficha de la de otro", () => {
  it("el formulario manda la marca de ficha propia", () => {
    assert.match(
      arenaActions,
      /name="selfRegister"/,
      "desaparecio la marca `selfRegister`: sin ella el alta no puede saber si es tu ficha o la de otro"
    );
  });

  it("la marca va SOLO en el modo de ficha propia", () => {
    assert.match(
      arenaActions,
      /selfPlayerMode \? <input name="selfRegister" type="hidden" value="1" \/> : null/,
      "la marca tiene que ir condicionada a `selfPlayerMode`; si va siempre, el dueno cargando a otro tambien quedaria atado a su cuenta"
    );
  });

  it("el alta lee la marca", () => {
    assert.match(
      arenaActions,
      /formData\.get\("selfRegister"\)/,
      "createPlayer dejo de leer la marca: el camino de la ficha propia no puede activarse"
    );
  });

  it("y ata la ficha a la cuenta solo cuando la marca esta", () => {
    assert.match(
      arenaActions,
      /profile_id: selfRegister \? userId : null/,
      "cambio la regla que decide si la ficha tiene dueno: revisar que sigue siendo `userId` solo en el alta propia"
    );
  });
});
