import { NextResponse, type NextRequest } from "next/server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resumenDeTorneo } from "@/lib/tarjeta-de-torneo";
import { getTournamentAccess } from "@/lib/tournament-access";

export const dynamic = "force-dynamic";

/**
 * ARCHIVAR Y ELIMINAR UN TORNEO.
 *
 * LA DECISION, 07/10/2026. El dueño pidio "la posibilidad de eliminar un torneo" y delego el resto: "decidi
 * vos". La decision fue: ARCHIVAR ES LA ACCION PRINCIPAL, ELIMINAR SOLO SI EL TORNEO ESTA VACIO.
 *
 * Su torneo tiene 16 equipos y 31 partidos cargados. Con ese contenido, "eliminar" casi nunca es lo que se
 * quiere: lo que se quiere es que no ensucie la lista, y eso es archivar -que ademas se puede deshacer-. El
 * estado "archived" ya existia en el modelo, asi que archivar no toca la estructura de la base.
 *
 * POR QUE EL SERVIDOR REPITE EL CHEQUEO QUE YA HACE LA PANTALLA
 *
 * `lib/tarjeta-de-torneo.ts` decide, con los mismos numeros, si el boton de eliminar se puede tocar. Aca se
 * vuelve a mirar. Un boton apagado no es una defensa: es una sugerencia. El unico lugar donde se puede
 * impedir de verdad que se pierda una temporada entera es el servidor, y por eso el chequeo vive en los dos
 * lados y sale de LA MISMA funcion, para que no puedan discrepar.
 */

type RouteContext = {
  params: Promise<{ tournamentId: string }>;
};

/**
 * Cuantos partidos y equipos tiene el torneo.
 *
 * SI LA CUENTA FALLA, SE DEVUELVE `null` Y NO SE BORRA. Es la direccion segura: si no se pudo verificar que
 * el torneo esta vacio, la respuesta correcta no es "adelante", es "no". Un error de red no puede terminar
 * en una temporada borrada.
 */
async function contenidoDelTorneo(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  tournamentId: string
): Promise<{ partidosCargados: number; equiposAnotados: number } | null> {
  if (!supabase) return null;

  const partidos = await supabase.from("matches").select("id", { count: "exact", head: true }).eq("tournament_id", tournamentId);
  if (partidos.error) return null;

  /*
   * `tournament_teams` NO TIENE COLUMNA `id`: su clave primaria es compuesta (`tournament_id, team_id`,
   * `supabase/catalogo.json`). Pedir `id` hacia que PostgREST contestara 42703, la funcion devolviera
   * `null` y el DELETE respondiera 503 "no se pudo verificar que el torneo este vacio" SIEMPRE: ningun
   * torneo se podia borrar. Se cuenta por `team_id`, que si existe y no cambia el numero.
   */
  const equipos = await supabase.from("tournament_teams").select("team_id", { count: "exact", head: true }).eq("tournament_id", tournamentId);
  if (equipos.error) return null;

  return { equiposAnotados: equipos.count ?? 0, partidosCargados: partidos.count ?? 0 };
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const { tournamentId } = await context.params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para administrar este torneo." }, { status: 401 });

  const access = await getTournamentAccess({ supabase, tournamentId, userId: auth.user.id });
  if (!access.isOrganizer && !access.canManageStaff) {
    return NextResponse.json({ error: "Solo quien organiza este torneo puede archivarlo." }, { status: 403 });
  }

  let body: { archived?: boolean };
  try {
    body = (await request.json()) as { archived?: boolean };
  } catch {
    return NextResponse.json({ error: "Solicitud invalida." }, { status: 400 });
  }
  if (typeof body.archived !== "boolean") {
    return NextResponse.json({ error: "Falta si el torneo queda archivado o no." }, { status: 400 });
  }

  /*
    P1.1 · DES-ARCHIVAR YA NO ROMPE (11/10/2026)

    LO QUE PASABA: des-archivar escribia `status: "published"`, y `published` NO existe en el enum
    `tournament_status`, que solo acepta `draft`, `registration`, `active`, `completed` y `archived`
    (20260608133909_init_fulbito_arena_schema.sql). La base rechazaba el valor, la respuesta era un 500
    y el torneo quedaba archivado: no habia forma de sacarlo de ahi desde la app.

    LO QUE HACE AHORA: volver a `active`, que es un estado valido y el que corresponde a un torneo que
    se saca del archivo para seguir jugandose. Si algun dia hiciera falta devolverlo exactamente al
    estado que tenia antes de archivarlo, hace falta guardar ese estado previo en una columna: hoy la
    tabla no lo guarda, y por eso no se puede adivinar.
  */
  const { data: updated, error: updateError } = await supabase
    .from("tournaments")
    .update({ status: body.archived ? "archived" : "active" })
    .eq("id", tournamentId)
    .select("id,status")
    .maybeSingle();

  if (updateError) return NextResponse.json({ error: "No se pudo cambiar el estado del torneo." }, { status: 500 });
  if (!updated) return NextResponse.json({ error: "Ese torneo no existe." }, { status: 404 });

  return NextResponse.json({ archived: updated.status === "archived", tournamentId: updated.id });
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const { tournamentId } = await context.params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para administrar este torneo." }, { status: 401 });

  const access = await getTournamentAccess({ supabase, tournamentId, userId: auth.user.id });
  if (!access.isOrganizer) return NextResponse.json({ error: "Solo quien organiza este torneo puede eliminarlo." }, { status: 403 });

  const { data: torneo } = await supabase
    .from("tournaments")
    .select("name,status,starts_on,max_teams")
    .eq("id", tournamentId)
    .maybeSingle();
  if (!torneo) return NextResponse.json({ error: "Ese torneo no existe." }, { status: 404 });

  const contenido = await contenidoDelTorneo(supabase, tournamentId);
  if (!contenido) {
    return NextResponse.json(
      { error: "No se pudo verificar que el torneo este vacio. Por seguridad no se borro nada." },
      { status: 503 }
    );
  }

  // La MISMA funcion que usa la pantalla: el motivo que lee el usuario y el que aplica el servidor no pueden
  // decir cosas distintas.
  const resumen = resumenDeTorneo({ ...contenido, tournament: torneo });
  if (!resumen.puedeEliminar) {
    return NextResponse.json({ error: resumen.motivoDeBloqueo ?? "Ese torneo tiene contenido." }, { status: 409 });
  }

  /*
    SE COMPRUEBA QUE BORRO, NO SE SUPONE (28/10/2026). Antes esto era `.delete().eq()` y listo: con RLS
    activo y sin política de DELETE, Postgres borra cero filas y no devuelve error, así que la API
    respondía `deleted: true` mientras el torneo seguía en la base y la pantalla escribía "El torneo se
    elimino.". El `select("id")` hace que PostgREST devuelva las filas afectadas: si vuelve vacío, no se
    borró nada y hay que decirlo, no festejarlo.
  */
  const { data: borrados, error: deleteError } = await supabase
    .from("tournaments")
    .delete()
    .eq("id", tournamentId)
    .select("id");
  if (deleteError) return NextResponse.json({ error: "No se pudo eliminar el torneo." }, { status: 500 });
  if (!borrados?.length) {
    return NextResponse.json(
      { error: "La base no borro el torneo: falta el permiso de borrado. No se elimino nada." },
      { status: 409 }
    );
  }

  return NextResponse.json({ deleted: true, tournamentId });
}
