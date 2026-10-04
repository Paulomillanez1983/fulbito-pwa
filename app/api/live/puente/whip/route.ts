import { NextResponse, type NextRequest } from "next/server";

import { canCreateLiveStream } from "@/lib/live";
import { caminoDelPuente } from "@/lib/puente";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * El apreton de manos con el puente (WHIP), pasado por nuestra propia direccion.
 *
 * Por que no se conecta el telefono directo al puente:
 * - Desde una pagina segura (https) el navegador NO deja mandar nada a una direccion http. Y ponerle
 *   certificado al puente pide un dominio: complicacion al pedo.
 * - Si el telefono hablara directo con el puente, las credenciales del puente tendrian que viajar al
 *   navegador. Asi no viajan: las pone el servidor.
 *
 * Entonces: el telefono manda el ofrecimiento (unos pocos KB de texto) a esta ruta, aca se agrega el
 * usuario y la clave, y se lo pasa al puente. El video propiamente dicho no pasa por aca: viaja directo
 * del telefono al puente por UDP, que es lo que ningun proxy puede llevar.
 *
 * El permiso es el mismo que el del vivo oficial: sin sesion y sin permiso sobre ese partido, no pasa.
 */
export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return new NextResponse("Fulbito no esta configurado.", { status: 500 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) return new NextResponse("Entra con Google para transmitir.", { status: 401 });

  /*
   * DOS SUJETOS, UN MISMO PUENTE: el amistoso de siempre y ahora el SORTEO de un torneo.
   *
   * El sorteo no es un caso aparte del sistema: es un vivo mas, y por eso entra por aca y no por un
   * camino nuevo. La diferencia es solo de donde sale el permiso: un amistoso lo arma la politica en
   * el codigo, y un torneo lo mira contra su fila (con el tipo "draw", que ya estaba entre los
   * permitidos). El resto -canal, credenciales del puente, apretón de manos- es exactamente igual.
   *
   * OJO CON LA PRIVACIDAD: por aca no pasa ni un byte de video ni de la pantalla del telefono. Lo que
   * viaja es el ofrecimiento (unos pocos KB de texto); el video va del telefono al puente por UDP. Y
   * lo que el telefono manda es un canvas que dibuja la app, nunca una captura de pantalla.
   */
  const amistosoId = String(request.nextUrl.searchParams.get("matchId") || "").trim();
  const torneoId = String(request.nextUrl.searchParams.get("tournamentId") || "").trim();
  if (!amistosoId && !torneoId) {
    return new NextResponse("Falta el partido o el torneo.", { status: 400 });
  }

  if (torneoId && !amistosoId) {
    /* OJO, ACA ESTABA LA RAZON DE "PRESIONO TRANSMITIR EN VIVO Y NO FUNCIONA".
       Esta consulta pedia `scheduled_at`, que es una columna de `matches` y de `friendly_matches` pero
       NO de `tournaments` (el torneo tiene `starts_on`). Postgres contestaba "column
       tournaments.scheduled_at does not exist" y el sorteo no salia NUNCA al aire desde que se creo
       este camino. No se veia porque el panel viejo mostraba un mensaje propio en vez del motivo.

       Y no se pasa `starts_on` en lugar de `scheduled_at`: la fecha de inicio del torneo no es la hora
       del sorteo, y ese dato se usa para calcular la ventana en la que un canal esta ocupado. Con una
       fecha a las 00:00 esa cuenta daria cualquier cosa. El sorteo va sin ventana: la puerta que de
       verdad lo cuida es el permiso (y el cupo). */
    const { data: torneo } = await supabase
      .from("tournaments")
      .select("id")
      .eq("id", torneoId)
      .maybeSingle();
    if (!torneo) return new NextResponse("No se encontro el torneo.", { status: 404 });

    const permisoSorteo = await canCreateLiveStream({
      supabase,
      userId: auth.user.id,
      tournamentId: torneoId,
      matchId: "",
      mode: "official_auto",
      streamType: "draw"
    });
    if (!permisoSorteo.allowed) return new NextResponse(permisoSorteo.reason, { status: 403 });
  } else {
    const { data: amistoso } = await supabase
      .from("friendly_matches")
      .select("scheduled_at")
      .eq("id", amistosoId)
      .maybeSingle();

    if (amistoso) {
      const permiso = await canCreateLiveStream({
        supabase,
        userId: auth.user.id,
        tournamentId: "",
        matchId: amistosoId,
        mode: "official_auto",
        streamType: "match",
        scheduledStartAt: amistoso.scheduled_at ?? undefined
      });
      if (!permiso.allowed) return new NextResponse(permiso.reason, { status: 403 });
    } else {
      /*
       * EL PARTIDO DE UN TORNEO ENTRA POR ACA, IGUAL QUE EL SORTEO.
       *
       * La pantalla del telefono manda siempre el id del partido, sin decir de que tabla sale. Hasta
       * ahora este lado lo buscaba solo entre los amistosos, asi que un partido de torneo contestaba
       * "No se encontro el amistoso" y no habia forma de transmitirlo desde el telefono: el sorteo
       * ya tenia su camino por el torneo y el partido del torneo se quedaba afuera.
       *
       * Lo unico que cambia es de donde sale el permiso. No hay fila de amistoso, asi que se le
       * pregunta al torneo del partido, que es la misma puerta que usa el sorteo: creador del torneo,
       * dueno de la cancha o admin, mas el estado del torneo, el tipo habilitado, el modo y el cupo.
       * Nada de eso se afloja.
       */
      const { data: partido } = await supabase
        .from("matches")
        .select("id,tournament_id,scheduled_at")
        .eq("id", amistosoId)
        .maybeSingle();
      if (!partido?.tournament_id) return new NextResponse("No se encontro el partido.", { status: 404 });

      const permisoDeTorneo = await canCreateLiveStream({
        supabase,
        userId: auth.user.id,
        tournamentId: partido.tournament_id,
        matchId: amistosoId,
        mode: "official_auto",
        streamType: "match",
        scheduledStartAt: partido.scheduled_at ?? undefined
      });
      if (!permisoDeTorneo.allowed) return new NextResponse(permisoDeTorneo.reason, { status: 403 });
    }
  }

  /*
   * EL CAMINO AL PUENTE, CON LA IDENTIDAD DEL PARTIDO.
   *
   * El canal que se eligio en la pantalla del telefono viaja hasta aca: en el puente hay un camino por cada
   * canal nuestro (Kick = `celular`, YouTube = `celular-youtube`), igual que el resto del sistema.
   *
   * LO QUE FALTABA: el id del partido nunca llegaba al puente. Se usaba para revisar el permiso -eso ya
   * esta hecho unas lineas mas arriba- y despues se tiraba. Como el camino era siempre el mismo, dos
   * partidos seguidos entraban por el MISMO lugar: del lado del canal son una sola transmision, asi que el
   * segundo no arranca un video nuevo, sigue el que estaba. Y si el envio del partido anterior todavia
   * vive (una pestana que quedo abierta), el partido nuevo se encuentra el camino ocupado y no sale.
   *
   * Con el sello del partido en el camino, cada partido tiene el suyo. Ver `lib/puente.ts`.
   *
   * VA APAGADO: se prende con `PUENTE_POR_PARTIDO=1`, y recien despues de que el puente conozca los caminos
   * nuevos. Al reves, el video entraria en un camino que el puente no reenvia: el apreton contestaria que
   * si y el canal quedaria en negro. El script del servidor (`auditar-puente-por-partido.mjs`) deja el
   * puente listo para los dos caminos, asi el cambio se puede prender y apagar sin tocar nada mas.
   */
  const canal = String(request.nextUrl.searchParams.get("canal") || "kick").trim();
  const base = String(process.env.PUENTE_WHIP_URL ?? "").trim();
  if (!base) return new NextResponse("El puente de transmision no esta configurado.", { status: 503 });
  const porPartido = /^(1|true|si|yes)$/i.test(String(process.env.PUENTE_POR_PARTIDO ?? "").trim());
  const destino = caminoDelPuente({
    base,
    canal,
    identidad: amistosoId || torneoId,
    porPartido
  });
  if (!destino) return new NextResponse("El puente de transmision no esta configurado.", { status: 503 });

  const usuario = String(process.env.PUENTE_USUARIO ?? "").trim();
  const clave = String(process.env.PUENTE_CLAVE ?? "").trim();

  const ofrecimiento = await request.text();
  if (!ofrecimiento.trim()) return new NextResponse("Falta el ofrecimiento de video.", { status: 400 });

  let respuesta: Response;
  try {
    respuesta = await fetch(destino, {
      method: "POST",
      headers: {
        "Content-Type": "application/sdp",
        ...(usuario && clave
          ? { Authorization: `Basic ${Buffer.from(`${usuario}:${clave}`).toString("base64")}` }
          : {})
      },
      body: ofrecimiento
    });
  } catch {
    return new NextResponse("No se pudo hablar con el puente.", { status: 502 });
  }

  const cuerpo = await respuesta.text();
  if (!respuesta.ok) {
    // Se devuelve el mismo estado del puente: si dice 401, el problema es de credenciales, no de red.
    return new NextResponse(cuerpo || "El puente rechazo la transmision.", { status: respuesta.status });
  }

  return new NextResponse(cuerpo, {
    status: 201,
    headers: { "Content-Type": "application/sdp" }
  });
}
