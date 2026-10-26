import { after } from "next/server";
import { NextResponse, type NextRequest } from "next/server";
import { calentarVistaPrevia, paginaDeTorneo } from "@/lib/calentar-vista-previa";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import { MODELOS_DE_TORNEO, tamanosValidos } from "@/lib/tournament-models";
import { ordenDelSorteo } from "@/lib/draw-panel";
import { esAdministradorPrincipal } from "@/lib/admin-server";
import { readCategoria } from "@/lib/team-category-input";
/* El mismo conjunto con el que el panel del club y `app_private.es_mi_club` reconocen una institucion
   que agrupa equipos. Se importa para que "es un club" se decida UNA vez, no en una lista nueva aca. */
import { TIPOS_CON_EQUIPOS } from "@/lib/team-category-input";
import type { FieldMode, TournamentFormat } from "@/lib/types";

const formats: TournamentFormat[] = ["world_cup", "knockout", "league"];
const fieldModes: FieldMode[] = ["5v5", "7v7", "11v11"];

/*
 * QUE TIPOS DE FICHA PUEDEN ORGANIZAR UN TORNEO EN SU NOMBRE
 *
 * Una federacion SI organiza torneos (es literalmente para lo que existe: cruzar la categoria de sus
 * clubes), y una escuela y un club tambien. Un PROFESOR tambien: dirige su equipo y arma la copa. Lo
 * que distingue a un club de un profe no es quien puede organizar, sino cuantos equipos tiene y quien
 * paga: el organizador crea gratis y cada equipo paga su inscripcion. Es la misma lista que usa el
 * panel del club para saber que fichas agrupan equipos, mas la federacion, que no agrupa equipos pero
 * si organiza competencia.
 */
const TIPOS_ORGANIZADORES = ["institucion", "escuela", "federacion", "liga", "club", "profesor"];

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function normalizeFormat(value: unknown): TournamentFormat {
  return formats.includes(value as TournamentFormat) ? value as TournamentFormat : "world_cup";
}

function normalizeFieldMode(value: unknown): FieldMode {
  return fieldModes.includes(value as FieldMode) ? value as FieldMode : "7v7";
}

/*
 * LOS TAMANOS VALIDOS SALEN DE LOS MODELOS, NO DE UNA LISTA ESCRITA ACA
 *
 * Habia una lista a mano que se habia separado de los modelos en las dos direcciones: rechazaba el 12
 * y el 24 de "copa con zonas" —que la pantalla ofrecia y que el motor sabe jugar: 6 zonas de 4 con los
 * mejores terceros— y del otro lado aceptaba 11, 13 o 15 equipos en una liga, que no son tamanos de
 * ningun modelo. Con `tamanosValidos` la regla es exactamente lo que el motor promete.
 */
function normalizeMaxTeams(value: unknown, format: TournamentFormat) {
  const fallback = format === "league" ? 8 : 16;
  const rounded = Math.round(Number(value || fallback));
  const maxTeams = Number.isFinite(rounded) ? rounded : fallback;
  return tamanosValidos(format).includes(maxTeams) ? maxTeams : null;
}

function normalizeWeekdays(value: unknown) {
  if (!Array.isArray(value)) return [6];
  return value
    .map((item) => Number(item))
    .filter((item) => Number.isInteger(item) && item >= 0 && item <= 6);
}

