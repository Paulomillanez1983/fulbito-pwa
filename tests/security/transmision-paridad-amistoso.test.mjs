import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";

import { caminoDelPuente, selloDeIdentidad } from "../../lib/puente.ts";

/*
  QUE BLINDA ESTA PRUEBA (14/10/2026)

  El dueño lo pidio con estas palabras: "el funcionamiento que tiene en Amistoso tiene que funcionar
  para todo: torneo, liga, todo". El amistoso es el patron de referencia porque es el camino que SI
  funciona: no pide fila en `live_stream_permissions`, arma el permiso en el codigo, y sale al aire.

  Esta prueba existe para que ninguna actualizacion rompa esa paridad en silencio. Fija tres cosas:

  1. PARIDAD EN EL PERMISO. Un torneo o una liga tienen que poder salir al aire sin que un admin cree
     una fila, con los MISMOS topes que el amistoso. Si alguien vuelve a exigir la fila, esto falla.
  2. UN CAMINO POR PARTIDO. Dos partidos distintos no pueden terminar en el mismo camino del puente:
     si terminan igual, del lado del canal son la MISMA transmision y el segundo no arranca.
  3. EL CONTRATO DE LA RUTA del apreton (quien entra, quien no, y que se le contesta).

  OJO CON EL ALCANCE: la prueba fija el CONTRATO del codigo, no que la infraestructura este bien. El
  puente (MediaMTX, en Oracle) tiene que conocer los caminos nuevos ANTES de prender
  `PUENTE_POR_PARTIDO`; eso no se puede probar desde aca y esta anotado en HUECOS.md.
*/

const read = (ruta) => readFileSync(ruta, "utf8").replace(/\r\n/g, "\n");

const live = read("lib/live.ts");
const ruta = read("app/api/live/puente/whip/route.ts");
const envEjemplo = read(".env.example");

const BASE = "http://puente.example:8889/celular/whip";

