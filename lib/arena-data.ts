import { attachFriendlyRelations, attachMatchRelations, demoArenaData } from "@/lib/demo";
/*
  Las posiciones que ve la app salian de `lib/demo`. Era la quinta copia del mismo calculo, y la mas
  silenciosa: dejaba que la app, el portal publico y el avance de llaves tuvieran cada uno su propia
  tabla, asi que con los mismos partidos dos pantallas podian mostrar ordenes distintos.
  Ahora sale del motor unico, igual que las otras tres.
*/
/*
  ── QUE EQUIPOS TIENEN EQUIPO PRO: UNA SOLA PUERTA (16/10/2026) ───────────────────────────────────────

  La regla vivia escrita aca adentro y, distinta, tambien en `components/arena-actions.tsx`. Ahora sale
  de `lib/beneficios-de-equipo.ts`, que es el unico lugar que responde la pregunta. El porque del archivo
  esta escrito alla, entero.
*/
import { equiposConProActivo, esBeneficioDeEquipoVigente } from "@/lib/beneficios-de-equipo";
import { esEscudoGenerado } from "@/lib/escudo-generado";
import { planesQueLaCuentaYaUso } from "@/lib/payments";
import { computeStandings } from "@/lib/standings";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AccountEntitlement, AdCampaign, AppFeatureFlag, AppRole, ArenaData, ArenaFichaReutilizable, ArenaMatch, ArenaPlayer, ArenaTeam, ArenaTeamFormation, ArenaTournament, ArenaTournamentDraw, ArenaTournamentTeam, ArenaVenue, BillingPlanSetting, BillingPromotion, FriendlyMatch, LegalAcceptance, LiveReplayClip, LiveStreamChannel, LiveStreamEvent, LiveStreamPermission, MatchEvent, PaymentMessage, PaymentRequest, PlayerSuspension, SessionUser, SupportMessage, SupportTicket, TournamentDocument, TournamentPost, TournamentSponsor, TournamentStaff, UserNotification } from "@/lib/types";

type TournamentTeamRow = {
  tournament_id: string;
  team_id: string;
  group_code: string | null;
  seed: number | null;
  status: string;
  created_at?: string;
};

