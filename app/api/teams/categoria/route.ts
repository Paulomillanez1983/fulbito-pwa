import { NextResponse, type NextRequest } from "next/server";
import { seasonYear, teamCategoryLabel } from "@/lib/categories";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { readCategoria } from "@/lib/team-category-input";

/*
 * CAMBIAR LA CATEGORIA DE UN EQUIPO QUE YA EXISTE.
 *
 * POR QUE HACIA FALTA ESTA PUERTA
 *
 * El alta sabia guardar una categoria y no habia forma de corregirla. Con eso, un club que ya tenia sus
 * categorias cargadas —de antes de que existiera el catalogo, o con la banda mal puesta, o creadas por
 * alguien que ya no esta— veia el error en su panel y no tenia con que sacarlo. Es la peor combinacion:
 * el dato se muestra y no se puede arreglar.
 *
 * Tambien resuelve el otro caso, que es el mas comun en un club que arranca: un equipo que hoy es "de
 * amigos" y manana pasa a ser la 2013 del club. Se le elige el club y la categoria en el mismo paso.
 *
 * LA VALIDACION ES LA MISMA QUE LA DEL ALTA, Y ESO NO ES CASUALIDAD
 *
 * La categoria entra por `readCategoria`, el mismo modulo que usa `POST /api/teams`. Si cada puerta
 * validara por su cuenta, tarde o temprano una aceptaria lo que la otra rechaza y el dato quedaria
 * distinto segun por donde entro.
 */
export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: sesion } = await supabase.auth.getUser();
  const user = sesion.user;
  if (!user) return NextResponse.json({ error: "Entra para cambiar la categoria." }, { status: 401 });

  const formData = await request.formData();
  const teamId = String(formData.get("teamId") || "").trim();
  if (!teamId) return NextResponse.json({ error: "Falta el equipo." }, { status: 400 });

  const { data: equipo } = await supabase
    .from("teams")
    .select("id,owner_id,organization_id")
    .eq("id", teamId)
    .maybeSingle();
  if (!equipo) return NextResponse.json({ error: "No encontramos ese equipo." }, { status: 404 });

  /* El club puede venir del formulario (para sumar un equipo suelto a un club) o ser el que ya tiene. */
  const clubPedido = String(formData.get("organizationId") || "").trim();
  const organizationId = clubPedido || String(equipo.organization_id || "").trim();
  if (!organizationId) {
    return NextResponse.json(
      { error: "Un equipo de amigos no tiene categoria: elegi de que club es." },
      { status: 400 }
    );
  }

  /* Se arma el mismo formulario que recibe el alta y se lo pasa por la misma puerta de validacion. */
  const datos = new FormData();
  datos.set("organizationId", organizationId);
  for (const campo of ["ageGroupKey", "birthYearFrom", "birthYearTo", "gender", "discipline", "categoryLabel"]) {
    datos.set(campo, String(formData.get(campo) ?? ""));
  }

  const categoria = await readCategoria(datos, supabase, user.id);
  if (categoria.error) {
    return NextResponse.json({ error: categoria.error }, { status: categoria.status });
  }

  /*
   * El `select` no es decorativo y conviene decirlo: con RLS, un update que no pasa la politica NO da
   * error, afecta CERO filas. Sin mirar cuantas volvieron, un rechazo se leeria como un exito.
   */
  /* Desde aca hay campos: `readCategoria` devuelve los campos o un error, nunca las dos cosas. */
  const campos: Record<string, unknown> = categoria.campos ?? {};

  const { data: actualizado, error } = await supabase
    .from("teams")
    .update(campos)
    .eq("id", teamId)
    .select("id,organization_id,birth_year_from,birth_year_to,gender,discipline,category_label,age_group_key");

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!actualizado || actualizado.length === 0) {
    return NextResponse.json({ error: "No podes cambiarle la categoria a ese equipo." }, { status: 403 });
  }

  const fila = actualizado[0] as Record<string, unknown>;
  return NextResponse.json({
    ok: true,
    categoria: teamCategoryLabel(
      {
        birth_year_from: (fila.birth_year_from as number | null) ?? null,
        birth_year_to: (fila.birth_year_to as number | null) ?? null,
        gender: (fila.gender as string | null) ?? null,
        discipline: (fila.discipline as string | null) ?? null,
        category_label: (fila.category_label as string | null) ?? null
      },
      seasonYear()
    )
  });
}