describe("paridad: torneo y liga salen al aire como el amistoso", () => {
  it("el amistoso sigue siendo el que no trae torneo", () => {
    assert.match(live, /const isFriendlyMatch = friendlyTournamentId\.length === 0;/);
    assert.match(live, /if \(isFriendlyMatch\) \{/);
  });

  it("un torneo sin fila en live_stream_permissions NO queda bloqueado", () => {
    // Si no existe la fila, el permiso se arma en el codigo: el organizador legitimo no tiene que
    // pedirle permiso a nadie (commit 45b12ff, 07/10/2026).
    assert.match(live, /: permisoDelOrganizador;/);
  });

  it("y si la fila existe, es un PISO: no puede dejar al torneo peor que el amistoso", () => {
    // Medido en produccion el 14/10/2026: la unica fila que existia tenia 3 transmisiones por dia
    // (el amistoso tiene 4) y solo 3 de los 6 tipos. Con `permission ?? permisoDelOrganizador` eso
    // GANABA, asi que la cuarta transmision del dia andaba en un amistoso y fallaba en ese torneo.
    // Se mira la ASIGNACION y no el archivo entero: la explicacion del cambio nombra el `??` viejo a
    // proposito, para que quede escrito como era antes.
    assert.doesNotMatch(live, /const permisoEfectivo = permission \?\?/);
    assert.match(live, /const permisoEfectivo: LiveStreamPermission = permission/);
    // Tipos: se unen. La fila no puede quitar un tipo que el amistoso permite.
    assert.match(live, /\.\.\.permisoDelOrganizador\.allowed_stream_types/);
    assert.match(live, /\.\.\.permission\.allowed_stream_types/);
    // Cupo: el mayor de los dos. La fila no puede bajar el cupo del amistoso.
    assert.match(live, /Math\.max\(permisoDelOrganizador\.max_streams_per_day, permission\.max_streams_per_day\)/);
    assert.match(live, /Math\.max\(permisoDelOrganizador\.max_streams_per_week, permission\.max_streams_per_week\)/);
    // Capacidades: se suman, nunca se restan.
    assert.match(live, /Boolean\(permisoDelOrganizador\.can_use_external_link\) \|\| Boolean\(permission\.can_use_external_link\)/);
    assert.match(live, /Boolean\(permisoDelOrganizador\.can_use_official_auto\) \|\| Boolean\(permission\.can_use_official_auto\)/);
  });

  it("el permiso del organizador usa LOS MISMOS topes que el amistoso", () => {
    // El comentario es parte del contrato: dice por que, para que nadie los "suba" sin entender.
    assert.match(live, /Los MISMOS topes que el amistoso, a proposito/);
    // Y que los topes no dependan del camino: amistoso y organizador comparten los valores.
    const topes = [...live.matchAll(/max_streams_per_day:\s*(\d+),\s*max_streams_per_week:\s*(\d+)/g)];
    assert.ok(topes.length >= 1, "tienen que existir topes declarados en el codigo");
    const distintos = new Set(topes.map((t) => `${t[1]}/${t[2]}`));
    assert.equal(distintos.size, 1, `amistoso y organizador no pueden tener topes distintos: ${[...distintos].join(" vs ")}`);
  });

  it("la ruta del apreton atiende los TRES sujetos: sorteo, amistoso y partido de torneo o liga", () => {
    assert.match(ruta, /const amistosoId = String\(request\.nextUrl\.searchParams\.get\("matchId"\)/);
    assert.match(ruta, /const torneoId = String\(request\.nextUrl\.searchParams\.get\("tournamentId"\)/);
    // Un partido de torneo entra por el id del partido y se resuelve contra `matches`.
    assert.match(ruta, /\.from\("matches"\)/);
    assert.match(ruta, /\.select\("id,tournament_id,scheduled_at"\)/);
    assert.match(ruta, /if \(!partido\?\.tournament_id\) return new NextResponse\("No se encontro el partido\.", \{ status: 404 \}\);/);
  });

  it("sin sesion no se transmite, y el permiso se pide igual para todos los sujetos", () => {
    assert.match(ruta, /if \(!auth\?\.user\) return new NextResponse\("Entra con Google para transmitir\.", \{ status: 401 \}\);/);
    // Tres llamadas: sorteo, amistoso y partido de torneo. Ninguna se saltea el permiso.
    const llamadas = [...ruta.matchAll(/await canCreateLiveStream\(/g)];
    assert.equal(llamadas.length, 3, "el permiso tiene que pedirse en los tres caminos");
  });
});

describe("un camino del puente por partido: dos partidos no pueden pisarse", () => {
  it("apagado (como esta hoy) usa el camino compartido de siempre", () => {
    assert.equal(caminoDelPuente({ base: BASE, canal: "kick", identidad: "abc", porPartido: false }), BASE);
    assert.equal(
      caminoDelPuente({ base: BASE, canal: "youtube", identidad: "abc", porPartido: false }),
      "http://puente.example:8889/celular-youtube/whip"
    );
  });

  it("prendido, cada partido obtiene SU camino", () => {
    assert.equal(
      caminoDelPuente({ base: BASE, canal: "kick", identidad: "partido-1", porPartido: true }),
      "http://puente.example:8889/celular-partido-1/whip"
    );
    assert.equal(
      caminoDelPuente({ base: BASE, canal: "youtube", identidad: "partido-1", porPartido: true }),
      "http://puente.example:8889/celular-youtube-partido-1/whip"
    );
  });

  it("dos partidos distintos NUNCA caen en el mismo camino", () => {
    const a = caminoDelPuente({ base: BASE, canal: "kick", identidad: "aaaaaaaa-1111-2222", porPartido: true });
    const b = caminoDelPuente({ base: BASE, canal: "kick", identidad: "bbbbbbbb-3333-4444", porPartido: true });
    assert.notEqual(a, b);
    // Ni siquiera dos ids largos que se cortan igual: el sello lleva una huella del original.
    const largo1 = "x".repeat(60) + "-uno";
    const largo2 = "x".repeat(60) + "-dos";
    assert.notEqual(
      caminoDelPuente({ base: BASE, canal: "kick", identidad: largo1, porPartido: true }),
      caminoDelPuente({ base: BASE, canal: "kick", identidad: largo2, porPartido: true })
    );
  });

  it("el sello se limpia y se corta, sin dejar basura en la direccion", () => {
    assert.equal(selloDeIdentidad("AB-C d!"), "ab-cd");
    assert.equal(selloDeIdentidad(""), "");
    const largo = selloDeIdentidad("y".repeat(80));
    assert.equal(largo.length, 48, "un id largo se corta a 40 + guion + 7 de huella");
    assert.match(largo, /^y{40}-[a-z0-9]{7}$/);
  });

  it("ante una direccion rara NUNCA se queda sin transmitir: vuelve al camino viejo", () => {
    // Quedarse en negro por un nombre raro es peor que transmitir por el camino compartido.
    assert.equal(
      caminoDelPuente({ base: "http://h:8889/otra-cosa", canal: "kick", identidad: "abc", porPartido: true }),
      "http://h:8889/otra-cosa"
    );
    assert.equal(caminoDelPuente({ base: BASE, canal: "kick", identidad: "", porPartido: true }), BASE);
    assert.equal(caminoDelPuente({ base: "", canal: "kick", identidad: "abc", porPartido: true }), "");
  });
});

describe("el contrato de la ruta del apreton", () => {
  it("el interruptor se parsea de forma explicita y por defecto esta apagado", () => {
    assert.match(ruta, /const porPartido = \/\^\(1\|true\|si\|yes\)\$\/i\.test\(String\(process\.env\.PUENTE_POR_PARTIDO \?\? ""\)\.trim\(\)\);/);
    assert.match(envEjemplo, /^PUENTE_POR_PARTIDO=/m);
  });

  it("sin puente configurado contesta 503 y no un error opaco", () => {
    assert.match(ruta, /if \(!base\) return new NextResponse\("El puente de transmision no esta configurado\.", \{ status: 503 \}\);/);
    assert.match(ruta, /if \(!destino\) return new NextResponse\("El puente de transmision no esta configurado\.", \{ status: 503 \}\);/);
  });

  it("las credenciales del puente NUNCA viajan al navegador", () => {
    // Las pone el servidor al reenviar el ofrecimiento. Si alguna aparece como NEXT_PUBLIC_, se filtran.
    assert.match(ruta, /Authorization: `Basic \$\{Buffer\.from\(`\$\{usuario\}:\$\{clave\}`\)\.toString\("base64"\)\}`/);
    assert.doesNotMatch(envEjemplo, /NEXT_PUBLIC_PUENTE_/);
    assert.match(envEjemplo, /^PUENTE_WHIP_URL=/m);
    assert.match(envEjemplo, /^PUENTE_USUARIO=/m);
    assert.match(envEjemplo, /^PUENTE_CLAVE=/m);
  });

  it("exige el ofrecimiento de video y devuelve 201 con application/sdp", () => {
    assert.match(ruta, /if \(!ofrecimiento\.trim\(\)\) return new NextResponse\("Falta el ofrecimiento de video\.", \{ status: 400 \}\);/);
    assert.match(ruta, /status: 201,/);
    assert.match(ruta, /headers: \{ "Content-Type": "application\/sdp" \}/);
  });

  it("si el puente rechaza, se devuelve SU estado: un 401 es de credenciales, no de red", () => {
    assert.match(ruta, /return new NextResponse\(cuerpo \|\| "El puente rechazo la transmision\.", \{ status: respuesta\.status \}\);/);
    assert.match(ruta, /return new NextResponse\("No se pudo hablar con el puente\.", \{ status: 502 \}\);/);
  });
});
