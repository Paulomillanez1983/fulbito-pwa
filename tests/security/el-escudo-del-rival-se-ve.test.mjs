import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const raiz = process.cwd();
const leer = (ruta) => readFileSync(join(raiz, ruta), "utf8");

const DATOS = leer("lib/arena-data.ts");
const MIGRACION = leer("supabase/migrations/20261028120000_equipos_con_pro_visibles.sql");

/*
  EL QUE PAGA TIENE QUE VERSE — DEL LADO DEL RIVAL TAMBIÉN (28/10/2026).

  ===========================================================================
  LO QUE SE VIO
  ===========================================================================
  "Pechera legendaria" tiene `team_pro` vigente hasta el 21/10/2027, pagado por la cuenta de Millanez
  Maximo. Al abrir ese equipo desde OTRA cuenta, el escudo salía genérico y las cartas mostraban
  iniciales aunque el jugador tenía la foto cargada.

  ===========================================================================
  POR QUÉ
  ===========================================================================
  `arena-data` armaba `equiposConPro` con los beneficios que la persona PODÍA LEER. La política de
  `account_entitlements` solo deja leer los propios, los de un equipo que uno maneja, o todos si sos
  admin. El beneficio de Pechera lo pagó otra cuenta: invisible. El equipo parecía "sin plan" y se le
  borraban escudo y fotos.

  O sea: el que pagaba dejaba de verse justo donde quería verse —del lado del rival— y la pantalla
  parecía rota.

  ===========================================================================
  LO QUE ESTE TEST FIJA
  ===========================================================================
  1. Existe una función que responde "qué equipos tienen Equipo Pro vigente" sin exponer pagos.
  2. Es `security definer` (tiene que poder leer beneficios ajenos) y devuelve SOLO ids.
  3. `arena-data` la consulta y suma esos equipos al conjunto que decide mostrar escudo y fotos.
  4. Si la función no existe o falla, la app sigue como antes: lista vacía, sin tumbar la página.
  5. `equipos_con_pro_del_usuario` NO se toca: esa responde otra pregunta (qué puedo hacer YO).
 */

describe("la función que dice qué equipos son Pro para cualquiera", () => {
  it("existe y devuelve solo identificadores", () => {
    assert.match(MIGRACION, /create or replace function public\.equipos_con_pro_visibles\(\)/);
    assert.match(MIGRACION, /returns setof uuid/);
  });

  it("es security definer, porque tiene que leer beneficios ajenos", () => {
    assert.match(MIGRACION, /security definer/);
    assert.match(MIGRACION, /set search_path to ''/);
  });

  it("filtra por plan, destino equipo y vigencia", () => {
    assert.match(MIGRACION, /ae\.target_type::text = 'team'/);
    assert.match(MIGRACION, /ae\.plan_code::text = 'team_pro'/);
    assert.match(MIGRACION, /ae\.expires_at is null or ae\.expires_at > now\(\)/);
  });

  it("la pueden llamar con y sin sesión, y no se puede llamar de más", () => {
    assert.match(MIGRACION, /revoke all on function public\.equipos_con_pro_visibles\(\) from public;/);
    assert.match(MIGRACION, /grant execute on function public\.equipos_con_pro_visibles\(\) to authenticated, anon;/);
  });
});

describe("arena-data la usa para decidir qué se ve", () => {
  it("la consulta en el mismo Promise.all de la página", () => {
    assert.match(DATOS, /supabase\.rpc\("equipos_con_pro_visibles"\)/);
    assert.match(DATOS, /equiposProVisibles\] = await Promise\.all\(\[/);
  });

  it("suma esos equipos al conjunto que muestra escudo y fotos", () => {
    assert.match(DATOS, /for \(const equipoVisible of equiposProVisibles\) equiposConPro\.add\(equipoVisible\);/);
  });

  it("si falla, no tumba la página: queda la lista vacía", () => {
    const bloque = DATOS.slice(DATOS.indexOf('supabase.rpc("equipos_con_pro_visibles")') - 200, DATOS.indexOf('supabase.rpc("equipos_con_pro_visibles")') + 300);
    assert.match(bloque, /return error \? \[\] :/, "no degrada con error de la función");
    assert.match(bloque, /catch \{/, "no atrapa la falla de red");
  });

  it("no reemplaza la función de los beneficios propios", () => {
    /* Son dos preguntas distintas: "qué puedo hacer yo" y "qué se ve de cualquiera". Si alguien borra
       una para dejar solo la otra, se rompe la mitad del producto. */
    assert.match(DATOS, /equipos_con_pro_del_usuario/);
  });
});
