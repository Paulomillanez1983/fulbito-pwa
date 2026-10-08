import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8");

/**
 * Se le pregunta al CODIGO, no a los comentarios.
 *
 * Todo este trabajo explica en comentarios el defecto que arregla -el `window.location.reload()`, el
 * "PASO PENDIENTE", el `player-invite-panel`- asi que mirar el texto crudo daria un falso positivo: la
 * prueba pasaria por el comentario que describe el problema aunque el codigo volviera a tenerlo. Es la
 * misma precaucion que ya usa `source-invariants.test.mjs` con el SQL (filtra las lineas `--`).
 */
const sinComentarios = (texto) => texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const wizard = leer("components/invitacion/wizard-de-aceptacion.tsx");
const wizardSin = sinComentarios(wizard);
const arena = leer("components/arena-experience.tsx");
const arenaSin = sinComentarios(arena);
const equipos = leer("components/equipo-borrar-y-editar.tsx");
const equiposSin = sinComentarios(equipos);
const acciones = leer("components/arena-actions.tsx");
const accionesSin = sinComentarios(acciones);
const clubAceptar = leer("components/club-invite-accept.tsx");
const clubAceptarSin = sinComentarios(clubAceptar);
const paginaClub = leer("app/c/[code]/page.tsx");

/*
 * ---------------------------------------------------------------------------
 * ENTREGABLE 1
 * ---------------------------------------------------------------------------
 *
 * (a) La lista de equipos tiene que reflejar el borrado (y el guardado) sin que el usuario recargue a
 *     mano. El 08/10/2026, en el telefono, el equipo se borro en la base y la pantalla siguio
 *     mostrandolo: `window.location.reload()` lo contestaba la copia del service worker.
 * (b) "Crear equipo" tiene que estar disponible SIEMPRE, no solo cuando la cuenta no tiene ninguno.
 */
describe("borrar o editar un equipo: la pantalla refleja el cambio sin recargar a mano", () => {
  it("usa router.refresh() y no window.location.reload()", () => {
    assert.match(equiposSin, /router\.refresh\(\)/, "la baja no refresca los datos del servidor");
    assert.doesNotMatch(
      equiposSin,
      /location\.reload/,
      "volvio la recarga completa: en el telefono la contesta la copia del service worker y la lista miente"
    );
    assert.match(equiposSin, /useRouter/, "no importa el router de Next");
  });
});

describe("crear otro equipo esta disponible siempre, no solo en el estado vacio", () => {
  it("la consola sabe dibujar SOLO el alta de equipo", () => {
    assert.match(accionesSin, /soloAltaDeEquipo/, "arena-actions no tiene el modo de solo-alta");
    assert.match(
      accionesSin,
      /\(showTeam \|\| soloAltaDeEquipo\)/,
      "el formulario de alta no se muestra en el modo de solo-alta"
    );
  });

  it("la pantalla Equipo lo ofrece aunque ya haya equipos", () => {
    assert.match(arenaSin, /soloAltaDeEquipo/, "la pantalla Equipo no monta el alta disponible siempre");
    assert.match(arenaSin, /Crear otro equipo/, "no hay acceso a crear otro equipo con equipos ya cargados");
  });
});

/*
 * ---------------------------------------------------------------------------
 * ENTREGABLE 2: EL WIZARD
 * ---------------------------------------------------------------------------
 *
 * Los cuatro pasos, el mismo formato del alta de torneo: cabecera con los puntos, un paso por pantalla
 * y los pasos SIEMPRE montados. Las dos invitaciones usan la misma pieza.
 */
describe("el wizard de aceptacion: cuatro pasos, sin preseleccion y con la banda de anos", () => {
  it("son cuatro pasos, en el orden acordado", () => {
    assert.match(wizard, /const PASOS = \[/, "el wizard no declara sus pasos");
    for (const titulo of ["La invitacion", "Tu equipo", "Tus jugadores", "Confirmar"]) {
      assert.ok(wizard.includes(`titulo: "${titulo}"`), `falta el paso "${titulo}"`);
    }
  });

  it("no preselecciona el equipo: obliga a mirar lo que se inscribe", () => {
    assert.match(
      wizardSin,
      /const \[equipoId, setEquipoId\] = useState\(""\)/,
      "el equipo arranca preseleccionado: asi se inscribe el equipo equivocado sin darse cuenta"
    );
  });

  it("los pasos no se desmontan: se ocultan, no se sacan del arbol", () => {
    assert.match(wizardSin, /hidden=\{paso !== 0\}/);
    assert.match(wizardSin, /hidden=\{paso !== 3\}/);
  });

  it("la banda de anos se pide cuando la invitacion la exige", () => {
    assert.match(wizardSin, /bandaRequerida/, "el alta no sabe si la invitacion es por categoria");
    assert.match(
      wizard,
      /TeamCategoryPicker/,
      "el alta no reusa el selector de categoria compartido (club + banda de anos)"
    );
    /* La comprobacion tiene que usar la MISMA funcion que la ruta, o la pantalla y la base discrepan. */
    assert.match(
      wizardSin,
      /compitenEnLaMismaCategoria\(/,
      "el wizard no comprueba el cruce de bandas con la regla de la ruta"
    );
    assert.match(wizardSin, /birthYearFrom/, "el wizard no lee la banda del equipo");
  });

  it("invitar jugadores no bloquea la aceptacion", () => {
    assert.match(wizardSin, /buildPositionInviteHref\(/, "el paso 3 no arma el link de WhatsApp");
    assert.match(wizardSin, /los invito despues|Los invito despues/i, "el paso 3 no ofrece dejarlo para despues");
  });

  it("escribe por las puertas que ya existen, no por unas nuevas", () => {
    assert.match(wizardSin, /fetch\("\/api\/tournament-teams"/, "no inscribe por la ruta de torneo");
    assert.match(wizardSin, /fetch\("\/api\/clubes\/sumar-equipo"/, "no suma por la ruta de club");
    assert.match(wizardSin, /fetch\("\/api\/teams"/, "no crea el equipo por la API que ya existe");
  });
});

describe("las dos invitaciones usan el mismo wizard", () => {
  it("la de club delega en el wizard", () => {
    assert.match(clubAceptarSin, /WizardDeAceptacion/, "la invitacion de club no usa el wizard");
    assert.doesNotMatch(clubAceptarSin, /<select/, "la invitacion de club volvio al desplegable propio");
  });

  it("la de club le pasa la banda que ofrece", () => {
    assert.match(paginaClub, /banda=\{[^}]*bandaDelClub[^}]*\}/, "la pagina no le pasa la banda al wizard");
  });

  it("la de torneo se mudo: el panel embebido se fue y el wizard se monta", () => {
    assert.match(arenaSin, /WizardDeAceptacion/, "arena-experience no conoce el wizard");
    assert.match(arenaSin, /<WizardDeAceptacion/, "arena-experience no monta el wizard");
    assert.doesNotMatch(
      arenaSin,
      /Inscribi \{selectedTeam\.name\} en esta copa/,
      "volvio el bloque embebido 'PASO PENDIENTE'"
    );
  });
});

describe("el wizard no engorda la pantalla que esta contra el tope", () => {
  it("arena-experience sigue por debajo de 270.000", () => {
    assert.ok(
      statSync(join(root, "components/arena-experience.tsx")).size < 270000,
      "arena-experience.tsx paso el tope de 270.000 bytes"
    );
  });
});
