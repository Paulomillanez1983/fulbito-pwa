import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/*
 * ACEPTAR LA INVITACION DE UN CLUB: sumar mi equipo a su categoria.
 *
 * TODA LA OPERACION VIVE EN LA BASE, Y ESO ES DELIBERADO
 *
 * Son dos escrituras que tienen que pasar juntas: el equipo queda en el club con la categoria que el
 * club le ofrece, y la invitacion queda consumida. Si se hacen desde aca, entre una y otra hay un
 * momento en que la invitacion ya se uso pero sigue viva, y el mismo link entra dos veces.
 *
 * Y hay un problema de permisos que no se puede resolver desde la ruta: marcar la invitacion como usada
 * es escribir en `club_invites`, donde solo puede escribir el dueno del CLUB. El que acepta es el dueno
 * del EQUIPO, o sea otra persona. Con RLS, esa segunda escritura afectaria cero filas y la invitacion
 * quedaria viva para siempre.
 *
 * Por eso la operacion entera es `public.accept_club_invite`, que ademas bloquea la fila de la
 * invitacion (`for update`) para que dos personas tocando "sumar" al mismo tiempo no entren las dos.
 * Es el mismo patron que `accept_tournament_team_invite`, que ya existia para inscribir equipos a copas.
 *
 * Esta ruta no valida: traduce. Su trabajo es que el rechazo se lea en castellano y no como un codigo
 * de error de Postgres.
 */
export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: sesion } = await supabase.auth.getUser();
  const user = sesion.user;
  if (!user) return NextResponse.json({ error: "Entra para sumar tu equipo." }, { status: 401 });

  const formData = await request.formData();
  const code = String(formData.get("code") || "").trim();
  const teamId = String(formData.get("teamId") || "").trim();
  if (!code) return NextResponse.json({ error: "Falta la invitacion." }, { status: 400 });
  if (!teamId) return NextResponse.json({ error: "Elegi cual de tus equipos sums." }, { status: 400 });

  const { data, error } = await supabase.rpc("accept_club_invite", {
    club_invite_code: code,
    team_id: teamId
  });

  if (error) {
    const mensaje = error.message || "";
    /* Los codigos los levanta la funcion a proposito: 42501 es "no podes", el resto es "no existe o ya no sirve". */
    if (error.code === "42501") return NextResponse.json({ error: mensaje }, { status: 403 });
    if (error.code === "P0002") return NextResponse.json({ error: mensaje }, { status: 410 });
    return NextResponse.json({ error: mensaje || "No se pudo sumar el equipo." }, { status: 400 });
  }

  return NextResponse.json({ ok: true, organizationId: data });
}
