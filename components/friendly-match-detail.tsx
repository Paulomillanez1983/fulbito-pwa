"use client";

import { useEffect, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { BadgeCheck, CalendarDays, ExternalLink, MapPinned, RadioTower, Share2, ShieldCheck } from "lucide-react";
import type { AppRole, ArenaPlayer, ArenaTeam, ArenaTeamFormation, FriendlyMatch } from "@/lib/types";
import { buildAndroidAppIntentUrl } from "@/lib/external-browser";
import { fulbitoKickChannelUrl, fulbitoYouTubeLiveUrl as fulbitoLiveWatchUrl } from "@/lib/live-channels";
import { FriendlyReplay } from "@/components/friendly-replay";
import { LiveScoreControl } from "@/components/live-score-control";
// La ventana del partido (45 minutos antes del horario y hasta 4 horas despues del inicio) vive en
// lib/live-score.ts: la comparten el vivo, la carga de goles en vivo y el endpoint, asi todos
// abren y cierran a la misma hora y los numeros no quedan repetidos en cada pantalla.
import { liveWindowLeadMs, liveWindowTailMs } from "@/lib/live-score";

// La direccion del canal vive en lib/live-channels.ts
// (el canal de Kick tambien viene del modulo)
const kickStreamDashboardUrl = "https://dashboard.kick.com/channel/stream";

/**
 * Todo lo que hay que pegar en la app de transmision, en UN solo texto.
 *
 * Va junto a proposito: asi se copia de un toque y se pega de una sola pasada. La direccion y la
 * clave son las que pide cualquier app de transmision; la grafica va ultima y solo la usa el que
 * transmite desde una computadora (desde el telefono se ignora).
 */
function paqueteDeKick(datos: { clave: string; grafica: string; servidor: string }) {
  return [
    `Direccion: ${datos.servidor}`,
    `Clave: ${datos.clave}`,
    datos.grafica ? `Grafica para OBS: ${datos.grafica}` : ""
  ].filter(Boolean).join("\n");
}

/**
 * Abrir el enlace en la app del telefono y, si no esta, en el navegador.
 *
 * Cual elegir no es una opinion: se probo en el telefono, direccion por direccion.
 *
 * - **YouTube comun** (`com.google.android.youtube`): es la que tiene casi todo el mundo. Reconoce
 *   las direcciones del canal (`youtube.com/@canal/...`). NO reconoce el panel de Studio
 *   (`studio.youtube.com` ni `youtube.com/live_dashboard`): esas las abre el navegador, y peor
 *   todavia, `youtube.com/studio` la interpreta como un canal llamado "studio". Por eso el boton
 *   apunta a la pagina del canal y no al panel.
 * - **YouTube Studio** (`com.google.android.apps.youtube.creator`): si reconoce
 *   `studio.youtube.com`, pero la mayoria de la gente no la tiene instalada.
 * - **Kick** (`com.kick.streaming`): no acepta enlaces web (ni `kick.com` ni
 *   `dashboard.kick.com`), asi que Kick sigue abriendo en el navegador. Pedirle al sistema una app
 *   que no reconoce la direccion no abriria nada.
 */
const youtubeAppAndroid = "com.google.android.youtube";

type FriendlyMatchDetailProps = {
  effectiveRoles: AppRole[];
  match: FriendlyMatch;
  onBack: () => void;
  onOpenTeam: (teamId: string) => void;
  onOpenVenue: (venueId: string) => void;
  ownedTeamIds: Set<string>;
  players: ArenaPlayer[];
  teamFormations: ArenaTeamFormation[];
  userId?: string | null;
};

type FriendlyStreamSafety = {
  safety_status: "not_declared" | "no_minors" | "minors_authorized" | "needs_review" | "minors_blocked";
  review_status?: "draft" | "pending_review" | "approved" | "rejected" | "revoked";
  guardian_consent_confirmed: boolean;
  guardian_consent_count: number;
};

function formatDate(value?: string | null) {
  if (!value) return "A confirmar";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "A confirmar";
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    month: "short"
  }).format(date);
}

function fieldModeCompactLabel(mode: string) {
  return mode.replace("v", "vs").toUpperCase();
}

function statusLabel(status: FriendlyMatch["status"], hasAwayTeam: boolean) {
  if (!hasAwayTeam && status !== "final") return "busca rival";
  if (status === "accepted") return "confirmado";
  if (status === "scheduled") return "programado";
  if (status === "result_pending") return "en juego";
  if (status === "final") return "finalizado";
  if (status === "cancelled") return "cancelado";
  return status;
}

function scoreLabel(match: FriendlyMatch) {
  /*
    UN PARTIDO TERMINADO SE LEE CON LOS DOS LADOS, SIEMPRE.

    Medido en el telefono el 06/10/2026: el amistoso BN15 vs CRK estaba 3 - 0 y quedaba terminado, pero
    este cartel decia "VS" porque en la base el lado del visitante quedo vacio (`away_score` en null) y
    "VS" era la respuesta para "todavia no hay marcador". Las otras dos pantallas del mismo partido ya
    decian 3 - 0. Si el partido termino, un lado sin numero es un cero, no una duda.
  */
  if (match.status === "final") return `${match.home_score ?? 0} - ${match.away_score ?? 0}`;
  return match.home_score !== null && match.away_score !== null ? `${match.home_score} - ${match.away_score}` : "VS";
}

function resultEnabled(match: FriendlyMatch, now = Date.now()) {
  return Boolean(match.scheduled_at && new Date(match.scheduled_at).getTime() <= now);
}

/**
 * El mensaje que sale por WhatsApp.
 *
 * El enlace es la pagina publica del amistoso: ahi esta el bloque "Ver el partido", que ofrece el
 * vivo cuando esta al aire, la fecha y hora cuando falta, y el partido completo cuando ya termino.
 */
