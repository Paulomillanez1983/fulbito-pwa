import { NextResponse, type NextRequest } from "next/server";
import { siteUrl } from "@/lib/site";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { readCategoria } from "@/lib/team-category-input";

/*
 * EL CLUB INVITA A UN EQUIPO A UNA DE SUS CATEGORIAS.
 *
 * QUE RESUELVE
 *
 * Hasta aca un club solo podia crear sus propias categorias y asignarse un equipo propio. Eso deja
 * afuera el caso real: la categoria que hasta ahora manejaba otra persona —un DT con su cuenta, un
 * grupo de amigos que ya juega— y que el club quiere sumar. Sin esta puerta, la unica forma era que esa
 * persona le pasara el equipo a mano, que es lo mismo que no poder.
 *
 * LA CATEGORIA LA VALIDA LA MISMA PUERTA QUE EL ALTA DE UN EQUIPO
 *
 * `readCategoria` comprueba que el club sea de quien invita y que la categoria exista en el catalogo.
 * Es la misma funcion que usa `POST /api/teams`, asi que no hay dos ideas distintas de que es una
 * categoria valida. El club ES el dueno de sus categorias; el equipo que acepte no elige nada, recibe
 * la categoria que el club le ofrece.
 *
 * UNA INVITACION VIVA POR CATEGORIA
 *
 * Si ya hay una invitacion sin usar para esa categoria, se devuelve la misma en vez de generar otra: dos
 * links para lo mismo terminan en "no me acuerdo cual te mande". Ademas hay un indice unico parcial en
 * la base que lo garantiza aunque dos pedidos entren al mismo tiempo.
 */

/** Un mes alcanza para que el club se organice y para que el link no quede vivo para siempre. */
const DIAS_DE_VALIDEZ = 30;

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: sesion } = await supabase.auth.getUser();
  const user = sesion.user;
  if (!user) return NextResponse.json({ error: "Entra para invitar equipos." }, { status: 401 });

  const formData = await request.formData();
  const accion = String(formData.get("accion") || "invitar").trim();

  /* Revocar: el link deja de servir. Es una salida, no un pedido de soporte. */
  if (accion === "revocar") {
    const invitacionId = String(formData.get("invitacionId") || "").trim();
    if (!invitacionId) return NextResponse.json({ error: "Falta la invitacion." }, { status: 400 });
    const { data: revocada, error } = await supabase
      .from("club_invites")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", invitacionId)
      .select("id");
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    if (!revocada || revocada.length === 0) {
      return NextResponse.json({ error: "No podes revocar esa invitacion." }, { status: 403 });
    }
    return NextResponse.json({ ok: true, revocada: true });
  }

  const clubId = String(formData.get("organizationId") || "").trim();
  if (!clubId) return NextResponse.json({ error: "Falta el club." }, { status: 400 });

  /* El mismo formulario que recibe el alta de un equipo, por la misma puerta de validacion. */
  const datos = new FormData();
  datos.set("organizationId", clubId);
  for (const campo of ["ageGroupKey", "birthYearFrom", "birthYearTo", "gender", "discipline", "categoryLabel"]) {
    datos.set(campo, String(formData.get(campo) ?? ""));
  }

  const categoria = await readCategoria(datos, supabase, user.id);
  if (categoria.error) {
    return NextResponse.json({ error: categoria.error }, { status: categoria.status });
  }

  const campos = categoria.campos ?? {};
  const clave = (campos.age_group_key as string | null) ?? "";
  const desde = (campos.birth_year_from as number | null) ?? null;
  const hasta = (campos.birth_year_to as number | null) ?? null;

  /* Una invitacion tiene que decir A QUE categoria se esta invitando: sin eso no hay nada que ofrecer. */
  if (!clave && desde === null && hasta === null) {
    return NextResponse.json(
      { error: "Elegi la categoria que le vas a ofrecer al equipo." },
      { status: 400 }
    );
  }

  const enlace = (code: string) => `${siteUrl}/c/${encodeURIComponent(code)}`;

  const { data: vivas } = await supabase
    .from("club_invites")
    .select("id,code,age_group_key,expires_at")
    .eq("organization_id", clubId)
    .is("revoked_at", null)
    .is("used_at", null)
    .order("created_at", { ascending: false })
    .limit(12);

  const reutilizable = (vivas ?? []).find((fila) => {
    if (((fila.age_group_key as string | null) ?? "") !== clave) return false;
    const vence = fila.expires_at as string | null;
    return !vence || new Date(vence).getTime() > Date.now();
  });

  if (reutilizable) {
    return NextResponse.json({
      ok: true,
      reusada: true,
      invitacion: { id: reutilizable.id, code: reutilizable.code, url: enlace(reutilizable.code) }
    });
  }

  const { data: creada, error } = await supabase
    .from("club_invites")
    .insert({
      organization_id: clubId,
      created_by: user.id,
      age_group_key: campos.age_group_key ?? null,
      birth_year_from: desde,
      birth_year_to: hasta,
      gender: campos.gender ?? null,
      discipline: campos.discipline ?? null,
      category_label: campos.category_label ?? null,
      expires_at: new Date(Date.now() + DIAS_DE_VALIDEZ * 24 * 60 * 60 * 1000).toISOString()
    })
    .select("id,code,expires_at")
    .single();

  if (error) {
    /* El indice unico parcial: hay una viva para esa categoria y no la encontro la lectura de arriba. */
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "Ya tenes una invitacion viva para esa categoria." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    reusada: false,
    invitacion: { id: creada.id, code: creada.code, url: enlace(creada.code) }
  });
}