function normalizePublicImageUrl(value: unknown) {
  const rawValue = String(value || "").trim();
  if (!rawValue) return null;
  try {
    const url = new URL(rawValue);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

async function hasActiveVenuePro(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  userId: string,
  venueId: string
) {
  const { data: venue, error: venueError } = await supabase
    .from("venues")
    .select("id,name,owner_id,hero_url,card_url,cover_url,logo_url")
    .eq("id", venueId)
    .maybeSingle();
  if (venueError) throw venueError;
  if (!venue || venue.owner_id !== userId) return { allowed: false, venue: null };

  const { data: entitlement, error: entitlementError } = await supabase
    .from("account_entitlements")
    .select("id,expires_at")
    .eq("owner_id", userId)
    .eq("plan_code", "featured_venue")
    .eq("target_type", "venue")
    .eq("target_id", venueId)
    .maybeSingle();
  if (entitlementError) throw entitlementError;
  const active = Boolean(entitlement && (!entitlement.expires_at || new Date(entitlement.expires_at).getTime() > Date.now()));
  return { allowed: active, venue };
}

async function hasActiveProfessorPro(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  userId: string,
  professorId: string
) {
  const { data: professor, error: professorError } = await supabase
    .from("professors")
    .select("id,name,owner_id")
    .eq("id", professorId)
    .maybeSingle();
  if (professorError) throw professorError;
  if (!professor || professor.owner_id !== userId) return { allowed: false, professor: null };

  const { data: entitlement, error: entitlementError } = await supabase
    .from("account_entitlements")
    .select("id,expires_at")
    .eq("owner_id", userId)
    .eq("plan_code", "professor_pro")
    .eq("target_type", "professor")
    .eq("target_id", professorId)
    .maybeSingle();
  if (entitlementError) throw entitlementError;
  const active = Boolean(entitlement && (!entitlement.expires_at || new Date(entitlement.expires_at).getTime() > Date.now()));
  return { allowed: active, professor };
}

/*
 * SI EL TORNEO ES DE UN CLUB, EL CLUB NO PAGA: LO CUBRE EL CLUB.
 *
 * LA REGLA DEL DUEÑO, DECIDIDA Y EXPLICITA: "Los clubes si pueden crear torneos gratis". El ingreso no
 * viene del club que organiza, viene del EQUIPO que juega (`team_pro`). Hasta hoy un torneo de club
 * nacia como `paid_tournament_pro` y quedaba en `commercial_status = 'pending_payment'` salvo que el
 * club tuviera Professor PRO, asi que su propio panel lo mostraba como "Pago pendiente". Ese cobro
 * estaba en el camino equivocado.
 *
 * QUE CUENTA COMO CLUB, Y POR QUE SON TRES. Los mismos tipos que el repositorio ya agrupa como la
 * institucion que tiene equipos: `TIPOS_CON_EQUIPOS` (`lib/team-category-input.ts`), que es la lista
 * que usan el panel del club (`app/club/page.tsx`) y la funcion `app_private.es_mi_club` de la base.
 * Son `institucion`, `escuela` y `club`. NO entra `federacion` ni `liga`: una federacion organiza la
 * competencia de sus clubes y su torneo sigue el camino comercial de siempre, que es exactamente lo que
 * esta funcion tiene que dejar intacto.
 *
 * POR QUE SE COMPRUEBA ACA Y NO SE LE CREE AL CLIENTE. El formulario del club (`components/torneo-form.tsx`)
 * manda de que club es el torneo, y el servidor deduce el resto de los hechos: quien es el dueno de la
 * ficha y de que tipo es. Si la ficha no es de la cuenta, o no es un club, no se toca nada.
 */
async function esUnClubDeLaCuenta(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  userId: string,
  organizationId: string
) {
  const { data: ficha, error } = await supabase
    .from("professors")
    .select("id,kind,owner_id")
    .eq("id", organizationId)
    .maybeSingle();
  if (error) throw error;
  if (!ficha || ficha.owner_id !== userId) return false;
  return TIPOS_CON_EQUIPOS.includes(String(ficha.kind));
}

/**
 * LOS TORNEOS QUE ESTA CUENTA MANEJA, CON SU ESTADO DE SORTEO.
 *
 * POR QUE EXISTE
 * --------------
 * El panel del sorteo trabajaba siempre sobre el torneo que la app elegia sola. El organizador no tenia
 * forma de decir "no, el sorteo que quiero manejar es este otro": entraba al panel y veia siempre el
 * mismo. Esto alimenta el selector de la pantalla del sorteo.
 *
 * Se devuelve SOLO lo que la cuenta organiza -no todos los torneos de la base-, porque el selector es
 * una herramienta de trabajo, no un catalogo. Y de cada uno se devuelve `sorteado`, que es el dato que
 * decide si el boton de sortear queda habilitado o no.
 *
 * POR QUE CON LA SESION DEL USUARIO Y NO CON LA CLAVE DE SERVICIO
 * ---------------------------------------------------------------
 * Con la sesion, la lista sale acotada por las reglas de la base: un torneo ajeno no llega y no hay que
 * volver a comprobar permisos aca. Es el mismo criterio que usa `lib/arena-data.ts`.
 */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });
  }

  const { data: auth, error: authError } = await supabase.auth.getUser();
  // Sin sesion no hay nada que elegir: se devuelve una lista vacia y el selector no se dibuja. No es un
  // error que haya que mostrar: el panel del sorteo ni siquiera aparece sin sesion.
  if (authError || !auth.user) return NextResponse.json({ torneos: [] });

  const { data: torneos, error } = await supabase
    .from("tournaments")
    .select("id, name, format, max_teams, created_at")
    .eq("organizer_id", auth.user.id)
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const filas = (torneos ?? []) as Array<{ id: string; name: string | null; format: string | null; max_teams: number | null }>;
  const ids = filas.map((torneo) => torneo.id);

  /* Que torneos ya tienen su sorteo hecho. Se pregunta por todos de una sola vez: una consulta por
     torneo seria una consulta por tarjeta, y con veinte torneos eso se nota. */
  /* Que torneos ya tienen su sorteo hecho, y EL ORDEN EN QUE SALIERON LAS BOLILLAS de cada uno.
     El orden es lo que le permite al panel del aire sintetizar la oracion entera de cada bolilla antes de
     transmitir (antes se armaba con piezas sueltas y el pegado sonaba mal: ver `frasesDelSorteo`).
     Se pregunta por todos de una sola vez: una consulta por torneo seria una consulta por tarjeta. */
  const conSorteo = new Set<string>();
  const dibujos = new Map<string, { teams_snapshot?: unknown; groups?: unknown; bracket?: unknown }>();
  if (ids.length) {
    const { data: sorteos } = await supabase
      .from("tournament_draws")
      .select("tournament_id, created_at, teams_snapshot, groups, bracket")
      .in("tournament_id", ids)
      .eq("mode", "official")
      .order("created_at", { ascending: false });
    for (const fila of (sorteos ?? []) as Array<{
      tournament_id: string;
      teams_snapshot?: unknown;
      groups?: unknown;
      bracket?: unknown;
    }>) {
      conSorteo.add(fila.tournament_id);
      // Ya vienen del mas nuevo al mas viejo: el primero que aparece es el sorteo que vale.
      if (!dibujos.has(fila.tournament_id)) dibujos.set(fila.tournament_id, fila);
    }
  }

  return NextResponse.json({
    torneos: filas.map((torneo) => {
      const formato = (torneo.format ?? "world_cup") as TournamentFormat;
      return {
        id: torneo.id,
        nombre: torneo.name ?? "Torneo",
        formato,
        cupo: torneo.max_teams ?? null,
        sorteado: conSorteo.has(torneo.id),
        // Quien salio en cada bolilla y a donde fue. Lista vacia si no hay sorteo: nunca se inventa.
        bolillas: ordenDelSorteo({ format: formato, sorteo: dibujos.get(torneo.id) })
      };
    })
  });
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para crear un torneo." }, { status: 401 });

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Datos de torneo invalidos." }, { status: 400 });

  const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 42);
  if (!name) return NextResponse.json({ error: "El torneo necesita nombre." }, { status: 400 });

  /*
   * LA INSTITUCION QUE ORGANIZA. Es lo que convierte "el torneo de una persona" en "el torneo del
   * club" o "de la federacion": sin esto, la copa no tiene institucion detras y el panel de esa
   * institucion no la puede listar ni reconocer como suya.
   */
  const organizationId = String(body.organizationId || "").trim() || null;

  let commercialMode: "paid_tournament_pro" | "venue_pro_included" | "professor_pro_included" | "admin_grant" | "club_included" | "organizacion_included" =
    body.commercialMode === "venue_pro_included"
      ? "venue_pro_included"
      : body.commercialMode === "professor_pro_included"
        ? "professor_pro_included"
        : "paid_tournament_pro";
  const venueId = String(body.venueId || "").trim() || null;
  let professorId = String(body.professorId || "").trim() || null;

  /*
   * Y SI LA INSTITUCION YA TIENE SU PLAN, EL TORNEO VIENE INCLUIDO — sin que el cliente tenga que
   * decirlo. La pantalla del club no manda un modo comercial: manda de que club es el torneo, y el
   * servidor deduce el resto de los hechos. Que el modo comercial lo declare el cliente es aceptable
   * cuando el cliente es el formulario de compra, pero no puede ser la fuente de verdad de si un plan
   * esta pago.
   */
  if (organizationId && commercialMode === "paid_tournament_pro") {
    const institucionConPlan = await hasActiveProfessorPro(supabase, auth.user.id, organizationId);
    if (institucionConPlan.allowed) {
      commercialMode = "professor_pro_included";
      professorId = organizationId;
    }
  }

  /*
   * EL ADMINISTRADOR NO SE PAGA A SI MISMO, Y ESTO SE DECIDE ACA.
   *
   * El dueño lo reporto con su propia cuenta: entraba a crear un torneo y le aparecia la "MODALIDAD DE
   * PAGO" con el precio. La app le estaba cobrando al dueño por usar su propio producto.
   *
   * POR QUE LA DECISION VIVE EN EL SERVIDOR Y NO SOLO EN LA PANTALLA. La pantalla puede ocultar el
   * precio -y lo hace-, pero el origen comercial es lo que queda ESCRITO en el torneo, y es lo que el
   * panel lee despues para decir "Bonificado" o "Sin Pro activo". Si la pantalla esconde el precio y el
   * origen llega igual como `paid_tournament_pro`, el insert le pone `commercial_status =
   * 'pending_payment'` y el torneo nace marcado como impago: el dueño no paga, pero su torneo queda
   * figurando como que debe. Esconder el precio sin cambiar el origen no arregla el defecto, lo muda a
   * la base de datos, donde ya no se ve.
   *
   * Y POR QUE NO ALCANZA CON CREERLE AL CLIENTE. `commercialMode` lo manda el navegador, asi que no
   * puede ser la fuente de verdad de quien paga. Quien es administrador se resuelve aca, contra la fila
   * de rol y el correo autorizado -`esAdministradorPrincipal`, la misma regla que usan las pantallas de
   * admin-. Si algun dia cambia quien es administrador, cambia en un solo lugar.
   *
   * VA ULTIMO A PROPOSITO, Y SOLO PISA EL MODO "PAGO". Si el cliente declaro una cancha PRO, o si la
   * institucion del torneo tiene su plan, ese modo ya quedo fijado arriba y se respeta: nombra el
   * beneficio REAL que cubre la copa, y el torneo tiene que quedar atribuido a el -con su
   * `commercial_source_venue_id` o su profesor-. `admin_grant` es el camino de quien no tiene otro: el
   * dueño, y las escuelas, federaciones y clubes a los que se les otorga el beneficio en vez de
   * venderles un plan.
   */
  if (commercialMode === "paid_tournament_pro" && await esAdministradorPrincipal(supabase, auth.user.id, auth.user.email)) {
    commercialMode = "admin_grant";
  }

  /*
   * Y SI EL TORNEO ES DE UN CLUB, LO CUBRE EL CLUB: NO SE COBRA.
   *
   * LA REGLA DEL DUEÑO, DECIDIDA Y EXPLICITA: "Los clubes si pueden crear torneos gratis". El ingreso
   * no viene del club que organiza, viene del EQUIPO que juega (`team_pro`). Hasta hoy un torneo de club
   * nacia como `paid_tournament_pro` y quedaba en `commercial_status = 'pending_payment'`, y el panel
   * del club lo mostraba como "Pago pendiente" por un cobro que nunca correspondio.
   *
   * VA DESPUES DE LOS OTROS DOS A PROPOSITO, Y SOLO PISA EL MODO "PAGO". Si el cliente declaro una
   * cancha PRO, o la institucion tiene Professor PRO, o quien crea es el administrador, ese modo ya
   * quedo fijado arriba y se respeta: nombra el beneficio REAL que cubre la copa. Este es el caso que
   * quedaba sin cubrir -el club que no compra un plan-, y es el unico que cambia.
   *
   * QUE CUENTA COMO CLUB: `esUnClubDeLaCuenta`, que usa `TIPOS_CON_EQUIPOS` (`institucion`, `escuela`,
   * `club`). La federacion y la liga quedan afuera: su camino comercial no cambia -el torneo de una
   * federacion se cobra como siempre, y eso es lo que esta rama tiene que dejar intacto-.
   */
  if (organizationId && commercialMode === "paid_tournament_pro" && await esUnClubDeLaCuenta(supabase, auth.user.id, organizationId)) {
    commercialMode = "club_included";
  }

  if (commercialMode === "venue_pro_included" && !venueId) {
    return NextResponse.json({ error: "Elegi la cancha PRO que incluye este torneo." }, { status: 400 });
  }
  if (commercialMode === "professor_pro_included" && !professorId) {
    return NextResponse.json({ error: "Elegi el profesor PRO que incluye este torneo." }, { status: 400 });
  }

  /*
   * NINGUNA COPA NACE PAGA (26/10/2026).
   *
   * Arriba corrieron las ramas que reconocen un beneficio REAL que cubre la copa -admin, institucion con
   * plan, club de la cuenta, cancha PRO- y cada una dejo escrito de donde viene. Lo que queda en
   * `paid_tournament_pro` es lo que no matcheo ninguna: y eso NO se cobra.
   *
   * La regla del dueño, sin excepciones: crear un torneo es gratis para cualquiera -federacion, liga,
   * club, escuela, institucion, profesor, cancha, usuario comun-. Los unicos que pagan son los EQUIPOS
   * al inscribirse (`team_pro` sobre ese equipo, en app/api/tournament-teams).
   *
   * La especificacion vive en `lib/tournament-origin.ts` y la custodia
   * `tests/security/matriz-de-cobro.test.mjs`. Este bloque es el cableado en la ruta.
   */
  if (commercialMode === "paid_tournament_pro") {
    commercialMode = "organizacion_included";
  }

  let venueName = "";
  let venueFallbackHeroUrl: string | null = null;
  if (commercialMode === "venue_pro_included" && venueId) {
    const venueAccess = await hasActiveVenuePro(supabase, auth.user.id, venueId);
    if (!venueAccess.allowed) {
      return NextResponse.json({ error: "Esta cancha no tiene Cancha PRO activa para crear torneos incluidos." }, { status: 403 });
    }
    venueName = venueAccess.venue?.name ?? "";
    venueFallbackHeroUrl = venueAccess.venue?.hero_url || venueAccess.venue?.card_url || venueAccess.venue?.cover_url || venueAccess.venue?.logo_url || null;
  }

  let professorName = "";
  if (commercialMode === "professor_pro_included" && professorId) {
    const professorAccess = await hasActiveProfessorPro(supabase, auth.user.id, professorId);
    if (!professorAccess.allowed) {
      return NextResponse.json({ error: "Este profesor no tiene Professor PRO activo para crear torneos incluidos." }, { status: 403 });
    }
    professorName = professorAccess.professor?.name ?? "";
  }

  /*
   * LA CATEGORIA DEL TORNEO, POR LA MISMA PUERTA QUE LA DE UN EQUIPO
   *
   * `readCategoria` valida que la institucion sea de quien organiza y que la categoria exista en el
   * catalogo. Es la misma funcion que usa el alta de un equipo: no hay dos ideas distintas de que es
   * una categoria valida. Y es opcional: un torneo entre amigos no tiene categoria, y esa es la razon
   * por la que la institucion entra por parametro y no como condicion.
   */
  const datosCategoria = new FormData();
  datosCategoria.set("organizationId", organizationId ?? "");
  for (const campo of ["ageGroupKey", "birthYearFrom", "birthYearTo", "gender", "discipline", "categoryLabel"]) {
    const valor = body[campo];
    datosCategoria.set(campo, valor === undefined || valor === null ? "" : String(valor));
  }

  const categoria = await readCategoria(datosCategoria, supabase, auth.user.id, {
    tipos: TIPOS_ORGANIZADORES,
    mensajeDelDueno: "Solo el dueno de la institucion puede organizar torneos en su nombre.",
    mensajeDelTipo: "Esa ficha no puede organizar torneos: elegi un club, una escuela, un profesor o una federacion."
  });
  if (categoria.error) {
    return NextResponse.json({ error: categoria.error }, { status: categoria.status });
  }

  /*
   * Las columnas nuevas entran SOLO cuando hay institucion. Un torneo entre amigos tiene que seguir
   * siendo, literalmente, el mismo insert de siempre: ni una columna de mas. De paso, si la migracion
   * de la institucion todavia no estuviera aplicada, el camino de siempre no se rompe.
   */
  const campos = categoria.campos ?? {};
  const institucionDelTorneo: Record<string, unknown> = {
    organization_id: campos.organization_id ?? null,
    age_group_key: campos.age_group_key ?? null,
    birth_year_from: campos.birth_year_from ?? null,
    birth_year_to: campos.birth_year_to ?? null,
    gender: campos.gender ?? null,
    discipline: campos.discipline ?? null,
    category_label: campos.category_label ?? null,
    allow_one_year_exception: body.allowOneYearException === true || body.allowOneYearException === "true"
  };

  /* Mismo caso que en `invite-links`: con el cliente del usuario el `upsert` devolvia 403 siempre, porque
     `profiles` no tiene politica de INSERT. Se asegura el perfil con la clave de servicio y se registra el
     error. Y va con `ignoreDuplicates` para NO pisar el nombre que el jugador eligio: esto asegura que la
     fila exista, no la reescribe. Ver el comentario largo en `app/api/invite-links/route.ts`. */
  const clienteDePerfil = createSupabaseServiceClient() ?? supabase;
  const { error: perfilError } = await clienteDePerfil.from("profiles").upsert(
    {
      id: auth.user.id,
      display_name: auth.user.user_metadata?.full_name ?? auth.user.user_metadata?.name ?? auth.user.email?.split("@")[0] ?? "Organizador Fulbito",
      avatar_url: auth.user.user_metadata?.avatar_url ?? null
    },
    { ignoreDuplicates: true, onConflict: "id" }
  );
  if (perfilError) {
    console.error("Fulbito: no se pudo asegurar el perfil al crear el torneo", auth.user.id, perfilError.message);
  }

  const format = normalizeFormat(body.format);
  const fieldMode = normalizeFieldMode(body.fieldMode);
  const maxTeams = normalizeMaxTeams(body.maxTeams, format);
  if (!maxTeams) {
    return NextResponse.json({ error: "Elegi una cantidad de equipos compatible con el formato." }, { status: 400 });
  }
  const teamCountDetail = String(body.teamCountDetail || "").trim();
  const heroUrl = normalizePublicImageUrl(body.heroUrl);
  const rules = String(body.rules || "").trim()
    || `Torneo creado en Fulbito Arena. Formato: ${format}. Cupo: ${maxTeams} equipos. ${teamCountDetail} Los equipos pueden sumarse gratis o activar identidad premium.`;

  const payload = {
    organizer_id: auth.user.id,
    venue_id: commercialMode === "venue_pro_included" ? venueId : null,
    name,
    slug: `${slugify(name)}-${Date.now().toString(36)}`,
    format,
    status: "registration",
    field_mode: fieldMode,
    max_teams: maxTeams,
    starts_on: String(body.startsOn || "") || null,
    ends_on: String(body.endsOn || "") || null,
    playable_weekdays: normalizeWeekdays(body.playableWeekdays),
    playable_start_time: String(body.playableStartTime || "") || null,
    playable_end_time: String(body.playableEndTime || "") || null,
    schedule_notes: String(body.scheduleNotes || "").trim() || null,
    registration_fee: 0,
    rules,
    hero_url: heroUrl || venueFallbackHeroUrl,
    commercial_origin: commercialMode,
    /*
     * NINGUNA COPA NACE IMPAGA (26/10/2026). Aca decia "si el modo es pago, pending_payment": la copa de
     * un usuario comun, de una federacion o de una liga entraba marcada como IMPAGA por un cobro que
     * nunca correspondio, y sin pagina publica. Crear un torneo es gratis para cualquier rol; los unicos
     * que pagan son los EQUIPOS al inscribirse.
     */
    commercial_status: "active",
    /*
     * A QUIEN CONVOCA LA COPA (26/10/2026). `clubs` es una federacion o liga que invita clubes; `teams`
     * es un club, cancha o profesor que invita equipos. Cualquier otra cosa cae en `teams`, que es el
     * comportamiento de siempre: el default no puede cambiar lo que ya funcionaba.
     *
     * La columna entro con default 'teams' y no la leia nadie; esto la empieza a escribir. Todavia NO
     * cambia ningun cobro: la inscripcion de club gratis en copas de federacion viene en el paso
     * siguiente, y hasta entonces `team_pro` se sigue exigiendo igual que hoy.
     */
    audience: body.audience === "clubs" ? "clubs" : "teams",
    commercial_source_venue_id: commercialMode === "venue_pro_included" ? venueId : null,
    // Se agrega solo cuando corresponde. Si la columna viajara siempre, un alta
    // normal romperia mientras la migracion de profesores no este aplicada.
    ...(commercialMode === "professor_pro_included" ? { commercial_source_professor_id: professorId } : {}),
    commercial_note: commercialMode === "venue_pro_included"
      ? `Torneo incluido por Cancha PRO${venueName ? `: ${venueName}` : ""}.`
      : commercialMode === "professor_pro_included"
        ? `Torneo incluido por Professor PRO${professorName ? `: ${professorName}` : ""}.`
        : commercialMode === "admin_grant"
          ? "Torneo bonificado por la administracion de Fulbito: no se cobra el alta."
          : commercialMode === "club_included"
            ? "Torneo del club: no se cobra el alta. El ingreso del club viene de sus equipos."
            : "Pendiente de comprobante Torneo PRO."
  };

  /* La institucion y su categoria entran SOLO cuando hay institucion (ver arriba). */
  if (campos.organization_id) Object.assign(payload, institucionDelTorneo);

  /* El modelo con nombre tambien es opcional, y por el mismo motivo: la pantalla de la app crea
     torneos sin decir cual eligio, y ese camino no puede cambiar. */
  const modelKey = String(body.modelKey || "").trim();
  if (modelKey && MODELOS_DE_TORNEO.some((modelo) => modelo.id === modelKey)) {
    Object.assign(payload, { model_key: modelKey });
  }

  const { data: tournament, error } = await supabase
    .from("tournaments")
    .insert(payload)
    .select("id,name,slug,hero_url,commercial_origin,commercial_status,venue_id,commercial_source_venue_id")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  /*
   * LA PLACA DE ESTE TORNEO SE DIBUJA AHORA, QUE NADIE LA ESTA ESPERANDO.
   *
   * Reportado por el dueño con la invitacion: "que se envia tarda en cargarse la imagen; entonces
   * tendriamos que precalentarla o crearla en nuestra aplicacion y enviarla ya lista". El diagnostico es
   * correcto y la causa es que la placa de 1200x630 -que `next/og` compone y rasteriza- se generaba en el
   * momento en que alguien la miraba: el que recibe el enlace paga la espera, en el peor momento posible,
   * mirando una vista previa a medio cargar.
   *
   * El momento barato es ESTE: el torneo acaba de nacer, el organizador esta mirando la pantalla de
   * "Torneo creado" y todavia no compartio nada. `after()` corre despues de responder -el alta no espera-
   * y `calentarVistaPrevia` no lanza nunca y tiene su propio tope de tiempo, asi que si el calentado falla
   * no se lleva puesto el alta. Es la misma puerta que ya usan la invitacion y el amistoso.
   */
  after(() => calentarVistaPrevia(paginaDeTorneo(String(tournament.slug))));

  return NextResponse.json({
    tournament,
    /* Al organizador no hay nada que cobrarle: el cobro es del equipo al inscribirse. */
    requiresPayment: false,
    includedByVenuePro: commercialMode === "venue_pro_included",
    includedByProfessorPro: commercialMode === "professor_pro_included",
    /* El torneo del club no se cobra: lo cubre el club, y el ingreso viene del equipo. */
    includedByClub: commercialMode === "club_included",
    /*
     * Las mismas tres banderas del panel, mas esta. `esTorneoBonificado` de `lib/tournament-bonus.ts` ya
     * sabe leer los tres origenes de una sola vez, asi que el cliente no depende de estas banderas: se
     * devuelven para que la respuesta diga con palabras propias por que no se cobro, y para poder
     * depurar un alta mirando lo que el servidor contesto.
     */
    bonificadoPorAdmin: commercialMode === "admin_grant"
  });
}
