import { NextResponse, type NextRequest } from "next/server";
import { compitenEnLaMismaCategoria, seasonYear } from "@/lib/categories";
import { CODIGO_TORNEO_COMPLETO, MENSAJE_TORNEO_COMPLETO, lugarEnElTorneo } from "@/lib/lugar-en-el-torneo";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/*
 * ¿ESTE EQUIPO JUEGA LA CATEGORIA DE ESTA COPA?
 *
 * Hasta hoy nadie se lo preguntaba: un equipo de 2013 podia inscribirse en una copa pensada para 2011,
 * porque el torneo ni siquiera guardaba de que categoria era. Se compara con la MISMA funcion que usa
 * el panel de la federacion para cruzar clubes (`compitenEnLaMismaCategoria`), asi que la regla de
 * quien juega con quien es una sola en toda la app: banda, genero y disciplina, con la excepcion de un
 * ano para los clubes de pueblo si el organizador la habilito.
 *
 * Devuelve el motivo del rechazo, o null si puede jugar.
 */
async function motivoParaNoInscribir(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  tournamentId: string,
  team: {
    birth_year_from: number | null;
    birth_year_to: number | null;
    gender: string | null;
    discipline: string | null;
  }
): Promise<string | null> {
  const { data: torneo, error } = await supabase
    .from("tournaments")
    .select("id,name,birth_year_from,birth_year_to,gender,discipline,allow_one_year_exception")
    .eq("id", tournamentId)
    .maybeSingle();
  if (error) return error.message;
  if (!torneo) return "No se encontro la copa.";

  /* Una copa de amigos no tiene categoria: no hay nada que validar. */
  if (torneo.birth_year_from === null && torneo.birth_year_to === null) return null;

  if (team.birth_year_from === null && team.birth_year_to === null) {
    return "Ese equipo no tiene categoria por edad: cargala antes de inscribirlo en una copa por categoria.";
  }

  const compite = compitenEnLaMismaCategoria(
    {
      birth_year_from: torneo.birth_year_from as number | null,
      birth_year_to: torneo.birth_year_to as number | null,
      gender: torneo.gender as string | null,
      discipline: torneo.discipline as string | null
    },
    team,
    seasonYear(),
    { permitirExcepcionDeUnAno: torneo.allow_one_year_exception === true }
  );

  if (!compite) {
    return torneo.allow_one_year_exception
      ? "Ese equipo no juega la categoria de esta copa."
      : "Ese equipo no juega la categoria de esta copa, y el organizador no habilito la excepcion de un ano.";
  }
  return null;
}

/*
 * EL CUPO SE MIRA ANTES DE ESCRIBIR, NO DESPUES (15/10/2026).
 *
 * Antes esta ruta dependia del texto del trigger `validar_cupo_de_la_copa`, que corta la inscripcion DESPUES
 * de intentarla y devuelve un 400 generico con el volcado del trigger. Ahora responde con el MISMO codigo y
 * mensaje de producto que la ruta que crea el pago (`torneo_completo`), con la MISMA fuente de verdad
 * (`lugarEnElTorneo`): una sola regla de cupo en toda la app.
 *
 * SI EL CUPO NO SE PUEDE LEER, NO SE BLOQUEA LA INSCRIPCION: la base sigue siendo el ultimo guardia y un
 * fallo de lectura no puede impedir inscribir (regla de la casa: no tengamos retrocesos).
 */
async function respuestaSiLaCopaEstaLlena(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  tournamentId: string
): Promise<NextResponse | null> {
  const lugar = await lugarEnElTorneo(supabase, tournamentId).catch(() => null);
  if (!lugar || lugar.hayLugar) return null;
  return NextResponse.json({ error: MENSAJE_TORNEO_COMPLETO, code: CODIGO_TORNEO_COMPLETO }, { status: 409 });
}

