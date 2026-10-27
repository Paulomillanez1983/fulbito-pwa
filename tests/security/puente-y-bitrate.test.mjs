import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8").replace(/\r\n/g, "\n");

/** Saca los comentarios: lo que se fija es el codigo, no lo que el codigo cuenta de si mismo. */
const codigo = (texto) =>
  texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const sorteoAire = leer("components/draw-broadcast.tsx");
const partidoAire = leer("components/phone-broadcast.tsx");
const cuadro = leer("components/draw-machine-canvas.tsx");
const puente = leer("app/api/live/puente/whip/route.ts");
// El armado de la direccion al puente (incluido el sello del partido) vive aparte, para poder probarlo.
const puenteLib = leer("lib/puente.ts");
const envEjemplo = leer(".env.example");

/**
 * EL CAMINO AL CANAL Y LO QUE CUESTA.
 *
 * El sorteo en vivo sale por el mismo puente que un partido: la pantalla captura el cuadro de 1280x720,
 * se lo manda por WebRTC al servidor, el servidor le agrega las credenciales y se lo pasa al puente
 * (MediaMTX, en la maquina de Oracle), y el puente lo reenvia por RTMP al canal de Kick.
 *
 * El puente NO transcodifica: reenvia el video tal cual. Eso es lo que hace que la maquina de Oracle
 * casi no gaste CPU, y lo que convierte cada Mbps de mas en ancho de banda puro, de ida y de vuelta.
 * Por eso el tope del bitrate no es un detalle de calidad: es la factura.
 *
 * Medido el 30/09/2026 desde el celular: el puente contesta 201 y negocia H.264 en 1,9 segundos.
 */