type InviteLinkResolution = {
  id: string;
  kind: "tournament_team" | "team_player";
  tournament_id: string | null;
  team_id: string | null;
  expires_at: string | null;
  max_uses: number | null;
  use_count: number;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function emptyUserArenaData(user: SessionUser | null): ArenaData {
  return {
    source: "supabase",
    configured: true,
    user,
    activeTournament: null,
    tournaments: [],
    tournamentPosts: [],
    tournamentDocuments: [],
    tournamentSponsors: [],
    tournamentStaff: [],
    matchEvents: [],
    playerSuspensions: [],
    tournamentDraws: [],
    tournamentTeams: [],
    teamFormations: [],
    venues: [],
    teams: [],
    players: [],
    miFicha: null,
    matches: [],
    friendlyMatches: [],
    standings: [],
    paymentRequests: [],
    paymentMessages: [],
    supportTickets: [],
    supportMessages: [],
    legalAcceptances: [],
    entitlements: [],
    equiposConPro: [],
    billingPlans: [],
    billingPromotions: [],
    userNotifications: [],
    adCampaigns: [],
    liveChannels: [],
    livePermissions: [],
    liveEvents: [],
    replayClips: [],
    featureFlags: []
  };
}

export async function getArenaData({ joinCode, inviteCode, friendlyCode, teamCode, tournamentId }: { joinCode?: string; inviteCode?: string; friendlyCode?: string; teamCode?: string; tournamentId?: string } = {}): Promise<ArenaData> {
  const env = getSupabaseEnv();
  const supabase = await createSupabaseServerClient();
  if (!env.configured || !supabase) {
    return { ...demoArenaData, configured: false };
  }

  let sessionUser: SessionUser | null = null;
  const normalizedJoinCode = joinCode?.trim().slice(0, 140) || "";
  const normalizedInviteCode = inviteCode?.trim().slice(0, 180) || "";
  const normalizedFriendlyCode = friendlyCode?.trim().slice(0, 180) || "";
  const normalizedTeamCode = teamCode?.trim().slice(0, 140) || "";
  const normalizedTournamentId = tournamentId?.trim().slice(0, 80) || "";

  try {
    /*
     * LAS DOS PRIMERAS PREGUNTAS VAN JUNTAS, NO UNA ATRAS DE LA OTRA.
     *
     * Resolver la sesion y resolver el link de invitacion no dependen entre si, pero estaban en serie:
     * primero se le preguntaba a Supabase quien es el usuario y recien despues se preguntaba por el
     * codigo. Son dos viajes de red que se pueden hacer al mismo tiempo, y cada viaje a esta base
     * cuesta: en el propio reporte de consultas del proyecto, una consulta interna suya promedia
     * 594 ms. En serie se pagan los dos; en paralelo, uno.
     *
     * El try/catch de afuera sigue igual: si cualquiera de las dos falla, el error cae donde caia
     * antes. Y sin codigo de invitacion el resultado es el mismo de siempre (lista vacia).
     */
    const [authResult, inviteResult] = await Promise.all([
      supabase.auth.getUser(),
      normalizedInviteCode
        ? supabase.rpc("resolve_invite_link", { invite_code: normalizedInviteCode })
        : Promise.resolve({ data: [] as InviteLinkResolution[] | null })
    ]);
    const user = authResult.data.user;
    sessionUser = user
      ? {
          id: user.id,
          email: user.email,
          name: user.user_metadata?.full_name ?? user.user_metadata?.name ?? user.email?.split("@")[0],
          avatarUrl: user.user_metadata?.avatar_url,
          roles: ["player"]
        }
      : null;

    const emptyResult = Promise.resolve({ data: [] });
    const inviteRows = ((inviteResult.data ?? []) as InviteLinkResolution[]);
    const resolvedInvite = inviteRows[0] ?? null;
    if (normalizedInviteCode && !resolvedInvite) {
      return emptyUserArenaData(sessionUser);
    }
    const effectiveJoinCode = resolvedInvite?.tournament_id ?? normalizedJoinCode;
    const effectiveTeamCode = resolvedInvite?.team_id ?? normalizedTeamCode;

    if (!user && !effectiveJoinCode && !effectiveTeamCode && !normalizedFriendlyCode) {
      const [tournamentsResult, venuesResult, billingPlansResult, billingPromotionsResult, adCampaignsResult, liveChannelsResult, featureFlagsResult] = await Promise.all([
        supabase.from("tournaments").select("*").order("created_at", { ascending: false }).limit(1),
        /* E3 (fase 4): la tarjeta "Canchas" de la portada es la unica que no pide login; le devolvemos las sedes. */
        supabase.from("venues").select("*").order("created_at", { ascending: false }).limit(200),
        supabase.from("billing_plan_settings").select("*").eq("is_active", true).order("sort_order", { ascending: true }),
        supabase.from("billing_promotions").select("*").order("created_at", { ascending: false }).limit(12),
        supabase.from("ad_campaigns").select("*").in("placement", ["arena_led", "sponsor_splash", "both"]).order("sort_order", { ascending: true }).order("created_at", { ascending: false }).limit(8),
        supabase.from("live_stream_channels").select("*").order("created_at", { ascending: true }).limit(2),
        supabase.from("app_feature_flags").select("*")
      ]);
      const activeTournament = ((tournamentsResult.data ?? []) as ArenaTournament[])[0] ?? null;
      return {
        source: "supabase",
        configured: true,
        user: null,
        activeTournament,
        tournaments: activeTournament ? [activeTournament] : [],
        tournamentPosts: [],
        tournamentDocuments: [],
        tournamentSponsors: [],
        tournamentStaff: [],
        matchEvents: [],
        playerSuspensions: [],
        tournamentDraws: [],
        tournamentTeams: [],
        teamFormations: [],
        venues: (venuesResult.data ?? []) as ArenaVenue[],
        teams: [],
        players: [],
        /* Sin sesion no hay ninguna ficha que precargar: aca no hay persona detras. */
        miFicha: null,
        matches: [],
        friendlyMatches: [],
        standings: [],
        paymentRequests: [],
        paymentMessages: [],
        supportTickets: [],
        supportMessages: [],
        legalAcceptances: [],
        entitlements: [],
        equiposConPro: [],
        billingPlans: (billingPlansResult.data ?? []) as BillingPlanSetting[],
        billingPromotions: (billingPromotionsResult.data ?? []) as BillingPromotion[],
        userNotifications: [],
        adCampaigns: (adCampaignsResult.data ?? []) as AdCampaign[],
        liveChannels: (liveChannelsResult.data ?? []) as LiveStreamChannel[],
        livePermissions: [],
        liveEvents: [],
        replayClips: [],
        featureFlags: (featureFlagsResult.data ?? []) as AppFeatureFlag[]
      };
    }

    const tournamentQuery = effectiveJoinCode
      ? uuidPattern.test(effectiveJoinCode)
        ? supabase.from("tournaments").select("*").eq("id", effectiveJoinCode).limit(1)
        : supabase.from("tournaments").select("*").eq("slug", effectiveJoinCode).limit(1)
      : supabase.from("tournaments").select("*").order("created_at", { ascending: false }).limit(user ? 50 : 1);
    /*
      P0.3 · EL ENLACE DEL AMISTOSO SE RESUELVE POR FUNCION, NO LEYENDO LA TABLA (11/10/2026).

      Antes esta consulta filtraba la tabla por `invite_code`. Como la politica de lectura era publica
      (`using (true)` sin `to`), cualquiera sin sesion podia listar TODOS los amistosos y quedarse con
      todos los codigos. La funcion `resolver_amistoso_por_codigo` hace exactamente la misma busqueda
      pero con `security definer`: devuelve el amistoso unicamente si le pasas el codigo, en cualquier
      estado. Asi el enlace sigue funcionando igual para quien lo recibe y la tabla deja de ser un
      listado.
    */
    const friendlyQuery = normalizedFriendlyCode
      ? supabase.rpc("resolver_amistoso_por_codigo", { codigo: normalizedFriendlyCode })
      : supabase.from("friendly_matches").select("*").order("scheduled_at", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false }).limit(user ? 80 : 12);
    const [rolesResult, tournamentsResult, venuesResult, teamsResult, playersResult, teamFormationsResult, matchesResult, friendlyMatchesResult, tournamentTeamsResult, tournamentPostsResult, tournamentDocumentsResult, tournamentSponsorsResult, tournamentStaffResult, matchEventsResult, playerSuspensionsResult, tournamentDrawsResult, paymentRequestsResult, paymentMessagesResult, supportTicketsResult, supportMessagesResult, legalAcceptancesResult, entitlementsResult, billingPlansResult, billingPromotionsResult, userNotificationsResult, adCampaignsResult, liveChannelsResult, livePermissionsResult, liveEventsResult, replayClipsResult, featureFlagsResult, misEquiposMiosResult, misFichasMiasResult, miPerfilResult, equiposHeredados, equiposProVisibles] = await Promise.all([
      user ? supabase.from("user_roles").select("role").eq("user_id", user.id) : Promise.resolve({ data: [] }),
      tournamentQuery,
      /* SE LEVANTO EL TECHO DEL DIRECTORIO DE CANCHAS: 40 sin sesion y 240 con sesion dejaban el
         directorio corto apenas pasaran de un barrio. Ahora entran 200 y 600.

         Y SE DICE LO QUE ESTO NO RESUELVE: 600 no es "miles". Un directorio de miles de canchas no se
         arregla subiendo un numero, porque cada fila viaja entera al telefono y el costo crece con
         ella: lo que hace falta es paginar de a poco y dibujar solo lo que se ve (virtualizacion).
         Se sube a 600 porque es un techo real y honesto para el tamaño que va a tener esto el primer
         año; el dia que haya miles, el limite tiene que dejar de existir y la lista tiene que pedir
         por paginas. El MAPA ya escala solo: ahora agrupa en vez de dibujar una chinche por cancha. */
      supabase.from("venues").select("*").order("created_at", { ascending: false }).limit(user ? 600 : 200),
      supabase.from("teams").select("*").order("created_at", { ascending: false }).limit(user ? 360 : 80),
      supabase.from("team_members").select("*").order("team_id", { ascending: true }).order("jersey_number", { ascending: true, nullsFirst: false }).limit(user ? 1400 : 240),
      supabase.from("team_formation_settings").select("*").limit(user ? 420 : 120),
      supabase.from("matches").select("*").order("scheduled_at", { ascending: true }).limit(user ? 800 : 80),
      friendlyQuery,
      user || effectiveJoinCode ? supabase.from("tournament_teams").select("tournament_id,team_id,group_code,seed,status,created_at") : emptyResult,
      user || effectiveJoinCode ? supabase.from("tournament_posts").select("*").order("pinned", { ascending: false }).order("published_at", { ascending: false, nullsFirst: false }).limit(user ? 240 : 40) : emptyResult,
      user || effectiveJoinCode ? supabase.from("tournament_documents").select("*").order("created_at", { ascending: false }).limit(user ? 240 : 40) : emptyResult,
      user || effectiveJoinCode ? supabase.from("tournament_sponsors").select("*").order("starts_at", { ascending: false, nullsFirst: false }).limit(user ? 240 : 40) : emptyResult,
      user ? supabase.from("tournament_staff").select("*").order("created_at", { ascending: false }).limit(240) : emptyResult,
      user || effectiveJoinCode ? supabase.from("match_events").select("*").order("created_at", { ascending: true }).limit(user ? 1200 : 240) : emptyResult,
      user || effectiveJoinCode ? supabase.from("player_suspensions").select("*").order("created_at", { ascending: false }).limit(user ? 400 : 80) : emptyResult,
      user || effectiveJoinCode ? supabase.from("tournament_draws").select("*").order("created_at", { ascending: false }) : emptyResult,
      user ? supabase.from("payment_requests").select("*").eq("requester_id", user.id).order("created_at", { ascending: false }).limit(12) : emptyResult,
      user ? supabase.from("payment_messages").select("*").order("created_at", { ascending: true }).limit(80) : emptyResult,
      user ? supabase.from("support_tickets").select("*").order("last_message_at", { ascending: false }).limit(20) : emptyResult,
      user ? supabase.from("support_messages").select("*").order("created_at", { ascending: true }).limit(120) : emptyResult,
      user ? supabase.from("legal_acceptances").select("*").eq("user_id", user.id).order("accepted_at", { ascending: false }).limit(20) : emptyResult,
      user ? supabase.from("account_entitlements").select("*").eq("owner_id", user.id).order("created_at", { ascending: false }).limit(80) : emptyResult,
      supabase.from("billing_plan_settings").select("*").eq("is_active", true).order("sort_order", { ascending: true }),
      supabase.from("billing_promotions").select("*").order("created_at", { ascending: false }).limit(80),
      user ? supabase.from("user_notifications").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(40) : emptyResult,
      supabase.from("ad_campaigns").select("*").in("placement", ["arena_led", "sponsor_splash", "both"]).order("sort_order", { ascending: true }).order("created_at", { ascending: false }).limit(32),
      supabase.from("live_stream_channels").select("*").order("created_at", { ascending: true }),
      user ? supabase.from("live_stream_permissions").select("*").order("created_at", { ascending: false }) : emptyResult,
      supabase.from("live_stream_events").select("*").order("scheduled_start_at", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false }).limit(user ? 120 : 20),
      supabase.from("live_replay_clips").select("*").order("sort_order", { ascending: true }).order("starts_at_seconds", { ascending: true }).limit(user ? 600 : 120),
      supabase.from("app_feature_flags").select("*").limit(80),
      /*
        ── P0.1 · LO PROPIO NO DEPENDE DEL RECORTE ──────────────────────────────────────────────

        Estas dos consultas preguntan por IDENTIDAD, sin ventana y sin recorte: los equipos que la
        persona tiene y las fichas que son suyas. Van aca adentro, en el mismo `Promise.all`, porque no
        dependen de ninguna otra: se pagan en el mismo viaje de red que el resto (agregar consultas en
        paralelo no agrega tiempo, agregar una ronda si).

        El porque esta escrito entero abajo, donde se usan.
      */
      user ? supabase.from("teams").select("*").eq("owner_id", user.id) : emptyResult,
      user ? supabase.from("team_members").select("*").eq("profile_id", user.id) : emptyResult,
      /*
        ── MI PERFIL, PARA PRECARGAR MI FICHA (16/10/2026) ──────────────────────────────────────────

        El pedido del dueño: "la ficha del jugador queda siempre en la app... para que si otro equipo lo
        invita a jugar no necesite estar cargando siempre su ficha". Esta lectura es la mitad DURABLE de
        eso: el nombre y el puesto viven en `profiles` -la identidad es de la persona, no del equipo-, asi
        que sobreviven a que se borre el club.

        VA CON `select("*")` A PROPOSITO. La migracion `20261016190000` agrega `alias` y `jersey_number`, y
        pedir columnas que todavia no existen haria fallar la consulta ENTERA -el nombre incluido-, que es
        justo lo que hoy funciona. Con `*` la fila vuelve igual y lo unico que falta es lo que aun no se
        agrego: se degrada, no se rompe.

        Va dentro del mismo `Promise.all`: es una consulta mas en el mismo viaje de red, no una ronda nueva.
      */
      user ? supabase.from("profiles").select("*").eq("id", user.id) : emptyResult,
      /*
        ── LA HERENCIA PRO DEL JUGADOR INVITADO (16/10/2026) ────────────────────────────────────────

        Un equipo paga Equipo Pro e invita a sus jugadores. El jugador tiene que poder subir su foto y ver
        el plantel -porque el equipo YA PAGO-, y lo unico que NO hereda es el poder de crear otro equipo
        Pro. Esa diferencia se resuelve aca: se SUMAN a los equipos PRO propios los equipos que la base
        reconoce como PRO PARA ESTA PERSONA, incluidos aquellos donde es JUGADOR y no dueno.

        La fuente es `public.equipos_con_pro_del_usuario()` (migracion `20261016150000`): una funcion con
        `security definer` que devuelve SOLO identificadores de equipo -no fechas, no pagos-, porque el
        jugador raso no puede leer la fila de `account_entitlements` de su propio club. Va en el mismo
        `Promise.all` que todo lo demas, sin argumentos: es una sola consulta y no agrega una ronda de red.

        DEGRADACION OBLIGATORIA, Y POR QUE. Si esta funcion todavia no existe en la base, o si la lectura
        falla, la pagina tiene que renderizar EXACTAMENTE como hoy, con los beneficios propios y nada mas.
        Un fallo de lectura no puede tumbar la app -regla de la casa: no tengamos retrocesos-. Por eso la
        promesa NO se deja escapar: se atrapa el rechazo y el error de la respuesta, y en los dos casos el
        resultado es una lista vacia. Antes de la migracion, `equiposHeredados` es `[]` y todo sigue igual.
      */
      user
        ? (async () => {
            /*
              El `try`/`catch` cubre las DOS formas de fallar: una funcion que todavia no existe devuelve
              `error`, y una falla de red rechaza la promesa. En las dos, la lista queda vacia.
            */
            try {
              const { data: equiposPro, error } = await supabase.rpc("equipos_con_pro_del_usuario");
              return error ? [] : ((equiposPro ?? []) as string[]);
            } catch {
              return [] as string[];
            }
          })()
        : Promise.resolve([] as string[]),
      /*
        LOS PRO DE CUALQUIER EQUIPO, NO SOLO LOS MIOS (28/10/2026).

        `equipos_con_pro_del_usuario()` responde "que equipos son PRO para mi": los mios y aquellos donde
        juego. Alcanza para decidir si YO puedo subir una foto, pero no para decidir si VEO el escudo de un
        rival. Medido: "Pechera legendaria" tiene `team_pro` vigente hasta el 21/10/2027 pagado por otra
        cuenta; la politica de `account_entitlements` no deja leer esa fila, el equipo parecia "sin plan" y
        la app le borraba el escudo y las fotos justo del lado donde el que paga quiere que se vean.

        `equipos_con_pro_visibles()` (migracion `20261028120000`) devuelve solo ids de equipo con plan
        vigente, sin fechas ni compradores. Misma degradacion que la de arriba: si la funcion no existe o
        falla, lista vacia y la app se comporta como antes.
      */
      (async () => {
        try {
          const { data, error } = await supabase.rpc("equipos_con_pro_visibles");
          return error ? [] : ((data ?? []) as string[]);
        } catch {
          return [] as string[];
        }
      })()
    ]);

    /* Estas siete dejan de ser `const` por P0.1: mas abajo se les suman las filas propias que el
       recorte de la ventana hubiera dejado afuera. El resto no se toca. */
    let rawTournaments = (tournamentsResult.data ?? []) as ArenaTournament[];
    const rawVenues = (venuesResult.data ?? []) as ArenaVenue[];
    let rawTeams = (teamsResult.data ?? []) as ArenaTeam[];
    let rawPlayers = (playersResult.data ?? []) as ArenaPlayer[];
    let rawTeamFormations = (teamFormationsResult.data ?? []) as ArenaTeamFormation[];
    let rawMatches = (matchesResult.data ?? []) as ArenaMatch[];
    let rawFriendlyMatches = (friendlyMatchesResult.data ?? []) as FriendlyMatch[];
    const rawLiveEvents = (liveEventsResult.data ?? []) as LiveStreamEvent[];
    const rawReplayClips = (replayClipsResult.data ?? []) as LiveReplayClip[];
    let tournamentTeams = (tournamentTeamsResult.data ?? []) as TournamentTeamRow[];
    /*
      El torneo pedido por la direccion (`?torneo=`), si es uno de los que el usuario puede ver.

      La busqueda se hace sobre `rawTournaments`, que ya viene acotado por las reglas de la base:
      pedir el id de un torneo ajeno no devuelve nada y se sigue con el de siempre. No hace falta
      comprobar permisos acá, porque el dato no llego.
    */
    const requestedTournament = normalizedTournamentId
      ? ((rawTournaments.find((tournament) => tournament.id === normalizedTournamentId) ?? null) as ArenaTournament | null)
      : null;
    const invitedTournament = effectiveJoinCode ? (rawTournaments[0] ?? null) as ArenaTournament | null : null;
    const invitedTeam = effectiveTeamCode
      ? rawTeams.find((team) => {
          const code = effectiveTeamCode.toLowerCase();
          return team.id === effectiveTeamCode || team.slug === effectiveTeamCode || team.short_name.toLowerCase() === code;
        }) ?? null
      : null;
    let activeTournament = (requestedTournament ?? invitedTournament ?? rawTournaments[0] ?? null) as ArenaTournament | null;
    let venues = rawVenues;
    let teams = rawTeams;
    let players = rawPlayers;
    let teamFormations = rawTeamFormations;
    let matchRows = rawMatches;
    let friendlyMatchRows = rawFriendlyMatches;
    let liveEvents = rawLiveEvents;
    let replayClips = rawReplayClips;
    let tournaments = activeTournament ? [activeTournament] : [];
    let tournamentTeamRows = tournamentTeams as ArenaTournamentTeam[];
    let tournamentPosts = (tournamentPostsResult.data ?? []) as TournamentPost[];
    let tournamentDocuments = (tournamentDocumentsResult.data ?? []) as TournamentDocument[];
    let tournamentSponsors = (tournamentSponsorsResult.data ?? []) as TournamentSponsor[];
    let tournamentStaff = (tournamentStaffResult.data ?? []) as TournamentStaff[];
    let matchEvents = (matchEventsResult.data ?? []) as MatchEvent[];
    let playerSuspensions = (playerSuspensionsResult.data ?? []) as PlayerSuspension[];
    let tournamentDrawRows = (tournamentDrawsResult.data ?? []) as ArenaTournamentDraw[];
    let roles = ((rolesResult.data ?? []).map((item) => item.role) as AppRole[]) || ["player"];
    if (!roles.length) roles = ["player"];

    if (invitedTournament && !user) {
      const invitedTeamIds = new Set(
        tournamentTeams
          .filter((row) => row.tournament_id === invitedTournament.id)
          .map((row) => row.team_id)
      );
      teams = invitedTeamIds.size ? rawTeams.filter((team) => invitedTeamIds.has(team.id)) : [];
      players = invitedTeamIds.size ? rawPlayers.filter((player) => invitedTeamIds.has(player.team_id)) : [];
      teamFormations = invitedTeamIds.size ? rawTeamFormations.filter((formation) => invitedTeamIds.has(formation.team_id)) : [];
      matchRows = rawMatches.filter((match) => match.tournament_id === invitedTournament.id);
      friendlyMatchRows = rawFriendlyMatches.filter((match) => {
        return Boolean(
          (match.home_team_id && invitedTeamIds.has(match.home_team_id)) ||
          (match.away_team_id && invitedTeamIds.has(match.away_team_id))
        );
      });
      liveEvents = rawLiveEvents.filter((event) => event.tournament_id === invitedTournament.id);
      replayClips = rawReplayClips.filter((clip) => liveEvents.some((event) => event.id === clip.live_stream_event_id));
      tournaments = [invitedTournament];
      tournamentTeamRows = tournamentTeamRows.filter((row) => row.tournament_id === invitedTournament.id);
      tournamentPosts = tournamentPosts.filter((row) => row.tournament_id === invitedTournament.id);
      tournamentDocuments = tournamentDocuments.filter((row) => row.tournament_id === invitedTournament.id);
      tournamentSponsors = tournamentSponsors.filter((row) => row.tournament_id === invitedTournament.id);
      tournamentStaff = [];
      matchEvents = matchEvents.filter((row) => row.tournament_id === invitedTournament.id);
      playerSuspensions = playerSuspensions.filter((row) => row.tournament_id === invitedTournament.id);
      tournamentDrawRows = tournamentDrawRows.filter((row) => row.tournament_id === invitedTournament.id);
      const venueIds = new Set<string>();
      if (invitedTournament.venue_id) venueIds.add(invitedTournament.venue_id);
      matchRows.forEach((match) => {
        if (match.venue_id) venueIds.add(match.venue_id);
      });
      venues = venueIds.size ? rawVenues.filter((venue) => venueIds.has(venue.id) || Boolean(venue.owner_id)) : rawVenues.filter((venue) => Boolean(venue.owner_id));
    }

    if (!user && !invitedTournament && resolvedInvite?.team_id) {
      activeTournament = null;
      tournaments = [];
      teams = invitedTeam ? [invitedTeam] : [];
      players = rawPlayers.filter((player) => player.team_id === resolvedInvite.team_id);
      teamFormations = rawTeamFormations.filter((formation) => formation.team_id === resolvedInvite.team_id);
      matchRows = [];
      friendlyMatchRows = rawFriendlyMatches.filter((match) => match.home_team_id === resolvedInvite.team_id || match.away_team_id === resolvedInvite.team_id);
      liveEvents = [];
      replayClips = [];
      tournamentTeamRows = [];
      tournamentPosts = [];
      tournamentDocuments = [];
      tournamentSponsors = [];
      tournamentStaff = [];
      matchEvents = [];
      playerSuspensions = [];
      tournamentDrawRows = [];
      /* Mismo criterio que en la rama de usuario con sesion, y por la misma razon: el DIRECTORIO no se
         filtra por dueño. Una cancha sin dueño es una sede cargada por el equipo, y es justo la que el
         directorio existe para mostrar. Acotar esto dejaba la pestaña Canchas en cero. */
      venues = rawVenues;
    }

    /*
      ── P0.1 · LO PROPIO SIEMPRE ESTA (11/10/2026) ─────────────────────────────────────────────────

      EL DEFECTO, en una frase: los equipos se pedian con un recorte global (`limit(360)`, ordenado por
      fecha de creacion) y RECIEN DESPUES se filtraba por usuario; lo mismo con las fichas
      (`limit(1400)`) y los partidos (`limit(800)`), y con los numeros del invitado sin sesion
      (80 / 240 / 80). Consecuencia, que es la que reporto el dueno: un equipo que queda fuera de ese
      recorte NO APARECE NI PARA SU PROPIO DUENO, sin ningun error que lo explique; y dos personas
      mirando el mismo torneo pueden ver conjuntos distintos.

      LO QUE HACE ESTE BLOQUE: preguntar por IDENTIDAD. Las dos consultas de arriba -los equipos por
      `owner_id` y las fichas por `profile_id`- ya viajaron en el mismo viaje de red que el resto.
      Si alguno de esos identificadores no estaba en la ventana, se piden sus dependientes: fichas,
      formaciones, partidos, amistosos e inscripciones; y recien ahi las copas donde juegan.

      SE SUMA, NUNCA SE QUITA. Esa es la garantia de que este cambio no puede vaciar una pantalla que
      hoy funciona: lo unico que puede pasar es que aparezca algo que antes no aparecia.

      EL COSTO: en el caso normal -lo propio ya esta en la ventana- no cuesta nada, porque las dos
      consultas van en paralelo con las demas y la rama de dependientes no se ejecuta. En el caso
      raro, cuesta una ronda mas, y solo para esa persona.
    */
    if (user) {
      const misEquiposMios = (misEquiposMiosResult.data ?? []) as ArenaTeam[];
      const misFichasMias = (misFichasMiasResult.data ?? []) as ArenaPlayer[];

      const idsPropios = new Set<string>();
      misEquiposMios.forEach((team) => idsPropios.add(team.id));
      misFichasMias.forEach((ficha) => idsPropios.add(ficha.team_id));
      const faltantes = [...idsPropios].filter((id) => !rawTeams.some((team) => team.id === id));

      if (faltantes.length) {
        const [equiposPropios, fichasPropias, formacionesPropias, partidosDeLocal, partidosDeVisita, amistososDeLocal, amistososDeVisita, inscripcionesPropias] = await Promise.all([
          supabase.from("teams").select("*").in("id", faltantes),
          supabase.from("team_members").select("*").in("team_id", faltantes),
          supabase.from("team_formation_settings").select("*").in("team_id", faltantes),
          supabase.from("matches").select("*").in("home_team_id", faltantes),
          supabase.from("matches").select("*").in("away_team_id", faltantes),
          supabase.from("friendly_matches").select("*").in("home_team_id", faltantes),
          supabase.from("friendly_matches").select("*").in("away_team_id", faltantes),
          supabase.from("tournament_teams")
            .select("tournament_id,team_id,group_code,seed,status,created_at")
            .in("team_id", faltantes)
        ]);

        /* Se suma por clave, sin tocar las filas que ya estaban. La clave la decide cada tabla: las
           formaciones no tienen `id` propio, se identifican por equipo + modo + posicion. */
        const sumarPor = <T>(actuales: T[], nuevos: T[], clave: (fila: T) => string): T[] => {
          const vistos = new Set(actuales.map(clave));
          return [...actuales, ...nuevos.filter((fila) => !vistos.has(clave(fila)))];
        };

        rawTeams = sumarPor(rawTeams, (equiposPropios.data ?? []) as ArenaTeam[], (fila) => fila.id);
        rawPlayers = sumarPor(rawPlayers, (fichasPropias.data ?? []) as ArenaPlayer[], (fila) => fila.id);
        rawTeamFormations = sumarPor(
          rawTeamFormations,
          (formacionesPropias.data ?? []) as ArenaTeamFormation[],
          (fila) => `${fila.team_id}:${fila.field_mode}:${fila.slot_order}`
        );
        rawMatches = sumarPor(
          rawMatches,
          [
            ...((partidosDeLocal.data ?? []) as ArenaMatch[]),
            ...((partidosDeVisita.data ?? []) as ArenaMatch[])
          ],
          (fila) => fila.id
        );
        rawFriendlyMatches = sumarPor(
          rawFriendlyMatches,
          [
            ...((amistososDeLocal.data ?? []) as FriendlyMatch[]),
            ...((amistososDeVisita.data ?? []) as FriendlyMatch[])
          ],
          (fila) => fila.id
        );

        /* Las inscripciones no traen `id` en el `select`, asi que se comparan por copa + equipo. */
        const inscripcionesNuevas = (inscripcionesPropias.data ?? []) as TournamentTeamRow[];
        const clavesDeInscripcion = new Set(tournamentTeams.map((fila) => `${fila.tournament_id}:${fila.team_id}`));
        inscripcionesNuevas.forEach((fila) => {
          const clave = `${fila.tournament_id}:${fila.team_id}`;
          if (!clavesDeInscripcion.has(clave)) {
            clavesDeInscripcion.add(clave);
            tournamentTeams.push(fila);
          }
        });

        /* Ultima ronda, y solo aca: las copas donde juegan esos equipos, mas las que organiza. */
        const copasPropias = [...new Set(inscripcionesNuevas.map((fila) => fila.tournament_id))];
        const [copasDeMisEquipos, copasQueOrganizo] = await Promise.all([
          copasPropias.length ? supabase.from("tournaments").select("*").in("id", copasPropias) : Promise.resolve({ data: [] }),
          supabase.from("tournaments").select("*").eq("organizer_id", user.id)
        ]);
        rawTournaments = sumarPor(
          rawTournaments,
          [
            ...((copasDeMisEquipos.data ?? []) as ArenaTournament[]),
            ...((copasQueOrganizo.data ?? []) as ArenaTournament[])
          ],
          (fila) => fila.id
        );
      }
    }

    if (user) {
      sessionUser = sessionUser ? { ...sessionUser, roles } : null;
      const userTeamIds = new Set<string>();
      rawTeams.forEach((team) => {
        if (team.owner_id === user.id) userTeamIds.add(team.id);
      });
      rawPlayers.forEach((player) => {
        if (player.profile_id === user.id) userTeamIds.add(player.team_id);
      });

      const relatedTournamentIds = new Set<string>();
      if (invitedTournament) relatedTournamentIds.add(invitedTournament.id);
      rawTournaments.forEach((tournament) => {
        if (tournament.organizer_id === user.id) relatedTournamentIds.add(tournament.id);
      });
      tournamentTeams.forEach((row) => {
        if (userTeamIds.has(row.team_id)) relatedTournamentIds.add(row.tournament_id);
      });

      const relatedTeamIds = new Set(userTeamIds);
      if (invitedTeam) relatedTeamIds.add(invitedTeam.id);
      rawFriendlyMatches.forEach((match) => {
        const focusedFriendly = Boolean(normalizedFriendlyCode && match.invite_code === normalizedFriendlyCode);
        const belongsToUserTeam = userTeamIds.has(match.home_team_id) || Boolean(match.away_team_id && userTeamIds.has(match.away_team_id));
        const createdByUser = match.created_by === user.id || match.accepted_by === user.id;
        const isOpenDiscovery = match.status === "open";
        if (focusedFriendly || belongsToUserTeam || createdByUser || isOpenDiscovery) {
          relatedTeamIds.add(match.home_team_id);
          if (match.away_team_id) relatedTeamIds.add(match.away_team_id);
        }
      });
      tournamentTeams.forEach((row) => {
        if (relatedTournamentIds.has(row.tournament_id)) relatedTeamIds.add(row.team_id);
      });

      teams = rawTeams.filter((team) => relatedTeamIds.has(team.id));
      players = rawPlayers.filter((player) => relatedTeamIds.has(player.team_id));
      teamFormations = rawTeamFormations.filter((formation) => relatedTeamIds.has(formation.team_id));
      matchRows = rawMatches.filter((match) => {
        const belongsToTournament = relatedTournamentIds.has(match.tournament_id);
        const belongsToTeam = Boolean(
          (match.home_team_id && relatedTeamIds.has(match.home_team_id)) ||
          (match.away_team_id && relatedTeamIds.has(match.away_team_id))
        );
        return belongsToTournament || belongsToTeam;
      });
      friendlyMatchRows = rawFriendlyMatches.filter((match) => {
        const belongsToTeam = Boolean(
          relatedTeamIds.has(match.home_team_id) ||
          (match.away_team_id && relatedTeamIds.has(match.away_team_id))
        );
        const createdByUser = match.created_by === user.id || match.accepted_by === user.id;
        return belongsToTeam || createdByUser || match.status === "open";
      });
      /*
        EL VIVO DE UN AMISTOSO TAMBIEN ES DE QUIEN LO JUGO.

        Un amistoso no cuelga de un torneo: su fila se ata por `friendly_match_id`. Filtrando solo por
        torneo, el vivo de un amistoso quedaba guardado y a la vez invisible -y con el, su replay-, asi
        que la pantalla seguia diciendo que no habia nada que ver.
      */
      liveEvents = rawLiveEvents.filter((event) => event.tournament_id
        ? relatedTournamentIds.has(event.tournament_id)
        : Boolean(event.friendly_match_id && friendlyMatchRows.some((match) => match.id === event.friendly_match_id)));
      replayClips = rawReplayClips.filter((clip) => liveEvents.some((event) => event.id === clip.live_stream_event_id));
      tournamentTeamRows = tournamentTeamRows.filter((row) => relatedTournamentIds.has(row.tournament_id));
      tournamentPosts = tournamentPosts.filter((row) => relatedTournamentIds.has(row.tournament_id));
      tournamentDocuments = tournamentDocuments.filter((row) => relatedTournamentIds.has(row.tournament_id));
      tournamentSponsors = tournamentSponsors.filter((row) => relatedTournamentIds.has(row.tournament_id));
      tournamentStaff = tournamentStaff.filter((row) => relatedTournamentIds.has(row.tournament_id));
      matchEvents = matchEvents.filter((row) => relatedTournamentIds.has(row.tournament_id));
      playerSuspensions = playerSuspensions.filter((row) => relatedTournamentIds.has(row.tournament_id));
      tournamentDrawRows = tournamentDrawRows.filter((row) => relatedTournamentIds.has(row.tournament_id));

      /*
       * EL DIRECTORIO DE CANCHAS NO SE FILTRA POR DUEÑO.
       *
       * Aca habia:
       *
       *     venues = rawVenues.filter((venue) => Boolean(venue.owner_id) || relatedVenueIds.has(venue.id));
       *
       * y el efecto era que una cancha SIN DUEÑO desaparecia del directorio para cualquier usuario con
       * sesion. MEDIDO EN PRODUCCION: de 4 canchas, 3 no tienen dueño —incluida la unica verificada— y
       * la cuarta es de otra cuenta y esta a 700 km. Resultado: la pestaña Canchas mostraba "0 sedes"
       * con cuatro canchas cargadas, y el dueño del producto lo reporto como "no veo los cambios".
       * La causa no estaba ni en el mapa ni en la cache: estaba aca, en un filtro de la capa de datos.
       *
       * Una cancha sin dueño no es una cancha invalida: es una sede cargada por el equipo o sembrada
       * como contenido inicial, y es exactamente la que el directorio existe para mostrar. El filtro
       * confundia "canchas mias" con "directorio", que son dos cosas distintas.
       *
       * El directorio de profesores ya lo hace bien: muestra todas las fichas verificadas sin mirar de
       * quien son. Esto es lo mismo. Las vistas de "mis canchas" siguen acotadas donde corresponde: en
       * la pantalla, `ownedVenueCount` filtra por `owner_id === ownerId`.
       *
       * De paso se elimino el calculo de `relatedVenueIds`, que existia SOLO para alimentar ese filtro:
       * dejarlo habria sido codigo muerto con aspecto de estar haciendo algo.
       */
      venues = rawVenues;
      activeTournament = requestedTournament ?? invitedTournament ?? rawTournaments.find((tournament) => relatedTournamentIds.has(tournament.id)) ?? null;
      tournaments = rawTournaments.filter((tournament) => relatedTournamentIds.has(tournament.id));
    }

    const matches = attachMatchRelations(matchRows, teams, venues);
    const friendlyMatches = attachFriendlyRelations(friendlyMatchRows, teams, venues);
    const activeTournamentTeamIds = activeTournament
      ? new Set(tournamentTeamRows.filter((row) => row.tournament_id === activeTournament?.id).map((row) => row.team_id))
      : new Set<string>();
    const standingsTeams = activeTournament && activeTournamentTeamIds.size
      ? teams.filter((team) => activeTournamentTeamIds.has(team.id))
      : teams;
    const standingsMatches = activeTournament
      ? matches.filter((match) => match.tournament_id === activeTournament?.id && (match.phase === "groups" || match.phase === "league"))
      : matches;

    const paymentRequests = ((paymentRequestsResult.data ?? []) as PaymentRequest[])
      .filter((request) => !user || request.requester_id === user.id);
    const paymentRequestIds = new Set(paymentRequests.map((request) => request.id));
    const paymentMessages = ((paymentMessagesResult.data ?? []) as PaymentMessage[])
      .filter((message) => paymentRequestIds.has(message.payment_request_id));
    const supportTickets = ((supportTicketsResult.data ?? []) as SupportTicket[])
      .filter((ticket) => !user || ticket.requester_id === user.id || roles.includes("admin"));
    const supportTicketIds = new Set(supportTickets.map((ticket) => ticket.id));
    const supportMessages = ((supportMessagesResult.data ?? []) as SupportMessage[])
      .filter((message) => supportTicketIds.has(message.ticket_id));

    /*
      ── Filtro de vencimiento de Equipo Pro ──────────────────────────────────────────────────

      Lo que se genero con el plan -- el escudo del club y las fotos de los jugadores -- deja de
      MOSTRARSE cuando el plan no esta activo, sin borrar nada: los archivos siguen en el deposito y
      al reactivar el plan vuelven a verse solos, sin que nadie los suba de nuevo.

      Se aplica ACA, en el armado de los datos, y no en cada pantalla. Un solo lugar decide y todas
      las vistas -- plantel, cancha, carta, encabezado del club, compartir -- respetan lo mismo. Si
      viviera en la presentacion habria que acordarse en cada lugar nuevo, y el dia que se olvide uno
      el club vencido seguiria mostrando lo que no paga.
    */
    const entitlements = (entitlementsResult.data ?? []) as AccountEntitlement[];
    /*
      LA REGLA ES UNA SOLA, Y VIVE EN `lib/beneficios-de-equipo.ts`.

      Antes esto calculaba los equipos PRO con una copia local y `hasTeamProAccess` tenia la suya: las dos
      se podian separar -y se separaban- sin que nadie lo notara. Ahora se pide la regla prestada. Y acto
      seguido se SUMAN los equipos heredados: los que la base reconoce como PRO para esta persona sin ser
      su dueno, o sea los del club que la invito. La union es la regla del dueno escrita entera: el jugador
      ve y sube lo que su equipo pago; lo que no hereda es crear otro equipo Pro, y eso no se toca aca
      porque crear un equipo nunca consulto beneficios.
    */
    const equiposConPro = equiposConProActivo(entitlements, esBeneficioDeEquipoVigente);
    for (const equipoHeredado of equiposHeredados) equiposConPro.add(equipoHeredado);
    /* Y los de cualquier equipo, para que el escudo y las fotos del rival se vean (28/10/2026). */
    for (const equipoVisible of equiposProVisibles) equiposConPro.add(equipoVisible);
    const ocultarMedios = <T extends { id?: string | null }>(entidad: T): T =>
      ({
        ...entidad,
        avatar_url: null,
        badge_card_url: null,
        badge_icon_url: null,
        badge_url: null,
        card_photo_url: null,
        photo_url: null
      }) as unknown as T;
    /*
      LA EXCEPCION DEL ESCUDO QUE DIBUJA FULBITO.

      La regla de arriba oculta las imagenes del equipo sin Equipo Pro, y esta bien: son fotos que el club
      subio y el plan las paga. Pero hay un caso que no es una foto del club: los 42 equipos de la base no
      tienen escudo subido, asi que se les genera uno por codigo (`lib/escudo-generado.ts`) para que el
      torneo tenga identidad. Ese escudo no lo subio nadie: lo dibujo Fulbito.

      Esconderlo dejaria al tablero mostrando el escudo generico -que es lo que pasaba- y el torneo de la
      federacion se veria sin identidad. Entonces: si el escudo es de los generados, se ve; si es una foto
      del club, sigue necesitando Equipo Pro. Nada de lo que paga el club se regala.
    */
    /* `mediosOcultos` no oculta nada: es la marca para poder EXPLICARLO (28/10/2026). Sin ella, quien
       mira el equipo de un rival ve un escudo genérico y cartas con iniciales, y concluye que la app
       perdió las fotos que había subido. No se perdió nada: está detrás del plan. */
    const equiposVisibles = teams.map((equipo) => {
      if (equiposConPro.has(equipo.id)) return equipo;
      const oculto = { ...ocultarMedios(equipo), mediosOcultos: true };
      if (!esEscudoGenerado(equipo.badge_url)) return oculto;
      return {
        ...oculto,
        badge_url: equipo.badge_url,
        badge_icon_url: equipo.badge_icon_url,
        badge_card_url: equipo.badge_card_url
      };
    });
    const jugadoresVisibles = players.map((jugador) =>
      jugador.team_id && equiposConPro.has(jugador.team_id)
        ? jugador
        : { ...ocultarMedios(jugador), mediosOcultos: true }
    );

    /*
      ── El candado del 50% del primer mes ──────────────────────────────────────────────────────

      La promo de primer mes (Equipo Pro) es UNA VEZ POR CUENTA y NO renovable: una cuenta que ya uso el
      plan no la vuelve a ver. La poda vive ACA, en el armado de los datos, por el mismo motivo que el
      filtro de vencimiento de Equipo Pro: un solo lugar decide y todas las pantallas que leen
      `billingPromotions` respetan lo mismo. El candado que MANDA es del servidor (la tabla
      `billing_promotion_redemptions` y el disparador de la migracion); esto es el lado visible, para no
      ofrecer un precio que la base va a rechazar.

      Se lee con `planesQueLaCuentaYaUso`, que mira beneficios y solicitudes aprobadas. Antes de aplicar
      la migracion, `first_month_only` es `undefined`: la condicion no poda nada y todo sigue igual.
    */
    const planesYaUsados = planesQueLaCuentaYaUso(entitlements, paymentRequests);
    const promocionesParaLaCuenta = ((billingPromotionsResult.data ?? []) as BillingPromotion[])
      .filter((promo) => promo.first_month_only !== true || !planesYaUsados.has(promo.plan_code));

    /*
      ── MI FICHA, PARA QUE LA PROXIMA NO SE CARGUE DE CERO (16/10/2026) ──────────────────────────────

      Palabras del dueño: "la ficha del jugador queda siempre en la app... para que si otro equipo lo
      invita a jugar no necesite estar cargando siempre su ficha". Esto es lo que la pantalla precarga.

      DE DONDE SALE CADA DATO, Y POR QUE EN ESE ORDEN:

        1. La ULTIMA ficha que la persona tenga en CUALQUIER equipo (`team_members` con su `profile_id`,
           la misma lectura sin recorte que ya se usa para saber que equipos son suyos). Manda ella porque
           es el dato mas concreto: lo que efectivamente cargo la ultima vez que jugo.
        2. El PERFIL (`profiles`), como respaldo. Entra cuando no queda ninguna ficha, que es el caso que
           el dueño pidio cubrir: el club se borro, o la persona se fue. El nombre y el puesto ya estan
           ahi; el apodo y el dorsal llegan con la migracion `20261016190000`.

      SE MEZCLA CAMPO POR CAMPO, no ficha por ficha, y eso es a proposito: si en la ultima ficha el apodo
      quedo vacio pero el perfil lo tiene, vale el del perfil. La alternativa -elegir una fuente entera-
      dejaria campos en blanco teniendolos.

      Sin nada que precargar devuelve `null`: asi la pantalla no tiene que distinguir entre "un objeto
      vacio" y "ninguna ficha".
    */
    const ultimaFicha = [...((misFichasMiasResult.data ?? []) as ArenaPlayer[])].sort((a, b) =>
      String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""))
    )[0] ?? null;
    const miPerfil = ((miPerfilResult.data ?? []) as {
      alias?: string | null;
      display_name?: string | null;
      favorite_position?: string | null;
      jersey_number?: number | null;
    }[])[0] ?? null;
    const miFicha: ArenaFichaReutilizable | null = (() => {
      const ficha: ArenaFichaReutilizable = {
        alias: ultimaFicha?.alias ?? miPerfil?.alias ?? null,
        displayName: ultimaFicha?.display_name ?? miPerfil?.display_name ?? null,
        jerseyNumber: ultimaFicha?.jersey_number ?? miPerfil?.jersey_number ?? null,
        position: ultimaFicha?.position ?? miPerfil?.favorite_position ?? null
      };
      return ficha.alias || ficha.displayName || ficha.position || ficha.jerseyNumber != null ? ficha : null;
    })();

    return {
      source: "supabase",
      configured: true,
      user: sessionUser,
      activeTournament,
      tournaments,
      tournamentPosts,
      tournamentDocuments,
      tournamentSponsors,
      tournamentStaff,
      matchEvents,
      playerSuspensions,
      tournamentDraws: tournamentDrawRows,
      tournamentTeams: tournamentTeamRows,
      teamFormations,
      venues,
      teams: equiposVisibles,
      players: jugadoresVisibles,
      miFicha,
      matches,
      friendlyMatches,
      standings: computeStandings({ teams: standingsTeams, matches: standingsMatches }),
      paymentRequests,
      paymentMessages,
      supportTickets,
      supportMessages,
      legalAcceptances: (legalAcceptancesResult.data ?? []) as LegalAcceptance[],
      entitlements,
      /* La fuente unica que lee la pantalla. Ver `lib/beneficios-de-equipo.ts`. */
      equiposConPro: [...equiposConPro],
      billingPlans: (billingPlansResult.data ?? []) as BillingPlanSetting[],
      billingPromotions: promocionesParaLaCuenta,
      userNotifications: (userNotificationsResult.data ?? []) as UserNotification[],
      adCampaigns: (adCampaignsResult.data ?? []) as AdCampaign[],
      liveChannels: (liveChannelsResult.data ?? []) as LiveStreamChannel[],
      livePermissions: (livePermissionsResult.data ?? []) as LiveStreamPermission[],
      liveEvents,
      replayClips,
      featureFlags: (featureFlagsResult.data ?? []) as AppFeatureFlag[]
    };
  } catch (error) {
    console.error("Fulbito Arena data fallback", error);
    if (sessionUser) return emptyUserArenaData(sessionUser);
    return { ...demoArenaData, configured: true };
  }
}
