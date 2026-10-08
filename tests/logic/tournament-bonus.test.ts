/*
 * Pruebas de la puerta unica del beneficio de torneos.
 *
 * Se prueban las DOS cosas que el dueño pidio, y en el orden en que las pidio: que los cinco
 * beneficiados (escuela, federacion, cancha, profes, club) queden habilitados, y que los EQUIPOS no.
 * El caso del club con categorias es el que mas importa: Peñarol es UNA institucion con U13, U14, U15
 * y U16 colgando, y el club no puede terminar pagando cuatro torneos ni bonificando por equipo.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
/* La extension va escrita: estas pruebas corren con `--experimental-strip-types`, que no resuelve
   modulos sin extension. Es la misma forma que usan las otras pruebas de `tests/logic`. */
import {
  analizarBeneficiosDeTorneo,
  bonificaCrearTorneo,
  esRolQueNoPaga,
  esTorneoBonificado,
  requierePagoParaTorneo,
  type BeneficioParaTorneo
} from "../../lib/tournament-bonus.ts";

/* Todos los beneficios de estas pruebas se consideran vigentes salvo que la prueba diga lo contrario. */
const vigente = () => true;

const cancha: BeneficioParaTorneo = { plan_code: "featured_venue", target_type: "venue" };
const profesor: BeneficioParaTorneo = { plan_code: "professor_pro", target_type: "professor" };
const equipo: BeneficioParaTorneo = { plan_code: "team_pro", target_type: "team" };

describe("quien puede crear un torneo sin pagar", () => {
  it("la cancha bonifica, y se informa como cancha", () => {
    const veredicto = analizarBeneficiosDeTorneo([cancha], vigente);
    assert.equal(veredicto.puedeCrearSinPagar, true);
    assert.equal(veredicto.motivo, "cancha");
  });

  it("el profesor bonifica", () => {
    const veredicto = analizarBeneficiosDeTorneo([profesor], vigente);
    assert.equal(veredicto.puedeCrearSinPagar, true);
    assert.equal(veredicto.motivo, "professor");
  });

  it("una institucion con plan activo bonifica, aunque no se sepa si es club, escuela o federacion", () => {
    /* Hoy las tres son filas de `professors`, y la base manda el plan sin un tipo que las distinga.
       Verificado en la migracion 20260929150000: la institucion es `teams.organization_id`. */
    const institucion: BeneficioParaTorneo = { plan_code: "professor_pro", target_type: null };
    const veredicto = analizarBeneficiosDeTorneo([institucion], vigente);
    assert.equal(veredicto.puedeCrearSinPagar, true);
    assert.equal(veredicto.motivo, "institucion");
  });

  it("EL EQUIPO NO BONIFICA, ni solo ni con otros planes pagos", () => {
    const soloEquipo = analizarBeneficiosDeTorneo([equipo], vigente);
    assert.equal(soloEquipo.puedeCrearSinPagar, false, "un equipo es un plantel, no una institucion");
    assert.equal(soloEquipo.soloTienePlanDeEquipo, true, "se informa el antecedente para poder depurar un error de datos");
    assert.equal(requierePagoParaTorneo([equipo], vigente), true, "un club con cuatro categorias no se beneficia por tenerlas");

    /* Y tampoco si convive con los planes pagos: ninguno de ellos bonifica por si mismo. */
    const conPagos: BeneficioParaTorneo[] = [equipo, { plan_code: "tournament_pro" }, { plan_code: "sponsor" }];
    assert.equal(analizarBeneficiosDeTorneo(conPagos, vigente).puedeCrearSinPagar, false);
  });

  it("sin beneficios, se paga", () => {
    const veredicto = analizarBeneficiosDeTorneo([], vigente);
    assert.equal(veredicto.puedeCrearSinPagar, false);
    assert.equal(veredicto.motivo, null);
    assert.equal(veredicto.soloTienePlanDeEquipo, false);
  });

  it("un beneficio vencido no cuenta", () => {
    const veredicto = analizarBeneficiosDeTorneo([cancha], () => false);
    assert.equal(veredicto.puedeCrearSinPagar, false, "si no rige hoy, no bonifica");
  });

  it("el club que ademas tiene equipos se beneficia UNA vez, por la institucion", () => {
    /* El caso Peñarol: una institucion y cuatro equipos. El club no aparece cuatro veces. */
    const clubConCategorias: BeneficioParaTorneo[] = [
      { plan_code: "professor_pro", target_type: "professor" },
      equipo,
      equipo,
      equipo
    ];
    const veredicto = analizarBeneficiosDeTorneo(clubConCategorias, vigente);
    assert.equal(veredicto.puedeCrearSinPagar, true);
    assert.equal(veredicto.motivo, "professor", "el motivo es la institucion, no los equipos");
  });

  it("un torneo con admin_grant queda bonificado: es la via de una escuela, un club o una federacion", () => {
    /*
      Al dueño no se le vende un plan: se le OTORGA el beneficio. Ese es el origen `admin_grant`, y era
      el que faltaba: el hub lo reconocia -por eso su pantalla decia "NUEVO TORNEO BENEFICIADO"- y el
      formulario no, -por eso mostraba la modalidad de pago en la misma pantalla-. Las dos cosas juntas
      eran la contradiccion que reporto.
    */
    assert.equal(esTorneoBonificado({ commercial_origin: "admin_grant", commercial_status: "active" }), true);
    assert.equal(esTorneoBonificado({ commercial_origin: "venue_pro_included", commercial_status: "active" }), true);
    assert.equal(esTorneoBonificado({ commercial_origin: "professor_pro_included", commercial_status: "active" }), true);
  });

  it("un torneo pago, uno vencido o uno sin origen NO quedan bonificados", () => {
    assert.equal(esTorneoBonificado({ commercial_origin: "paid_tournament_pro", commercial_status: "active" }), false);
    assert.equal(esTorneoBonificado({ commercial_origin: "admin_grant", commercial_status: "expired" }), false, "el beneficio tiene que seguir activo");
    assert.equal(esTorneoBonificado({}), false);
  });

  it("el dueño y el administrador no se pagan a si mismos", () => {
    /* Decidido sobre un hecho: la cuenta con la que se prueba la app es la del dueño, que es el
       administrador. Cobrarle por crear su propio torneo no es un caso borde. */
    assert.equal(esRolQueNoPaga("admin"), true);
    assert.equal(esRolQueNoPaga("owner"), true);
    assert.equal(esRolQueNoPaga("captain"), false);
    assert.equal(esRolQueNoPaga(null), false);
    assert.equal(
      bonificaCrearTorneo({ esAdmin: true, tieneCanchaPro: false, tieneInstitucionPro: false }),
      true,
      "el dueño no paga por crear su propio torneo, aunque no tenga ningun plan"
    );
  });

  it("la via corta -la que usa el formulario- decide igual que la via larga", () => {
    /* Las dos puertas tienen que decir lo mismo, y por eso las dos pasan por la misma decision. */
    assert.equal(bonificaCrearTorneo({ tieneCanchaPro: true, tieneInstitucionPro: false }), true);
    assert.equal(bonificaCrearTorneo({ tieneCanchaPro: false, tieneInstitucionPro: true }), true);
    assert.equal(bonificaCrearTorneo({ tieneCanchaPro: false, tieneInstitucionPro: false }), false, "sin cancha ni institucion, se paga: que un equipo sea PRO no cambia nada");
  });
});