describe("el sorteo en vivo: por donde sale y cuanto cuesta", () => {
  it("el cuadro que se transmite es el de la tele: 1280x720", () => {
    assert.match(cuadro, /width=\{1280\}/);
    assert.match(cuadro, /height=\{720\}/);
    // Y sale del MISMO cuadro que se ve en la app: no hay una segunda copia que pueda quedar distinta.
    assert.match(sorteoAire, /const salida = cuadro\.captureStream\(30\);/);
  });

  it("el sorteo lleva tope de bitrate, y mas bajo que un partido porque no es lo mismo", () => {
    /*
     * Esto faltaba: la transmision de un partido ya tenia su tope, y la del sorteo no tenia ninguno,
     * asi que podia pedir 6 u 8 Mbps en una buena red. En el canal no se ve mejor -el techo lo pone
     * Kick- y se lo llevaban la subida del telefono y el egreso de la maquina de Oracle.
     */
    assert.match(sorteoAire, /maxBitrate: 2000000/);
    assert.match(sorteoAire, /parametros\.degradationPreference = "maintain-resolution";/);
    assert.match(sorteoAire, /pistaDelCuadro\.contentHint = "text";/);
    // El del partido es movimiento y va con su propia preferencia. El número sale de una constante porque,
    // además, baja solo cuando la placa tapa la cámara (el entretiempo): ver `ajustarTechoDeVideo`.
    assert.match(partidoAire, /maxBitrate: techoVideoKbps \* 1000/);
    assert.match(partidoAire, /const techoPlacaKbps = 600;/);
    assert.match(partidoAire, /parametros\.degradationPreference = "balanced";/);
    assert.match(partidoAire, /pistaDelCuadro\.contentHint = "motion";/);
    // Y el tope no puede dejar el aire sin salir si el telefono lo rechaza.
    assert.match(sorteoAire, /El sorteo sale igual: esto mejora, no habilita|el sorteo sale igual: esto mejora, no habilita/);
  });

  it("los dos piden H.264, que es lo que el puente puede reenviar por RTMP", () => {
    for (const fuente of [sorteoAire, partidoAire]) {
      assert.match(fuente, /video\/h264/);
      assert.match(fuente, /setCodecPreferences/);
    }
  });

  it("el sorteo entra al puente por el mismo camino que un partido, con su tipo", () => {
    assert.match(sorteoAire, /\/api\/live\/puente\/whip\?tournamentId=\$\{encodeURIComponent\(tournamentId\)\}&canal=\$\{canal\}/);
    // El sorteo no es un caso aparte: es un vivo mas, y el permiso es lo unico que cambia.
    assert.match(puente, /streamType: "draw"/);
    assert.match(puente, /canCreateLiveStream/);
    /*
     * Y no viaja ni un byte de la pantalla del telefono: la unica fuente es el cuadro.
     *
     * Se busca la LLAMADA (`nombre(`), no el nombre: el archivo nombra las tres funciones en su
     * comentario justamente para decir que NO las usa, y una prueba que no distinga un comentario de
     * una llamada se cae sola y ensena a desconfiar de ella.
     */
    assert.ok(!/getDisplayMedia\s*\(/.test(sorteoAire), "el sorteo no puede pedir la pantalla del telefono");
    assert.ok(!/getUserMedia\s*\(/.test(sorteoAire), "el sorteo no puede pedir camara");
    assert.ok(!/html2canvas\s*\(/.test(sorteoAire), "el sorteo no puede copiar el DOM");
  });

  it("las tres variables del puente estan escritas donde se buscan", () => {
    /*
     * No estaban en `.env.example`. Sin ellas la ruta contesta "El puente de transmision no esta
     * configurado" (503) y el vivo no sale; y como la pantalla mostraba otro mensaje, el motivo real
     * costo una sesion encontrarlo.
     */
    for (const variable of ["PUENTE_WHIP_URL", "PUENTE_USUARIO", "PUENTE_CLAVE"]) {
      assert.match(puente, new RegExp(`process\\.env\\.${variable}`), `la ruta no lee ${variable}`);
      assert.match(envEjemplo, new RegExp(`^${variable}=`, "m"), `${variable} no esta en .env.example`);
      assert.ok(
        !new RegExp(`NEXT_PUBLIC_${variable}`).test(envEjemplo),
        `${variable} no puede ser publica: son las credenciales del puente`
      );
    }
    // El canal de YouTube es el camino hermano del de Kick, y el codigo lo cambia solo. Ahora eso vive en
    // `lib/puente.ts`, junto con el sello del partido (ver la prueba del camino por partido).
    assert.match(puenteLib, /replace\("\/celular\/", "\/celular-youtube\/"\)/);
  });

  it("cada partido tiene su propio camino en el puente, y el cambio va apagado", () => {
    /*
      LO QUE PROVOCO ESTA PRUEBA.

      El canal genero un amistoso nuevo y, al transmitirlo, el video seguia el del partido anterior en vez
      de arrancar uno nuevo. Y el motivo estaba en el codigo: el puente organiza todo por NOMBRE DE CAMINO,
      y el camino era SIEMPRE el mismo (`celular`) para todos los partidos. El id del partido llegaba hasta
      esta ruta, se usaba para revisar el permiso... y se tiraba. Nunca llegaba al puente.

      Con el mismo camino, del lado de la plataforma dos partidos seguidos son la misma transmision: el
      segundo no abre un video nuevo, sigue el que estaba. Y si el envio del partido anterior todavia vive
      -una pestana que quedo abierta-, el nuevo se encuentra el camino ocupado y no sale al aire.

      El sello va en la direccion, y el cambio va APAGADO a proposito: prenderlo antes de que el puente
      conozca los caminos nuevos manda el video a un lugar que no lo reenvia. El apreton contesta que si y
      el canal queda en negro, que es la peor falla posible porque no se nota desde la pantalla.
    */
    assert.match(puente, /import \{ caminoDelPuente \} from "@\/lib\/puente";/);
    assert.match(puenteLib, /export function caminoDelPuente\(\{/);
    assert.match(puenteLib, /export function selloDeIdentidad\(identidad: string\)/);
    assert.match(puenteLib, /if \(!partes \|\| !sello\) return viejo\(\);/);

    // La identidad que viaja al puente: el amistoso, o el torneo cuando es un sorteo.
    assert.match(puente, /identidad: amistosoId \|\| torneoId/);
    // El interruptor, apagado por defecto.
    assert.match(puente, /process\.env\.PUENTE_POR_PARTIDO/);
    assert.ok(puente.includes("const porPartido = /^(1|true|si|yes)$/i.test("));
  });

  it("el archivo de ejemplo existe y no se lleno con valores reales", () => {
    assert.ok(existsSync(join(root, ".env.example")));
    assert.match(envEjemplo, /^PUENTE_CLAVE=$/m, "el ejemplo tiene que ir vacio: es un ejemplo");
    assert.match(envEjemplo, /^KICK_STREAM_KEY=$/m);
  });

  it("un partido de torneo sale al aire desde el telefono, igual que el sorteo", () => {
    /*
      LO QUE FALTABA EN EL CAMINO DEL AIRE.

      La pantalla del telefono manda siempre el id del partido, sin decir de que tabla sale. Esta ruta
      lo buscaba solo entre los amistosos, asi que un partido de torneo contestaba "No se encontro el
      amistoso" y no habia forma de transmitirlo desde el telefono: quedaba afuera del aire. El sorteo,
      en cambio, ya tenia su camino (entra por el torneo).

      Queda fijado: si el id no es un amistoso, se busca el partido del torneo, y el permiso lo da el
      torneo del partido -la misma puerta que usa el sorteo-.
    */
    const puenteCodigo = codigo(puente);
    assert.match(puenteCodigo, /from\("friendly_matches"\)[\s\S]{0,120}\.eq\("id", amistosoId\)/);
    assert.match(puenteCodigo, /from\("matches"\)[\s\S]{0,120}\.eq\("id", amistosoId\)/);
    assert.match(puenteCodigo, /tournamentId: partido\.tournament_id/);
    assert.match(puenteCodigo, /streamType: "match"/);

    // Y la pantalla que se abre con ese id aplica la misma politica: no entra por la puerta del amistoso.
    const pantalla = codigo(leer("app/transmitir/[id]/page.tsx"));
    assert.match(pantalla, /tournamentId: partidoDeTorneo\?\.tournament_id \?\? ""/);

    /*
      Y EL SORTEO NO PIDE UN PARTIDO QUE NO TIENE.

      El sorteo manda el id del partido vacio. Pedir la fila con `.eq("id", "")` no devuelve "sin fila":
      Postgres lo rechaza como uuid invalido, y eso dejaba un 400 en los logs de la API en cada salida
      al aire -una consulta que nunca podia traer nada-. Ahora la consulta es condicional.
    */
    const vivo = codigo(leer("lib/live.ts"));
    assert.match(vivo, /friendlyMatchId\s*\?\s*await supabase/);
  });
});