async function readPayload(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = await request.json();
    return {
      teamId: String(body.teamId || "").trim(),
      tournamentId: String(body.tournamentId || "").trim(),
      inviteCode: String(body.inviteCode || "").trim()
    };
  }

  const formData = await request.formData();
  return {
    teamId: String(formData.get("teamId") || "").trim(),
    tournamentId: String(formData.get("tournamentId") || "").trim(),
    inviteCode: String(formData.get("inviteCode") || "").trim()
  };
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para inscribir tu equipo." }, { status: 401 });

  const { teamId, tournamentId, inviteCode } = await readPayload(request);
  if (!teamId || (!tournamentId && !inviteCode)) return NextResponse.json({ error: "Falta equipo o copa para inscribir." }, { status: 400 });

  const { data: team, error: teamError } = await supabase
    .from("teams")
    .select("id,name,owner_id,birth_year_from,birth_year_to,gender,discipline")
    .eq("id", teamId)
    .maybeSingle();

  if (teamError) return NextResponse.json({ error: teamError.message }, { status: 400 });
  if (!team) return NextResponse.json({ error: "No se encontro el equipo." }, { status: 404 });
  /* Decia "el dueno del club": era correcto cuando un equipo ERA un club. Ahora que los clubes existen
     de verdad, le hablaba al dueno equivocado. Es el dueno del EQUIPO. */
  if (team.owner_id !== auth.user.id) {
    return NextResponse.json({ error: "Solo el dueno del equipo puede inscribirlo en esta copa." }, { status: 403 });
  }

  /*
   * TODOS LOS EQUIPOS SON EQUIPO PRO: SIN SUSCRIPCION VIGENTE NO HAY INSCRIPCION.
   *
   * Esta ruta inscribia el equipo con `status: "approved"` sin mirar ningun pago, asi que un equipo
   * podia competir gratis aunque su Equipo Pro estuviera vencido o nunca hubiera existido. Cerrar
   * solo el alta de equipos no alcanzaba: la inscripcion es el momento en que el equipo recibe el
   * valor, y por lo tanto donde la regla tiene que valer.
   *
   * La inscripcion que hace el pago NO pasa por aca (va por `applyPostApprovalActions`), asi que este
   * control no puede romper el flujo pago.
   */
  const { data: teamEntitlement, error: entitlementError } = await supabase
    .from("account_entitlements")
    .select("id,expires_at")
    .eq("owner_id", auth.user.id)
    .eq("plan_code", "team_pro")
    .eq("target_type", "team")
    .eq("target_id", team.id)
    .order("expires_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  if (entitlementError) return NextResponse.json({ error: entitlementError.message }, { status: 400 });

  const expiresAt = teamEntitlement?.expires_at ? new Date(teamEntitlement.expires_at).getTime() : null;
  const tieneEquipoPro = Boolean(teamEntitlement) && (expiresAt === null || expiresAt > Date.now());
  if (!tieneEquipoPro) {
    return NextResponse.json(
      {
        error: "Todos los equipos son Equipo Pro: activa Equipo Pro antes de inscribir el equipo.",
        code: "team_pro_required",
        planCode: "team_pro"
      },
      { status: 402 }
    );
  }

  let resolvedTournamentId = tournamentId;
  if (inviteCode) {
    /*
     * LA INVITACION SE RESUELVE ANTES DE ACEPTARLA.
     *
     * No es un paso de mas: el RPC de aceptacion ESCRIBE la inscripcion en el momento, y una
     * inscripcion no se puede deshacer desde aca. Para poder rechazar por categoria —o por cupo, que
     * ahora se mira aca mismo antes de que escriba— hay que saber de que copa se trata ANTES de que escriba.
     */
    const { data: filas, error: resolveError } = await supabase.rpc("resolve_invite_link", {
      invite_code: inviteCode
    });
    if (resolveError) return NextResponse.json({ error: resolveError.message }, { status: 400 });
    const invitacion = ((filas ?? []) as { tournament_id: string | null }[])[0];
    if (!invitacion?.tournament_id) {
      return NextResponse.json({ error: "Esa invitacion ya no sirve." }, { status: 400 });
    }
    resolvedTournamentId = String(invitacion.tournament_id);

    const motivo = await motivoParaNoInscribir(supabase, resolvedTournamentId, team);
    if (motivo) return NextResponse.json({ error: motivo }, { status: 400 });

    const copaLlena = await respuestaSiLaCopaEstaLlena(supabase, resolvedTournamentId);
    if (copaLlena) return copaLlena;

    const { data: acceptedTournamentId, error: inviteError } = await supabase.rpc("accept_tournament_team_invite", {
      invite_code: inviteCode,
      accepted_team_id: team.id
    });
    if (inviteError) return NextResponse.json({ error: inviteError.message }, { status: 400 });
    resolvedTournamentId = String(acceptedTournamentId || "");
  } else {
    const motivo = await motivoParaNoInscribir(supabase, resolvedTournamentId, team);
    if (motivo) return NextResponse.json({ error: motivo }, { status: 400 });

    const copaLlena = await respuestaSiLaCopaEstaLlena(supabase, resolvedTournamentId);
    if (copaLlena) return copaLlena;

    const { error: enrollError } = await supabase
      .from("tournament_teams")
      .upsert(
        { tournament_id: resolvedTournamentId, team_id: team.id, status: "approved" },
        { onConflict: "tournament_id,team_id" }
      );

    if (enrollError) return NextResponse.json({ error: enrollError.message }, { status: 400 });
  }

  const { data: tournament, error: tournamentError } = await supabase
    .from("tournaments")
    .select("id,name,field_mode")
    .eq("id", resolvedTournamentId)
    .maybeSingle();

  if (tournamentError) return NextResponse.json({ error: tournamentError.message }, { status: 400 });
  if (!tournament) return NextResponse.json({ error: "No se encontro la copa." }, { status: 404 });

  return NextResponse.json({
    team: { id: team.id, name: team.name },
    tournament: { id: tournament.id, name: tournament.name, fieldMode: tournament.field_mode }
  });
}
