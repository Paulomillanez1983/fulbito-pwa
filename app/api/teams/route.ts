import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para crear tu equipo." }, { status: 401 });

  const formData = await request.formData();
  const name = String(formData.get("teamName") || "").trim();
  if (!name) return NextResponse.json({ error: "El equipo necesita nombre." }, { status: 400 });

  const tournamentId = String(formData.get("tournamentId") || "").trim();
  const inviteCode = String(formData.get("inviteCode") || "").trim();
  let effectiveTournamentId = tournamentId;

  if (inviteCode) {
    const { data: inviteRows, error: inviteError } = await supabase.rpc("resolve_invite_link", { invite_code: inviteCode });
    if (inviteError) return NextResponse.json({ error: inviteError.message }, { status: 400 });
    const invite = Array.isArray(inviteRows) ? inviteRows[0] as { kind?: string; tournament_id?: string | null } | undefined : null;
    if (!invite) return NextResponse.json({ error: "La invitacion no existe, vencio o fue revocada." }, { status: 400 });
    if (invite.kind !== "tournament_team") return NextResponse.json({ error: "Esta invitacion no permite crear un equipo nuevo." }, { status: 400 });
    if (!invite.tournament_id) return NextResponse.json({ error: "La invitacion no tiene torneo asociado." }, { status: 400 });
    if (effectiveTournamentId && effectiveTournamentId !== invite.tournament_id) return NextResponse.json({ error: "La invitacion no corresponde a esta copa." }, { status: 400 });
    effectiveTournamentId = invite.tournament_id;
  }

  /*
   * NINGUN EQUIPO ES GRATIS.
   *
   * Este endpoint creaba un equipo sin cobrar y lo inscribia en el torneo con `status: "approved"`,
   * sin comprobar ningun pago. Era el UNICO camino por el que un equipo podia existir y competir sin
   * pagar, asi que el modelo "todos los equipos son Equipo Pro" no se cumplia aunque los precios
   * estuvieran bien puestos: la regla se esquivaba por aca.
   *
   * El camino pago ya hace todo esto y mejor: al confirmarse el pago de Equipo Pro, el borrador
   * `kind: "team"` crea el equipo y `mercadopago_post_approval_team_enrollment` lo inscribe en el
   * torneo activo. La pieza no habia que construirla: habia que dejar de esquivarla.
   *
   * Se responde con lo que el cliente tiene que hacer, no con un error seco, para que la pantalla
   * pueda llevar al pago en vez de dejar al usuario en un callejon sin salida.
   */
  return NextResponse.json(
    {
      error: "Todos los equipos son Equipo Pro. Activa Equipo Pro y el equipo se crea con el pago.",
      code: "team_pro_required",
      planCode: "team_pro",
      tournamentId: effectiveTournamentId || null
    },
    { status: 402 }
  );
}
