import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { TIPOS_CON_EQUIPOS } from "@/lib/team-category-input";

/*
 * EL CUERPO TECNICO DE UNA CATEGORIA: sumar y quitar gente.
 *
 * QUE ES ESTO EN LA VIDA REAL
 *
 * El DT de la 2013, el ayudante, el delegado que lleva la planilla. Cambia cada temporada y el club lo
 * tiene que poder decir sin llamar a nadie. Antes de esta ruta no habia ni tabla: un club podia cargar
 * los jugadores de una categoria y no podia decir quien la dirigia.
 *
 * QUIEN PUEDE CARGARLO
 *
 * Quien dirige ese equipo hoy: el dueno del equipo, o el dueno del club al que pertenece. La misma
 * regla que la politica `team staff is loaded by its team` de la base, escrita tambien aca para poder
 * explicar el rechazo en castellano en vez de devolver un error de permisos pelado.
 *
 * POR QUE NO SE EXIGE CUENTA EN LA APP
 *
 * Porque en un club de barrio el DT no siempre la tiene, y pedirle que se registre para figurar dejaria
 * el dato sin cargar, que es exactamente el problema que esta funcion viene a resolver. El nombre es
 * obligatorio; el perfil, opcional.
 */

const ROLES_VALIDOS = ["coach", "assistant", "delegate", "kinesiologist", "staff"];

/** "Esa persona ya figura en ese rol": el codigo de Postgres para una clave unica repetida. */
const CLAVE_REPETIDA = "23505";

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: sesion } = await supabase.auth.getUser();
  const user = sesion.user;
  if (!user) return NextResponse.json({ error: "Entra para cargar el cuerpo tecnico." }, { status: 401 });

  const formData = await request.formData();
  const accion = String(formData.get("accion") || "sumar").trim();
  const teamId = String(formData.get("teamId") || "").trim();
  if (!teamId) return NextResponse.json({ error: "Falta el equipo." }, { status: 400 });

  const { data: equipo } = await supabase
    .from("teams")
    .select("id,owner_id,organization_id")
    .eq("id", teamId)
    .maybeSingle();
  if (!equipo) return NextResponse.json({ error: "No encontramos ese equipo." }, { status: 404 });

  /* Puede dirigirlo el dueno del equipo o el dueno del club al que pertenece. */
  let autorizado = equipo.owner_id === user.id;
  if (!autorizado && equipo.organization_id) {
    const { data: club } = await supabase
      .from("professors")
      .select("id,owner_id,kind")
      .eq("id", equipo.organization_id)
      .maybeSingle();
    autorizado = Boolean(
      club && club.owner_id === user.id && TIPOS_CON_EQUIPOS.includes(String(club.kind))
    );
  }
  if (!autorizado) {
    return NextResponse.json(
      { error: "Solo el dueno del equipo o del club puede cargar su cuerpo tecnico." },
      { status: 403 }
    );
  }

  if (accion === "quitar") {
    const id = String(formData.get("id") || "").trim();
    if (!id) return NextResponse.json({ error: "Falta la persona." }, { status: 400 });
    /*
     * El `select` no es decorativo: con RLS, un delete que no pasa la politica no da error, borra CERO
     * filas. Sin mirar cuantas volvieron, un rechazo se leeria como un exito.
     */
    const { data: borrado, error } = await supabase
      .from("team_staff")
      .delete()
      .eq("id", id)
      .eq("team_id", teamId)
      .select("id");
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    if (!borrado || borrado.length === 0) {
      return NextResponse.json({ error: "No se pudo quitar: esa persona ya no estaba." }, { status: 403 });
    }
    return NextResponse.json({ ok: true });
  }

  const displayName = String(formData.get("displayName") || "").trim();
  const role = String(formData.get("role") || "coach").trim();
  if (!displayName) return NextResponse.json({ error: "Escribi el nombre de la persona." }, { status: 400 });
  if (displayName.length > 60) {
    return NextResponse.json({ error: "El nombre no puede pasar de 60 caracteres." }, { status: 400 });
  }
  if (!ROLES_VALIDOS.includes(role)) {
    return NextResponse.json({ error: "Ese rol no existe." }, { status: 400 });
  }

  const { data: creado, error } = await supabase
    .from("team_staff")
    .insert({ team_id: teamId, display_name: displayName, role, created_by: user.id })
    .select("id,display_name,role");
  if (error) {
    if (error.code === CLAVE_REPETIDA) {
      return NextResponse.json({ error: "Esa persona ya figura en ese rol." }, { status: 409 });
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, persona: creado?.[0] ?? null });
}
