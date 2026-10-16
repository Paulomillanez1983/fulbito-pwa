import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

/** El codigo, sin comentarios: las aserciones miran lo que se EJECUTA, no lo que se explica. */
function codigo(fuente) {
  return fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/**
 * LA HERENCIA PRO DEL JUGADOR INVITADO (16/10/2026).
 *
 * REGLA DEL DUENO, textual: "cuando es invitado de un equipo pro, tiene que tener habilitadas las
 * funcionalidades de foto para subir, o sea, todo lo que implica, porque ya el usuario que creo el equipo
 * pago". Y el limite, en la misma frase: el jugador NO hereda poder crear otro equipo Pro gratis.
 *
 * EL DEFECTO QUE ESTO CIERRA. `hasTeamProAccess` (la funcion que decide si se puede subir la foto) leia
 * SOLO `data.entitlements`, que `lib/arena-data.ts` carga con `.eq("owner_id", <la persona>)`. El jugador
 * invitado no es dueno del beneficio, asi que veia un conjunto VACIO y la app le respondia "hace falta
 * Equipo Pro" a alguien cuyo equipo ya pago.
 *
 * QUE MIRA ESTA PRUEBA, y que NO. Mira la FUENTE: que la pantalla lea la fuente unica y no los beneficios
 * propios; que los datos consuman la funcion de la base y SUMEN la herencia; que esa lectura este
 * protegida -un fallo no puede tumbar la app-; y que el camino de union no ESCRIBA nada en
 * `account_entitlements`. NO prueba comportamiento en el telefono: eso necesita la captura.
 */
describe("la herencia pro del jugador invitado", () => {
  const acciones = read("components/arena-actions.tsx");
  const codigoAcciones = codigo(acciones);
  const datos = read("lib/arena-data.ts");
  const codigoDatos = codigo(datos);
  const migracion = read("supabase/migrations/20261016150000_cupos_reales_y_herencia_pro_del_jugador.sql");

  it("la pantalla lee la fuente unica y NO los beneficios propios", () => {
    const cuerpo = codigoAcciones.match(/function hasTeamProAccess\(teamId: string\) \{[\s\S]*?\n  \}/);
    assert.ok(cuerpo, "no se encontro `hasTeamProAccess`: si se renombro, esta prueba tiene que seguirla");
    assert.match(
      cuerpo[0],
      /data\.equiposConPro/,
      "hasTeamProAccess dejo de leer la fuente unica: el jugador invitado volveria a ver su equipo sin Pro"
    );
    assert.doesNotMatch(
      cuerpo[0],
      /data\.entitlements/,
      "hasTeamProAccess volvio a mirar los beneficios propios: esos son SOLO del dueno, y el jugador invitado no los tiene"
    );
  });

  it("los datos consumen la funcion de la base, y la llaman SIN argumentos", () => {
    assert.match(
      codigoDatos,
      /\.rpc\("equipos_con_pro_del_usuario"\)/,
      "desaparecio la llamada a `equipos_con_pro_del_usuario`: sin ella el jugador invitado no hereda nada"
    );
    /* Sin argumentos a proposito: la funcion resuelve la persona con `auth.uid()`, no recibe ids del cliente. */
    assert.doesNotMatch(
      codigoDatos,
      /\.rpc\("equipos_con_pro_del_usuario",/,
      "la funcion de la base recibe la identidad del cliente: se podria pedir el Pro de cualquier equipo"
    );
  });

  it("la lectura esta protegida: un fallo degrada, no tumba la app", () => {
    /*
     * Si la funcion todavia no existe en la base (la migracion no corrio) o si la lectura falla, la pagina
     * tiene que renderizar EXACTAMENTE como hoy. Por eso se atrapan las DOS formas de fallar: el error de
     * la respuesta y el rechazo de la promesa.
     */
    assert.match(
      codigoDatos,
      /\.rpc\("equipos_con_pro_del_usuario"\)[\s\S]{0,300}catch/,
      "la llamada no atrapa el rechazo: un fallo de red tumbaria la carga entera"
    );
    assert.match(
      codigoDatos,
      /error \? \[\]/,
      "un error de la respuesta no se convierte en lista vacia: no habria degradacion"
    );
    assert.match(
      codigoDatos,
      /Promise\.resolve\(\[\] as string\[\]\)/,
      "el caso sin sesion tiene que dar lista vacia, igual que antes de la migracion"
    );
  });

  it("los datos usan la fuente unica y SUMAN la herencia", () => {
    assert.match(
      codigoDatos,
      /import \{ equiposConProActivo, esBeneficioDeEquipoVigente \} from "@\/lib\/beneficios-de-equipo";/,
      "los datos dejan de usar la regla compartida y vuelven a tener su propia copia"
    );
    assert.match(
      codigoDatos,
      /const equiposConPro = equiposConProActivo\(entitlements, esBeneficioDeEquipoVigente\);/,
      "el calculo de equipos PRO se separo de la fuente unica"
    );
    assert.match(
      codigoDatos,
      /equiposConPro\.add\(equipoHeredado\)/,
      "no se suma la herencia: el jugador invitado seguiria sin ver el escudo ni las fotos del plantel"
    );
  });

  it("el camino de union NO escribe nada en account_entitlements", () => {
    /*
     * El jugador hereda MIRAR Y SUBIR, no crear. Nada de esto puede otorgarle una fila propia: si lo
     * hiciera, tendria el beneficio y podria crear otro equipo Pro gratis. La puerta solo LEE.
     */
    assert.doesNotMatch(
      codigoDatos,
      /account_entitlements[\s\S]{0,80}\.insert/,
      "los datos escriben en account_entitlements: un jugador podria quedar con Pro propio y crear otro equipo"
    );
    assert.doesNotMatch(
      codigoAcciones,
      /account_entitlements[\s\S]{0,80}\.insert/,
      "la pantalla escribe en account_entitlements: el beneficio se otorgaria desde el navegador"
    );

    const cuerpoFuncion = migracion.match(
      /create or replace function public\.equipos_con_pro_del_usuario\(\)[\s\S]*?\$\$;/
    );
    assert.ok(cuerpoFuncion, "no se encontro la funcion de la base: sin ella la herencia no existe");
    assert.match(cuerpoFuncion[0], /security definer/, "sin `security definer` el jugador raso no podria leer nada");
    assert.doesNotMatch(
      cuerpoFuncion[0],
      /\b(insert|update|delete)\b/i,
      "la funcion de la base escribe: tiene que solo LEER identificadores de equipo"
    );
  });

  it("la puerta esta otorgada a las sesiones, no al publico", () => {
    assert.match(
      migracion,
      /grant execute on function public\.equipos_con_pro_del_usuario\(\) to authenticated;/,
      "sin el otorgamiento explicito la funcion no se puede ejecutar y la herencia queda muerta"
    );
  });
});