function shareHref(match: FriendlyMatch) {
  if (typeof window === "undefined") return "#";
  const home = match.homeTeam?.name ?? "Local";
  const away = match.awayTeam?.name ?? "Visitante";
  const venue = match.venue?.name ? ` en ${match.venue.name}` : " con cancha a confirmar";
  const marcador = match.home_score !== null && match.away_score !== null ? ` (${match.home_score} - ${match.away_score})` : "";
  const url = `${window.location.origin}/f/${encodeURIComponent(match.invite_code)}?share=match`;
  const text = `Mirá ${home} vs ${away} en Fulbito TV${marcador}: ${formatDate(match.scheduled_at)}${venue}. Entrá a verlo: ${url}`;
  const encoded = encodeURIComponent(text);
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
  return mobile ? `whatsapp://send?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

function TeamBadge({ team }: { team?: ArenaTeam | null }) {
  const image = team?.badge_icon_url || team?.badge_card_url || team?.badge_url || "";
  return (
    <span className="friendly-detail-team-badge" style={{ "--team-color": team?.primary_color || "#78f6ff" } as CSSProperties}>
      {image ? <img src={image} alt="" loading="lazy" /> : <b>{team?.short_name?.slice(0, 3) ?? "FA"}</b>}
    </span>
  );
}

function YouTubeGlyph() {
  return (
    <svg aria-hidden="true" className="youtube-logo" height="20" viewBox="0 0 28 20" width="28">
      <path d="M27.42 3.1A3.55 3.55 0 0 0 24.93.58C22.72 0 14 0 14 0S5.28 0 3.07.58A3.55 3.55 0 0 0 .58 3.1C0 5.33 0 10 0 10s0 4.67.58 6.9a3.55 3.55 0 0 0 2.49 2.52C5.28 20 14 20 14 20s8.72 0 10.93-.58a3.55 3.55 0 0 0 2.49-2.52C28 14.67 28 10 28 10s0-4.67-.58-6.9Z" fill="#ff0033" />
      <path d="M11.2 14.28V5.72L18.56 10 11.2 14.28Z" fill="#fff" />
    </svg>
  );
}

function KickGlyph() {
  return <span aria-hidden="true" className="friendly-broadcast-action__kick">K</span>;
}

function LineupSummary({
  formation,
  players,
  team
}: {
  formation?: ArenaTeamFormation | null;
  players: ArenaPlayer[];
  team?: ArenaTeam | null;
}) {
  if (!team) return null;
  const sortedPlayers = [...players].sort((left, right) => (left.jersey_number ?? 99) - (right.jersey_number ?? 99)).slice(0, 8);
  return (
    <article className="friendly-detail-lineup-card">
      <header>
        <TeamBadge team={team} />
        <div>
          <span>{formation?.formation ?? "Plantel"}</span>
          <strong>{team.name}</strong>
          <small>{players.length} jugadores cargados</small>
        </div>
      </header>
      {sortedPlayers.length ? (
        <div className="friendly-detail-player-list">
          {sortedPlayers.map((player) => (
            <span key={player.id}>
              <b>{player.jersey_number ?? "-"}</b>
              {player.alias || player.display_name}
            </span>
          ))}
        </div>
      ) : (
        <p>Sin jugadores cargados para mostrar.</p>
      )}
    </article>
  );
}

export function FriendlyMatchDetail({
  effectiveRoles,
  match,
  onBack,
  onOpenTeam,
  onOpenVenue,
  ownedTeamIds,
  players,
  teamFormations,
  userId
}: FriendlyMatchDetailProps) {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [streamSafetyPending, setStreamSafetyPending] = useState(false);
  /*
    CORREGIR UN RESULTADO YA PUBLICADO (07/10/2026).

    El dueño lo marco dos veces: "no se pueden cambiar los resultados, entonces me parece que esta al
    pedido". Tenia razon, y la causa era una sola palabra de mas: `finalEnabled` exigia `!isFinal`, o sea
    que APENAS el partido pasaba a final, la app inhabilitaba el mismo formulario que lo habia guardado.
    Quedaba publicado un resultado y no habia forma de arreglarlo: habia que borrar el amistoso entero.

    Esto NO contradice que el marcador en vivo no se edite. Son dos cosas distintas: el marcador en vivo es
    el REGISTRO de lo que paso durante la transmision -alimenta el overlay y los clips-, y un registro no se
    reescribe. El RESULTADO es un dato del partido, y un amistoso no tiene arbitro: lo cargan los capitanes,
    y si se equivocan tienen que poder arreglarlo. Por eso `liveEnabled` SIGUE exigiendo `!isFinal` y
    `finalEnabled` ya no.
  */
  const [corrigiendo, setCorrigiendo] = useState(false);
  /*
    LAS TRES PESTAÑAS DEL DETALLE (07/10/2026).

    MEDIDO EN EL TELEFONO: el detalle del amistoso media 3.296 px = 4,4 pantallas, en DIEZ bloques
    apilados y todos abiertos a la vez. El dueño lo describio como "un formulario gigante". El problema no
    era ningun bloque en particular: era que estaban todos al mismo nivel, sin jerarquia.

    Las tres pestañas son tres PREGUNTAS, no tres montones:

      Marcador   ->  "como va y quien lo carga"   (el control en vivo y el resultado)
      Vivo       ->  "se puede ver"               (la transmision y el replay)
      Ficha      ->  "de que partido hablamos"    (cuando, donde, planteles, compartir, borrar)

    EL ARRANQUE ES FIJO EN "marcador" A PROPOSITO. El replay se carga del lado del cliente, asi que si la
    pestaña inicial dependiera de si hay replay, el primer dibujado del servidor y el del navegador serian
    distintos y React tiraria el error de hidratacion #418. La pestaña inicial no puede depender de nada
    que se sepa recien en el navegador.

    NINGUN BLOQUE SE DESMONTA. Los tres paneles se dibujan SIEMPRE y se esconde el que no toca con el
    atributo `hidden`. Es la diferencia entre "no lo ves hasta que toques" y "no esta": si se dibujara solo
    el panel activo, una pestaña mal elegida dejaria una funcion inalcanzable, que es justo lo que el dueño
    pidio no hacer. Con `hidden` todo sigue en la pantalla, y ademas una prueba puede exigirlo.
  */
  const [pestana, setPestana] = useState<"marcador" | "vivo" | "ficha">("marcador");
  // Eliminar el amistoso pide confirmacion (dos toques): no se borra un partido por un roce.
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);
  /*
   * Cual de los dos botones se acaba de tocar. Sirve para mostrar el circulito de "cargando" mientras
   * se abre la pantalla de transmision: asi la persona sabe que el toque entro y no toca de nuevo.
   */
  const [yendoA, setYendoA] = useState<"kick" | "youtube" | null>(null);

  /** Abre la pantalla que transmite, mostrando antes el circulito en el boton que se toco. */
  function irATransmitir(medio: "kick" | "youtube") {
    setYendoA(medio);
    window.setTimeout(() => window.location.assign(`/transmitir/${match.id}`), 180);
  }

  /**
   * Elimina el amistoso de verdad. Lo pidio el dueno del canal: un partido cargado por error (o de
   * prueba) no tiene que quedar para siempre ocupando la pantalla. Pide confirmacion antes de borrar.
   */
  async function eliminarAmistoso() {
    if (!confirmarBorrado) {
      setConfirmarBorrado(true);
      return;
    }
    if (!userId) return setMessage("Entra con tu cuenta para eliminar el amistoso.");
    setPending(true);
    const { createSupabaseBrowserClient } = await import("@/lib/supabase/browser");
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.from("friendly_matches").delete().eq("id", match.id);

    /*
     * Se comprueba que se haya borrado de verdad. Si la base todavia lo devuelve, no se borro: falta el
     * permiso de borrado (la migracion `friendly_matches_delete_policy`). Preferimos avisarlo antes que
     * dejar creer que se elimino cuando no paso nada.
     */
    const { data: quedo } = await supabase.from("friendly_matches").select("id").eq("id", match.id).maybeSingle();
    setPending(false);
    if (error || quedo) {
      setMessage(
        error
          ? "No se pudo eliminar el amistoso."
          : "Todavía no se puede borrar: falta habilitar el permiso de borrado en la base."
      );
      return;
    }
    window.location.assign("/app");
  }
  const [minorDeclaration, setMinorDeclaration] = useState<"unset" | "no" | "yes">("unset");
  const [responsibleAdultName, setResponsibleAdultName] = useState("");
  const [guardianConsentConfirmed, setGuardianConsentConfirmed] = useState(false);
  const [organizationAuthorized, setOrganizationAuthorized] = useState(false);
  const [privacyNoticeAccepted, setPrivacyNoticeAccepted] = useState(false);
  const [friendlySafety, setFriendlySafety] = useState<FriendlyStreamSafety | null>(null);
  const [consentParticipant, setConsentParticipant] = useState("");
  const [consentContact, setConsentContact] = useState("");
  const [consentLink, setConsentLink] = useState("");
  // La direccion, la clave y la grafica de Kick, cuando se piden.
  const [kickDatos, setKickDatos] = useState<{ clave: string; grafica: string; servidor: string } | null>(null);
  const [kickCopiado, setKickCopiado] = useState("");
  const isFinal = match.status === "final";
  const hasRival = Boolean(match.away_team_id);
  const scheduledAtMs = match.scheduled_at ? new Date(match.scheduled_at).getTime() : 0;
  const now = Date.now();
  const hasSchedule = scheduledAtMs > 0;
  const broadcastStartsAtMs = scheduledAtMs - liveWindowLeadMs;
  const broadcastEndsAtMs = scheduledAtMs + liveWindowTailMs;
  const broadcastNotStarted = hasSchedule && now < broadcastStartsAtMs;
  const broadcastExpired = hasSchedule && now > broadcastEndsAtMs;
  const broadcastEnabled = hasRival && hasSchedule && now >= broadcastStartsAtMs && now <= broadcastEndsAtMs;
  const liveEnabled = hasRival && !isFinal && broadcastEnabled;
  /*
    `finalEnabled` ya NO exige `!isFinal`, a proposito: es lo que permite corregir un resultado ya
    publicado. `resultEnabled` -que el partido tenga horario y que ese horario ya haya pasado- es el freno
    correcto, porque es exactamente cuando el resultado se puede cargar... o corregir.
    `liveEnabled` SI sigue exigiendolo: al marcador en vivo de un partido cerrado no se lo toca.
  */
  const finalEnabled = hasRival && resultEnabled(match, now);
  const canManage = Boolean(
    userId &&
    (
      effectiveRoles.includes("admin") ||
      match.created_by === userId ||
      ownedTeamIds.has(match.home_team_id) ||
      Boolean(match.away_team_id && ownedTeamIds.has(match.away_team_id))
    )
  );
  const minorFlowApproved = friendlySafety?.safety_status === "minors_authorized" && friendlySafety?.review_status === "approved";
  const streamSafetyReady = minorDeclaration === "no" || minorFlowApproved || (
    minorDeclaration === "yes" &&
    responsibleAdultName.trim().length >= 3 &&
    guardianConsentConfirmed &&
    organizationAuthorized &&
    privacyNoticeAccepted
  );
  const canManageBroadcastWindow = canManage && broadcastEnabled;
  const canOperateBroadcast = canManageBroadcastWindow && (minorDeclaration === "yes" ? minorFlowApproved : streamSafetyReady);
  // El canal, en la app que casi todos tienen. El panel de Studio no se puede abrir desde la app
  // comun (ver el comentario de `youtubeAppAndroid`), asi que el boton lleva al canal y el vivo
  // queda a la vista; la direccion y la clave para transmitir ya estan en este panel.
  const youtubeBroadcastHref = fulbitoLiveWatchUrl;
  const kickBroadcastHref = canOperateBroadcast ? kickStreamDashboardUrl : fulbitoKickChannelUrl;
  const youtubeBroadcastLabel = canOperateBroadcast ? "YouTube" : "Ver YouTube";
  // El boton dice lo que hace la persona, no el nombre de la plataforma: toca "Transmitir el partido" y
  // queda todo copiado para pegar en la app. Por que canal sale se explica abajo, en el panel.
  const kickBroadcastLabel = canOperateBroadcast ? "Transmitir el partido" : "Ver Kick";
  const homePlayers = players.filter((player) => player.team_id === match.home_team_id);
  const awayPlayers = match.away_team_id ? players.filter((player) => player.team_id === match.away_team_id) : [];
  const homeFormation = teamFormations.find((formation) => formation.team_id === match.home_team_id && formation.field_mode === match.field_mode)
    ?? teamFormations.find((formation) => formation.team_id === match.home_team_id)
    ?? null;
  const awayFormation = match.away_team_id
    ? teamFormations.find((formation) => formation.team_id === match.away_team_id && formation.field_mode === match.field_mode)
      ?? teamFormations.find((formation) => formation.team_id === match.away_team_id)
      ?? null
    : null;

  useEffect(() => {
    if (!userId || !canManage) return;
    let cancelled = false;

  async function loadFriendlySafety() {
      try {
        const { createSupabaseBrowserClient } = await import("@/lib/supabase/browser");
        const supabase = createSupabaseBrowserClient();
        const { data } = await supabase
          .from("friendly_match_stream_safety")
          .select("safety_status,review_status,guardian_consent_confirmed,guardian_consent_count")
          .eq("friendly_match_id", match.id)
          .maybeSingle();
        if (!cancelled && data) {
          const next = data as FriendlyStreamSafety;
          setFriendlySafety(next);
          /*
           * LA DECLARACION YA HECHA SE VUELVE A PONER EN PANTALLA.
           *
           * POR QUE ESTO ES UN ARREGLO Y NO UN DETALLE.
           *
           * Cuando se elige "No hay menores", la declaracion se guarda con el estado `no_minors`. La lista
           * de abajo solo miraba los estados de MENORES, asi que `no_minors` no estaba: al volver a abrir el
           * partido, la declaracion se daba por no hecha.
           *
           * Y `streamSafetyReady` depende de ella. Sin declaracion, TODOS los botones de transmitir quedan
           * apagados y el que organiza ve "Requiere seguridad" cada vez, como si nunca hubiera declarado
           * nada. Eso empujaba al camino viejo: con los botones apagados, lo unico que quedaba a mano era el
           * vivo oficial con su direccion y su clave -y la receta de Streamlabs-, justo lo que el dueno del
           * canal pidio no volver a ver.
           *
           * Un amistoso de chicos declarado sin menores es, casi siempre, un partido de adultos: la
           * declaracion se hace una vez y tiene que quedar hecha.
           */
          if (next.safety_status === "no_minors" && next.review_status === "approved") {
            setMinorDeclaration("no");
          } else if (next.safety_status === "minors_authorized" || next.safety_status === "needs_review" || next.safety_status === "minors_blocked") {
            setMinorDeclaration("yes");
          }
        }
      } catch {
        if (!cancelled) setFriendlySafety(null);
      }
    }
    loadFriendlySafety();
    return () => {
      cancelled = true;
    };
  }, [canManage, match.id, userId]);

  /*
   * ACA ESTABA LA RAZON DE "ABRO EL PARTIDO Y ME APARECE LA DIRECCION Y LA CLAVE".
   *
   * Si el amistoso ya tenia un vivo oficial, esta pantalla lo buscaba y abria sola el panel con la direccion
   * y la clave (mas la receta de Streamlabs). O sea: cada vez que el que organiza volvia a entrar, se
   * encontraba con las claves de su canal a la vista, aunque no las hubiera pedido.
   *
   * Ese camino ya no es el camino. La pantalla que transmite desde el telefono NO usa esta direccion ni esta
   * clave: entra al puente por `/api/live/puente/whip` y el puente reenvia el video al canal. Por eso no hace
   * falta buscarlo, ni mostrarlo, ni abrir nada: los dos botones de transmitir llevan derecho a la pantalla
   * del telefono.
   *
   * La ruta del servidor (`/api/live/events/auto-create`) queda intacta, por si algun dia se transmite desde
   * una computadora. Lo que se saca es la pantalla que le ponia las claves delante al operador.
   */

  async function saveScore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userId) return setMessage("Entra con Google para cargar el marcador.");
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const intent = submitter?.value === "final" ? "final" : "live";
    if (intent === "final" && !resultEnabled(match)) return setMessage("El resultado final se habilita despues del horario del partido.");
    const form = new FormData(event.currentTarget);
    const homeScore = Number(form.get("homeScore"));
    const awayScore = Number(form.get("awayScore"));
    if (!Number.isInteger(homeScore) || !Number.isInteger(awayScore) || homeScore < 0 || awayScore < 0) {
      return setMessage("Carga goles validos: numeros enteros desde 0.");
    }
    setPending(true);
    setMessage("");
    try {
      const { createSupabaseBrowserClient } = await import("@/lib/supabase/browser");
      const supabase = createSupabaseBrowserClient();
      const payload = intent === "final"
        ? { home_score: homeScore, away_score: awayScore, status: "final", result_locked_at: new Date().toISOString() }
        : { home_score: homeScore, away_score: awayScore, status: "result_pending", result_locked_at: null };
      /*
        `.select("id")` NO ES DECORACION: ES LA DIFERENCIA ENTRE GUARDAR Y CREER QUE GUARDASTE.

        Se auditaron las politicas de `friendly_matches` en Supabase el 07/10/2026. La unica politica de
        UPDATE deja escribir SOLO si sos admin, el creador del amistoso, o el dueno de alguno de los dos
        equipos. Y -esto es lo que importa- para cualquier otro usuario autenticado **la escritura afecta
        CERO filas y PostgREST devuelve exito, no un error**.

        Sin `.select()` no habia forma de distinguir "guarde" de "no me dejaron guardar": `error` venia
        null en los dos casos, la pantalla decia "Resultado final guardado" y recargaba. El resultado
        quedaba igual y la app afirmaba lo contrario. Es peor que un error, porque el error se ve.

        Con `.select("id")` la fila actualizada vuelve en `data`, y si vuelve vacia sabemos que no se
        escribio nada. Ahi si se le puede decir a la persona la verdad: quien tiene permiso para cargarlo.
      */
      const { data: guardadas, error } = await supabase
        .from("friendly_matches")
        .update(payload)
        .eq("id", match.id)
        .select("id");
      if (error) throw error;
      if (!guardadas || guardadas.length === 0) {
        /* No se recarga: si se recargara, la pantalla volveria con el marcador viejo y la persona creeria
           que el problema es de la pantalla. Se queda con el formulario abierto y el motivo a la vista. */
        setMessage("No se guardo. Solo puede cargar el resultado quien organiza el amistoso o es dueno de uno de los equipos.");
        return;
      }
      setMessage(intent === "final" ? "Resultado final guardado." : "Marcador en vivo actualizado.");
      window.setTimeout(() => window.location.reload(), intent === "final" ? 750 : 450);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo guardar el marcador.");
    } finally {
      setPending(false);
    }
  }

  /**
   * Pide la direccion, la clave y la grafica de Kick, y las deja copiadas.
   *
   * Es el "un toque" de Kick: Kick no tiene la conexion de YouTube, pero la direccion y la clave del
   * canal no rotan, asi que un solo toque ya deja todo en el portapapeles y el que transmite solo
   * tiene que abrir su app y pegar. Si el navegador no deja copiar sin otro toque (pasa en algunos
   * telefonos), queda el boton para copiar y el texto a la vista: nunca se pierde el dato.
   */
  async function prepararKick() {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/live/kick/ingest", {
        body: JSON.stringify({ friendlyMatchId: match.id, scheduledStartAt: match.scheduled_at ?? undefined }),
        headers: { "Content-Type": "application/json" },
        method: "POST"
      });
      const resultado = (await response.json().catch(() => ({}))) as {
        clave?: string;
        error?: string;
        grafica?: string;
        reason?: string;
        servidor?: string;
      };
      if (!response.ok || !resultado.servidor || !resultado.clave) {
        throw new Error(resultado.error ?? resultado.reason ?? "No se pudo preparar la transmision de Kick.");
      }
      const datos = { clave: resultado.clave, grafica: resultado.grafica ?? "", servidor: resultado.servidor };
      setKickDatos(datos);
      // El toque que faltaba: al preparar Kick queda TODO copiado, sin que nadie tenga que apretar otro boton.
      try {
        await navigator.clipboard.writeText(paqueteDeKick(datos));
        setKickCopiado("todo");
        setTimeout(() => setKickCopiado(""), 4000);
        setMessage("Listo: ya tenés copiada la dirección, la clave y la gráfica. Abrí tu app, pegá y dale al vivo.");
      } catch {
        setMessage("Kick listo. Tocá \"Copiar todo\" y pegalo en tu app de transmisión.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo preparar la transmision de Kick.");
    } finally {
      setPending(false);
    }
  }

  async function copiarDeKick(valor: string, etiqueta: string) {
    try {
      await navigator.clipboard.writeText(valor);
      setKickCopiado(etiqueta);
      setTimeout(() => setKickCopiado(""), 2000);
    } catch {
      setMessage("No se pudo copiar. Copialo a mano.");
    }
  }

  async function openBroadcastDashboard(url: string, label: string, appAndroid?: string) {
    if (!userId) return setMessage("Entra con Google para transmitir.");
    if (!streamSafetyReady) return setMessage("Completa la seguridad del vivo antes de abrir la transmision.");
    setStreamSafetyPending(true);
    setMessage("");
    try {
      const { createSupabaseBrowserClient } = await import("@/lib/supabase/browser");
      const supabase = createSupabaseBrowserClient();
      const containsMinors = minorDeclaration === "yes";
      if (containsMinors && !minorFlowApproved) {
        const { data, error } = await supabase.from("friendly_match_stream_safety").upsert({
          friendly_match_id: match.id,
          declared_by_user_id: userId,
          contains_minors: true,
          safety_status: "needs_review",
          review_status: "pending_review",
          responsible_adult_name: responsibleAdultName.trim() || null,
          guardian_consent_confirmed: false,
          organization_authorized: true,
          privacy_notice_accepted: true,
          chat_policy: "off",
          replay_policy: "blocked",
          declared_at: new Date().toISOString()
        }, { onConflict: "friendly_match_id" }).select("safety_status,review_status,guardian_consent_confirmed,guardian_consent_count").single();
        if (error) throw error;
        setFriendlySafety(data as FriendlyStreamSafety);
        setMessage("Hay menores: generá y enviá el link de autorizacion. El vivo se habilita cuando el admin lo aprueba.");
        return;
      }
      const { error } = await supabase.from("friendly_match_stream_safety").upsert({
        friendly_match_id: match.id,
        declared_by_user_id: userId,
        contains_minors: containsMinors,
        safety_status: containsMinors ? "minors_authorized" : "no_minors",
        review_status: "approved",
        responsible_adult_name: containsMinors ? responsibleAdultName.trim() : null,
        guardian_consent_confirmed: containsMinors,
        organization_authorized: containsMinors,
        privacy_notice_accepted: true,
        chat_policy: containsMinors ? "off" : "platform_default",
        replay_policy: "available",
        declared_at: new Date().toISOString()
      }, { onConflict: "friendly_match_id" });
      if (error) throw error;
      /**
       * En Android, si se indico una app, se le pide esa primero y Android cae en la web sola
       * cuando no esta instalada. Es el mismo comportamiento para todos los usuarios: no hay
       * nada que configurar por persona.
       */
      const enAndroid = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
      const destino = enAndroid && appAndroid ? buildAndroidAppIntentUrl(url, appAndroid) : url;
      window.open(destino, "_blank", "noopener,noreferrer");
      setMessage(`${label} abierto con declaracion de seguridad guardada.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo guardar la seguridad del vivo.");
    } finally {
      setStreamSafetyPending(false);
    }
  }

  /*
   * ACA VIVIA EL BOTON "TRANSMITIR EN FULBITO TV".
   *
   * Creaba el vivo oficial del amistoso y abria el panel con la direccion y la clave para pegarlas en
   * Streamlabs (o Larix, o OBS). Era el unico camino cuando el telefono no podia transmitir solo.
   *
   * Ya no hace falta: la pantalla del telefono entra al puente por `/api/live/puente/whip` y el puente
   * reenvia el video al canal. Un toque, y sin claves a la vista. La ruta del servidor
   * (`/api/live/events/auto-create`) queda como estaba, por si algun dia se transmite desde una computadora.
   */

  async function createConsentRequest() {
    if (!userId) return setMessage("Entra con Google para crear el consentimiento.");
    const participantLabel = consentParticipant.trim();
    if (participantLabel.length < 2) return setMessage("Carga el nombre, apodo o referencia del participante.");
    setStreamSafetyPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/stream-consents", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          targetType: "friendly_match",
          friendlyMatchId: match.id,
          participantLabel,
          guardianContact: consentContact,
          consentScope: ["live", "replay", "clips", "photo"]
        })
      });
      const result = await response.json() as { consentUrl?: string; whatsappUrl?: string; error?: string };
      if (!response.ok || !result.consentUrl) throw new Error(result.error || "No se pudo crear el link.");
      setConsentLink(result.consentUrl);
      setMessage("Link de autorizacion creado. Envialo por WhatsApp y espera la aprobacion admin.");
      if (result.whatsappUrl) window.open(result.whatsappUrl, "_blank", "noopener,noreferrer");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo crear el consentimiento.");
    } finally {
      setStreamSafetyPending(false);
    }
  }

  const blockedLiveCopy = !hasRival
    ? "Primero tiene que aceptar un rival."
    : !hasSchedule
      ? "Carga fecha y hora para habilitar el vivo."
      : broadcastNotStarted
        ? "El vivo se habilita 45 minutos antes del horario."
        : broadcastExpired
          ? "La ventana de vivo cerro 4 horas despues del horario."
          : "El marcador en vivo esta habilitado.";
  const blockedFinalCopy = !hasRival
    ? "Primero tiene que aceptar un rival."
    : "El resultado final se habilita despues del horario del partido.";
  const broadcastStatus = !hasRival
    ? "Esperando rival"
    : !hasSchedule
      ? "Horario a confirmar"
      : broadcastEnabled
        ? canManage
          ? minorDeclaration === "yes" && !minorFlowApproved
            ? friendlySafety?.review_status === "rejected" || friendlySafety?.review_status === "revoked" ? "Menores bloqueado" : "Menores a aprobar"
            : streamSafetyReady ? "Listo para transmitir" : "Requiere seguridad"
          : "Vivo disponible"
        : broadcastNotStarted
          ? "Se habilita 2 h antes"
          : "Ventana cerrada";
  const broadcastCopy = !hasRival
    ? "Cuando el rival acepta, este partido ya queda listo para anunciar el vivo."
    : !hasSchedule
      ? "Carga fecha y hora para activar YouTube/Kick alrededor del partido."
      : broadcastEnabled
        ? canManage
          ? minorDeclaration === "yes" && !minorFlowApproved
            ? "Con menores, primero envia el link de autorizacion y espera aprobacion admin. YouTube/Kick se habilitan despues."
            : streamSafetyReady
            ? "Un toque y queda todo copiado. Necesitas una app de transmision (Streamlabs u OBS) para pegarlos y salir al aire; Fulbito queda abierto para marcador y resultado."
            : "Antes de abrir el vivo, confirma si hay menores y quien es el adulto responsable."
          : "El partido esta en ventana de vivo. Abri el canal oficial para verlo."
        : broadcastNotStarted
          ? "Los botones se activan 45 minutos antes y quedan disponibles hasta 4 horas despues."
          : "La transmision del partido ya cerro; el resultado y replays quedan por separado.";
  const streamSafetyCopy = minorDeclaration === "yes"
      ? minorFlowApproved
        ? "Menores aprobado por admin: podes operar el vivo con chat controlado."
        : "Modo menores: requiere link de autorizacion y aprobacion admin antes de abrir el vivo."
    : minorDeclaration === "no"
      ? "Declaraste que no hay menores identificables en este amistoso."
      : "Elegí una declaracion para habilitar YouTube o Kick Live.";

  return (
    <section className="friendly-match-detail-console" aria-label="Detalle del amistoso">
      <header className="friendly-match-detail-console__head">
        {/* Vuelve a la lista de Partidos, asi que dice a donde vuelve. Decia "Agenda" -el nombre del bloque
            del inicio-, y desde el 07/10/2026 el dueño marco esa repeticion: "la parte de agenda se repite
            mucho". El icono sigue siendo el de la agenda: es la misma lista de partidos. */}
        <button className="friendly-match-detail-console__back" onClick={onBack} type="button">
          <CalendarDays size={16} />
          Partidos
        </button>
        <div>
          <span>{fieldModeCompactLabel(match.field_mode)} / {statusLabel(match.status, hasRival)}</span>
          <h2>{match.homeTeam?.name ?? "Local"} vs {match.awayTeam?.name ?? (hasRival ? "Visitante" : "Rival pendiente")}</h2>
          <p>{formatDate(match.scheduled_at)} / {match.venue?.name ?? "Cancha a confirmar"}</p>
        </div>
      </header>

      <div className="friendly-match-scoreboard">
        <button onClick={() => match.homeTeam && onOpenTeam(match.homeTeam.id)} type="button">
          <TeamBadge team={match.homeTeam} />
          <span>Local</span>
          <strong>{match.homeTeam?.short_name ?? "LOC"}</strong>
        </button>
        <em className={isFinal ? "is-final" : liveEnabled ? "is-live" : ""}>{scoreLabel(match)}</em>
        <button disabled={!match.awayTeam} onClick={() => match.awayTeam && onOpenTeam(match.awayTeam.id)} type="button">
          <TeamBadge team={match.awayTeam} />
          <span>Visitante</span>
          <strong>{match.awayTeam?.short_name ?? "VIS"}</strong>
        </button>
      </div>

      {/* La cabeza y el tablero NO van en ninguna pestaña: son la identidad del partido -quienes juegan y
          como va-, y tienen que verse siempre, en cualquier seccion en la que estes. */}
      <div className="friendly-detail-tabs" aria-label="Secciones del amistoso" role="tablist">
        <button aria-selected={pestana === "marcador"} onClick={() => setPestana("marcador")} role="tab" type="button">
          Marcador
        </button>
        <button aria-selected={pestana === "vivo"} onClick={() => setPestana("vivo")} role="tab" type="button">
          Vivo y replay
        </button>
        <button aria-selected={pestana === "ficha"} onClick={() => setPestana("ficha")} role="tab" type="button">
          Ficha
        </button>
      </div>

      <div hidden={pestana !== "marcador"}>
      <LiveScoreControl
        awayLabel={match.awayTeam?.short_name ?? "Visitante"}
        awayScore={match.away_score}
        canLoad={canManage && hasRival}
        homeLabel={match.homeTeam?.short_name ?? "Local"}
        homeScore={match.home_score}
        kind="friendly"
        matchId={match.id}
        resultLockedAt={match.result_locked_at}
        scheduledAt={match.scheduled_at}
        status={match.status}
      />
      </div>

      <div className="friendly-match-detail-console__meta" hidden={pestana !== "ficha"}>
        <article><CalendarDays size={16} /><span>Horario</span><strong>{formatDate(match.scheduled_at)}</strong></article>
        <article><MapPinned size={16} /><span>Cancha</span><strong>{match.venue?.name ?? "A confirmar"}</strong></article>
        <article><RadioTower size={16} /><span>Vivo</span><strong>{broadcastStatus}</strong></article>
      </div>

      <div className="friendly-match-detail-console__actions" hidden={pestana !== "ficha"}>
        <a href={shareHref(match)} rel="noreferrer" target="_blank">
          <Share2 size={16} />
          Compartir partido
        </a>
        {match.venue ? (
          <button onClick={() => onOpenVenue(match.venue?.id ?? "")} type="button">
            <MapPinned size={16} />
            Ver cancha
          </button>
        ) : null}
      </div>

      <section className={`friendly-broadcast-panel ${broadcastEnabled ? "is-live-ready" : "is-locked"}`} aria-label="Transmision del amistoso" hidden={pestana !== "vivo"}>
        <header>
          <RadioTower size={17} />
          <div>
            <span>Transmision</span>
            <strong>{broadcastStatus}</strong>
            <small>{broadcastCopy}</small>
          </div>
        </header>
        {/*
          LOS BOTONES DE CANAL SOLO CUANDO LA VENTANA ESTA ABIERTA.

          MEDIDO EN EL TELEFONO EL 07/10/2026, recorriendo el detalle completo del amistoso BN15 vs CRK:
          este bloque ocupaba unos 350 px dibujando DOS BOTONES GRANDES APAGADOS -YouTube y Kick, con el
          icono de "abrir afuera"- para un partido cuya ventana ya habia cerrado. Dos botones que no se
          pueden tocar ocupando media pantalla es la parte mas cara de los 3.296 px que mide el detalle,
          y es justo lo que el dueño describio como "un formulario gigante".

          NO SE PIERDE NINGUNA RAMA, Y SE PUEDE DEMOSTRAR. Las cuatro ramas de cada boton son:

            canManageBroadcastWindow && canOperateBroadcast && streamSafetyReady -> boton activo
            canManageBroadcastWindow && !(...)                                   -> boton esperando la
                                                                                    declaracion de seguridad
            !canManageBroadcastWindow && broadcastEnabled                        -> ENLACE para VER el vivo
            !canManageBroadcastWindow && !broadcastEnabled                       -> boton apagado

          `canManageBroadcastWindow` es `canManage && broadcastEnabled`, asi que las DOS PRIMERAS ramas ya
          exigen `broadcastEnabled`, y la TERCERA tambien lo exige por su cuenta. La unica rama alcanzable
          con la ventana cerrada es la CUARTA: el boton apagado, que no hace nada. Por eso el porton sobre
          `broadcastEnabled` apaga exactamente esa y ninguna otra -el que transmite sigue viendo sus
          botones, y el que mira sigue teniendo su enlace para ver el vivo-.

          Y LO QUE DECIA EL BOTON APAGADO YA ESTA DICHO ARRIBA: el encabezado del panel muestra el estado
          ("Ventana cerrada" o "Empieza a las...") y explica cuando se habilita. Sacarlo no quita
          informacion: quita el dibujo de un control que no existe.
        */}
        {broadcastEnabled ? (
        <div className="friendly-broadcast-actions friendly-broadcast-actions--split" aria-label={canOperateBroadcast ? "Acciones para transmitir el amistoso" : "Canales para ver el amistoso"}>
          {/*
            Los dos botones van al mismo lugar: la pantalla que transmite desde el telefono. Y los dos
            quedan HABILITADOS recien cuando eligieron la declaracion de seguridad del vivo: sin eso no se
            puede tocar ninguno (por eso se usa un boton y no un enlace: un enlace no se puede deshabilitar).
          */}
          {canManageBroadcastWindow ? (
            canOperateBroadcast && streamSafetyReady ? (
              /*
               * EL BOTON DE YOUTUBE TAMBIEN LLEVA A LA PANTALLA QUE TRANSMITE, IGUAL QUE EL DE KICK.
               *
               * Antes este boton decia "Proximamente" y estaba apagado aunque la declaracion de
               * seguridad estuviera hecha y aunque el que organiza pudiera transmitir. El motivo escrito
               * era que al canal le faltaba habilitar las transmisiones en vivo. Ese motivo vencio: el
               * canal esta autorizado y andando (hoy mismo se creo una transmision real ahi) y el puente
               * tiene su camino de salida (`celular-youtube`). Dejarlo apagado no protegia a nadie: le
               * sacaba al partido la mitad de su alcance, y encima le mentia al que organiza, que veia
               * "proximamente" en algo que ya funcionaba.
               *
               * Sigue pidiendo la declaracion de seguridad del vivo, igual que Kick: los dos medios se
               * habilitan con lo mismo.
               */
              <button
                aria-label="Transmitir el partido en YouTube desde este teléfono"
                className="friendly-broadcast-action friendly-broadcast-action--youtube"
                disabled={yendoA !== null}
                onClick={() => irATransmitir("youtube")}
                type="button"
              >
                <span className="friendly-broadcast-action__rotulo">Transmitir</span>
                <YouTubeGlyph />
                {yendoA === "youtube" ? <span aria-hidden="true" className="friendly-broadcast-action__cargando" /> : null}
              </button>
            ) : (
              <button
                aria-label="Transmitir el partido en YouTube"
                className="friendly-broadcast-action friendly-broadcast-action--youtube"
                // Sin la declaracion de seguridad no se habilita ninguno de los dos medios de transmision.
                disabled={!streamSafetyReady || streamSafetyPending}
                onClick={() => irATransmitir("youtube")}
                title="Se habilita al elegir la declaración de seguridad del vivo"
                type="button"
              >
                <YouTubeGlyph />
                <span>Transmitir el partido en YouTube</span>
              </button>
            )
          ) : broadcastEnabled ? (
            <a aria-label="Abrir vivo de Fulbito en YouTube" className="friendly-broadcast-action friendly-broadcast-action--youtube" href={youtubeBroadcastHref} rel="noreferrer" target="_blank">
              <YouTubeGlyph />
              <span>Ver el partido en YouTube</span>
              <ExternalLink size={15} />
            </a>
          ) : (
            <button aria-label="YouTube se habilita dentro de la ventana del partido" className="friendly-broadcast-action friendly-broadcast-action--youtube" disabled type="button">
              <YouTubeGlyph />
              <span>YouTube</span>
              <ExternalLink size={15} />
            </button>
          )}
          {canManageBroadcastWindow ? (
            canOperateBroadcast && streamSafetyReady ? (
              /*
               * El boton de Kick ES la pantalla nueva, y solo se puede tocar con la declaracion de
               * seguridad hecha: toca y sale al aire desde este mismo telefono. Kick sigue estando detras
               * (el puente le reenvia el video al canal), pero nadie ve claves ni direcciones.
               */
              <button
                aria-label="Transmitir el partido en Kick desde este teléfono"
                className="friendly-broadcast-action friendly-broadcast-action--kick"
                disabled={yendoA !== null}
                onClick={() => irATransmitir("kick")}
                type="button"
              >
                <span className="friendly-broadcast-action__rotulo">Transmitir</span>
                <KickGlyph />
                {yendoA === "kick" ? <span aria-hidden="true" className="friendly-broadcast-action__cargando" /> : null}
              </button>
            ) : (
              <button
                aria-label="Transmitir el partido en Kick"
                className="friendly-broadcast-action friendly-broadcast-action--kick"
                // Sin la declaracion de seguridad no se habilita ninguno de los dos medios de transmision.
                disabled={!streamSafetyReady || streamSafetyPending}
                onClick={() => openBroadcastDashboard(kickStreamDashboardUrl, "Kick Live")}
                title="Se habilita al elegir la declaración de seguridad del vivo"
                type="button"
              >
                <KickGlyph />
                <span>Transmitir el partido en Kick</span>
              </button>
            )
          ) : broadcastEnabled ? (
            <a aria-label="Abrir canal de Fulbito en Kick" className="friendly-broadcast-action friendly-broadcast-action--kick" href={kickBroadcastHref} rel="noreferrer" target="_blank">
              <KickGlyph />
              <span>{kickBroadcastLabel}</span>
              <ExternalLink size={15} />
            </a>
          ) : (
            <button aria-label="Kick se habilita dentro de la ventana del partido" className="friendly-broadcast-action friendly-broadcast-action--kick" disabled type="button">
              <KickGlyph />
              <span>Kick</span>
              <ExternalLink size={15} />
            </button>
          )}
          </div>
        ) : null}
          {/*
            Aca vivia el camino de OBS/Streamlabs: la direccion, la clave, la grafica y los botones para
            copiarlas. El dueno del canal lo saco de la vista porque eran demasiadas cosas juntas (boton de
            YouTube, boton de transmitir, OBS, Streamlabs y los datos) y ya no hace falta: el boton de Kick
            de arriba transmite desde el telefono sin pegar nada. Lo que quedo de ese camino es la ruta del
            API (/api/live/kick/ingest), por si algun dia se necesita desde una computadora.
          */}

          {/*
            Aca estaba la receta de "desde una computadora, abri YouTube Studio, Transmitir en vivo,
            Camara" (la unica forma de YouTube sin instalar nada). El dueno del canal la saco: no quiere
            computadora. La idea es que YouTube salga con el MISMO metodo que Kick (telefono -> puente ->
            canal), asi que esa letra ya no va.
          */}
          {canManageBroadcastWindow ? (
            <p className="friendly-broadcast-simple">
              <b>Los dos medios usan el mismo método:</b> desde este teléfono, sin computadora. YouTube se
              habilita al conectar el canal.
            </p>
          ) : null}
           {/*
             Aca estaba el boton "Transmitir en Fulbito TV" y, al lado, el panel que abria con la DIRECCION y
             la CLAVE del canal (mas la receta de Streamlabs). Era el camino viejo: crear el vivo oficial,
             copiar la direccion y la clave, y pegarlas en otra aplicacion.

             Se saco por pedido del dueno del canal: el que filma no tiene que ver claves ni direcciones. Los
             dos botones de arriba (YouTube y Kick) llevan derecho a la pantalla que transmite desde el
             telefono, que entra al puente por `/api/live/puente/whip` sin que nadie copie nada.
           */}
        {/* Con el resultado final cerrado ya no hay nada que preparar: no se muestra mas el formulario. */}
        {canManage && broadcastEnabled && !isFinal ? (
          <section className="friendly-stream-safety" aria-label="Seguridad para transmitir el amistoso">
            <header>
              <ShieldCheck size={15} />
              <strong>Seguridad del vivo</strong>
              <span>{streamSafetyCopy}</span>
            </header>
            {/*
              Las dos declaraciones, como dos botones grandes: son EL paso que habilita transmitir. Se
              toca una y quedan habilitados YouTube y Kick. Se saca la letra chica que confundia.
            */}
            <p className="friendly-stream-safety__paso">Elegí una para habilitar YouTube y Kick</p>
            <div className="friendly-stream-safety__choice" role="radiogroup" aria-label="Declaracion de menores">
              <label className={minorDeclaration === "no" ? "is-elegido" : undefined}>
                <input checked={minorDeclaration === "no"} name="friendlyMinorDeclaration" onChange={() => setMinorDeclaration("no")} type="radio" />
                <ShieldCheck aria-hidden="true" size={18} />
                <b>No hay menores</b>
                <small>En este amistoso juegan solo mayores.</small>
              </label>
              <label className={minorDeclaration === "yes" ? "is-elegido" : undefined}>
                <input checked={minorDeclaration === "yes"} name="friendlyMinorDeclaration" onChange={() => setMinorDeclaration("yes")} type="radio" />
                <ShieldCheck aria-hidden="true" size={18} />
                <b>Hay menores autorizados</b>
                <small>Con autorización de imagen y voz.</small>
              </label>
            </div>
            {minorDeclaration === "yes" ? (
              <div className="friendly-stream-safety__minor">
                <input
                  maxLength={120}
                  onChange={(event) => setResponsibleAdultName(event.target.value)}
                  placeholder="Adulto responsable"
                  value={responsibleAdultName}
                />
                <label>
                  <input checked={guardianConsentConfirmed} onChange={(event) => setGuardianConsentConfirmed(event.target.checked)} type="checkbox" />
                  Tengo autorizacion de imagen/voz.
                </label>
                <label>
                  <input checked={organizationAuthorized} onChange={(event) => setOrganizationAuthorized(event.target.checked)} type="checkbox" />
                  La organizacion habilito el vivo.
                </label>
                <label>
                  <input checked={privacyNoticeAccepted} onChange={(event) => setPrivacyNoticeAccepted(event.target.checked)} type="checkbox" />
                  Acepto modo protegido de menores.
                </label>
                <div className="friendly-stream-consent-tools">
                  <input
                    maxLength={140}
                    onChange={(event) => setConsentParticipant(event.target.value)}
                    placeholder="Participante a autorizar"
                    value={consentParticipant}
                  />
                  <input
                    maxLength={140}
                    onChange={(event) => setConsentContact(event.target.value)}
                    placeholder="WhatsApp del responsable"
                    value={consentContact}
                  />
                  <button disabled={streamSafetyPending} onClick={createConsentRequest} type="button">
                    Crear link WhatsApp
                  </button>
                  {consentLink ? <a href={consentLink} rel="noreferrer" target="_blank">Abrir consentimiento</a> : null}
                </div>
              </div>
            ) : null}
          </section>
        ) : null}
      </section>

      {/*
        El replay del amistoso, entre la transmision y la operacion del partido: es lo que queda cuando
        el vivo ya paso. Hasta hoy no existia NINGUN lugar donde cargar el replay de un amistoso -el
        unico formulario vivia en la pantalla de un partido de torneo-, asi que el vivo de un amistoso
        quedaba sin video para siempre. Ver `components/friendly-replay.tsx`.
      */}
      <div hidden={pestana !== "vivo"}>
      <FriendlyReplay
        canManage={canManage}
        matchId={match.id}
        title={`${match.homeTeam?.short_name ?? "Local"} vs ${match.awayTeam?.short_name ?? "Visitante"}`}
      />
      </div>

      {/* `|| corrigiendo` es lo que abre este mismo formulario para arreglar un resultado ya publicado: se
          reusa el que ya existe, no se agrega otro -dos formularios para el mismo dato es como se
          desincronizan dos pantallas-. */}
      {canManage && hasRival && (!isFinal || corrigiendo) ? (
        <form className="friendly-live-score-form" hidden={pestana !== "marcador"} onSubmit={saveScore}>
          <header>
            <span>{isFinal ? "Corregir el resultado" : "Operar partido"}</span>
            <strong>{isFinal ? "Resultado final" : "Marcador en vivo y resultado final"}</strong>
            <small>
              {isFinal
                ? "Cambia el marcador y volvelo a guardar: la tabla y las fichas se actualizan solas."
                : "Durante el partido actualizas goles. Cuando termina, guardas el final y queda bloqueado."}
            </small>
          </header>
          <label>
            <span>{match.homeTeam?.short_name ?? "LOC"}</span>
            <input defaultValue={match.home_score ?? 0} inputMode="numeric" min={0} name="homeScore" type="number" />
          </label>
          <label>
            <span>{match.awayTeam?.short_name ?? "VIS"}</span>
            <input defaultValue={match.away_score ?? 0} inputMode="numeric" min={0} name="awayScore" type="number" />
          </label>
          {/*
            "Actualizar en vivo" NO se dibuja con el partido cerrado: el marcador en vivo es el REGISTRO de
            lo que paso durante la transmision -alimenta el overlay y los clips-, y un registro no se
            reescribe. Lo que si se puede es corregir el RESULTADO, que es otro dato. Dejarlo dibujado y
            apagado seria el mismo boton muerto que se saco del control del marcador.
          */}
          {isFinal ? null : (
            <button disabled={pending || !liveEnabled} name="intent" type="submit" value="live">
              {pending ? "Guardando" : "Actualizar en vivo"}
            </button>
          )}
          <button disabled={pending || !finalEnabled} name="intent" type="submit" value="final">
            {isFinal ? "Guardar la correccion" : "Guardar resultado final"}
          </button>
          {isFinal ? (
            <button disabled={pending} onClick={() => setCorrigiendo(false)} type="button">
              Cancelar
            </button>
          ) : null}
          {!isFinal && (!liveEnabled || !finalEnabled) ? <p>{liveEnabled ? blockedFinalCopy : blockedLiveCopy}</p> : null}
        </form>
      ) : isFinal ? (
        <section className="friendly-final-result-card" hidden={pestana !== "marcador"}>
          <BadgeCheck size={18} />
          <div>
            <span>Resultado final</span>
            <strong>{scoreLabel(match)}</strong>
            <small>El resultado ya quedo publicado para compartir.</small>
          </div>
          {canManage && finalEnabled ? (
            <button className="friendly-final-result-card__corregir" onClick={() => setCorrigiendo(true)} type="button">
              Corregir resultado
            </button>
          ) : null}
        </section>
      ) : null}

      {message ? <p className="console-message">{message}</p> : null}

      {/*
        Eliminar el amistoso, al final y bien abajo: es la salida para un partido cargado por error.
        Pide dos toques y, mientras esta armado, avisa en rojo que va a borrar.
      */}
      {canManage ? (
        <div className="friendly-match-delete" hidden={pestana !== "ficha"}>
          <button
            className={confirmarBorrado ? "is-confirmando" : undefined}
            disabled={pending}
            onClick={() => void eliminarAmistoso()}
            type="button"
          >
            {confirmarBorrado ? "¿Seguro? Tocar de nuevo para eliminar" : "Eliminar amistoso"}
          </button>
        </div>
      ) : null}

      {/*
        LOS PLANTELES, DETRAS DE UN TOQUE.

        MEDIDO EN EL TELEFONO EL 07/10/2026: este bloque ocupaba 269 px de los 3.403 del detalle. Con los
        planteles completos -la tarjeta lista hasta 8 jugadores por lado- pasa de 450. El dueño lo marco
        como una de las cosas "que estan de mas" de la pantalla.

        NO SE SACA, SE PLIEGA. "Formaciones" es una funcion del producto, y el plantel del RIVAL no esta en
        ningun otro lado: la pestana Equipo muestra el tuyo. Borrarlo perderia ese dato. Plegado, cerrado
        cuesta un renglon y sigue estando a un toque.

        ES EL MISMO PATRON QUE YA USA LA APP: la pestana Equipo pliega el plantel con un `<details>` y un
        `<summary>` que dice "Ver plantel" (`.team-roster-admin`). No se invento nada nuevo.

        Y SI NO HAY JUGADORES, NO SE DIBUJA: antes mostraba dos tarjetas vacias diciendo "Sin jugadores
        cargados para mostrar", que es gastar pantalla para no decir nada.
      */}
      {homePlayers.length || awayPlayers.length ? (
        <details className="friendly-match-planteles" hidden={pestana !== "ficha"}>
          <summary>Ver los planteles</summary>
          <section className="friendly-match-lineups">
            <LineupSummary formation={homeFormation} players={homePlayers} team={match.homeTeam} />
            <LineupSummary formation={awayFormation} players={awayPlayers} team={match.awayTeam} />
          </section>
        </details>
      ) : null}
    </section>
  );
}
