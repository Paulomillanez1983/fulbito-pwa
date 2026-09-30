import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

/**
 * Reglas del plan Equipo Pro que dependen de que el plan este VIVO.
 *
 *  1. Cuando el plan vence, el escudo y las fotos dejan de mostrarse pero NO se borran: al reactivar
 *     el plan vuelven a verse solos, sin que nadie los suba otra vez. Es la promesa del modelo de
 *     negocio ("las fotos quedan guardadas en el perfil pero no se ven").
 *  2. El escudo tenia un bloqueo duro a los 3 cambios del mes que podia dejar al club sin poder
 *     corregirlo hasta el mes siguiente, sin ninguna salida: el conteo vive en una tabla que por
 *     politica de la base nadie puede borrar.
 */
const arenaData = read("lib/arena-data.ts");
const acciones = read("components/arena-actions.tsx");

describe("Equipo Pro: el vencimiento oculta, no borra", () => {
  it("el filtro vive en la capa de datos, no en cada pantalla", () => {
    // Un solo lugar decide y todas las vistas respetan lo mismo. Si viviera en la presentacion habria
    // que acordarse en cada vista nueva, y el dia que se olvide una el club vencido seguiria lucrando.
    assert.match(arenaData, /equiposVisibles/);
    assert.match(arenaData, /jugadoresVisibles/);
    assert.match(arenaData, /teams: equiposVisibles,/);
    assert.match(arenaData, /players: jugadoresVisibles,/);
  });

  it("respeta la fecha de vencimiento, no solo la existencia del plan", () => {
    assert.match(arenaData, /item\.plan_code === "team_pro" && item\.target_type === "team" && item\.target_id/);
    assert.match(arenaData, /!item\.expires_at \|\| new Date\(item\.expires_at\)\.getTime\(\) > Date\.now\(\)/);
  });

  it("oculta el escudo y las TRES fotos del jugador", () => {
    // El escudo que dibuja Fulbito (los generados) no es una foto del club: ese si se ve sin plan.
    assert.match(
      arenaData,
      /esEscudoGenerado\(equipo\.badge_url\)/,
      "el escudo generado por Fulbito tiene que verse aunque el equipo no tenga Equipo Pro"
    );

    for (const campo of ["photo_url", "avatar_url", "card_photo_url", "badge_url", "badge_icon_url", "badge_card_url"]) {
      assert.match(arenaData, new RegExp(`${campo}: null`), `no se oculta ${campo}`);
    }
  });

  it("no borra los archivos: solo deja de mostrarlos", () => {
    // Si borrara, reactivar el plan obligaria a subir todo de nuevo y el usuario perdería sus fotos.
    const filtro = arenaData.slice(arenaData.indexOf("Filtro de vencimiento de Equipo Pro"));
    const hastaElReturn = filtro.slice(0, filtro.indexOf("return {"));
    assert.doesNotMatch(hastaElReturn, /\.remove\(|\.delete\(|method: "DELETE"/);
    assert.match(arenaData, /sin borrar nada/);
  });
});

describe("escudo del club: el dueño no queda trabado", () => {
  it("el limite de 3 del mes no lo alcanza", () => {
    assert.match(acciones, /const esDuenoDelClub = team\.owner_id === userId;/);
    assert.match(acciones, /if \(\(count \?\? 0\) >= 3 && !esDuenoDelClub\) \{/);
  });

  it("explica por que, para que nadie lo saque sin entender", () => {
    assert.match(acciones, /tabla que por politica de la base NADIE puede borrar/);
  });
});
