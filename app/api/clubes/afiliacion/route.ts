import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { TIPOS_CON_EQUIPOS } from "@/lib/team-category-input";

/*
 * AFILIAR UN CLUB A UNA FEDERACION (Y DESAFILIARLO).
 *
 * POR QUE HACIA FALTA ESTA PUERTA
 *
 * La afiliacion ya existia en el modelo —es la columna `parent_id` de `professors`, la federacion
 * apuntada desde la ficha del club— y no habia NINGUNA forma de escribirla desde la app. Sin esta
 * puerta, el panel de la federacion quedaba vacio para siempre: la pantalla estaba hecha y el dato no
 * tenia como llegar. Es el tipo de agujero que no se ve leyendo el codigo de la pantalla.
 *
 * LA REGLA DE VISIBILIDAD, DICHA SIN VUELTAS
 *
 * Un club solo puede afiliarse a una federacion que PUEDA LEER, y las fichas de `professors` se leen si
 * son propias, si estan verificadas o si la cuenta es administradora. En la practica: a una federacion
 * verificada, o a una propia. No es una limitacion tecnica que haya que disimular —es el mismo criterio
 * del directorio, donde una ficha sin verificar tampoco se publica— pero tiene que estar dicho en la
 * pantalla, y esta.
 *
 * QUIEN PUDE AFILIAR: el dueno del club. No la federacion. La federacion agrupa, no recluta: si pudiera
 * escribir en la ficha ajena, el club dejaria de ser dueno de lo suyo, que es justo lo contrario de lo
 * que este modelo protege.
 *
 * ASI SE DESHACE: mandando la federacion vacia. El club no pierde nada —su ficha, su dueno, su plan y
 * sus equipos siguen siendo suyos— porque la afiliacion es una relacion y no una pertenencia.
 */
export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: sesion } = await supabase.auth.getUser();
  const user = sesion.user;
  if (!user) return NextResponse.json({ error: "Entra para afiliar tu club." }, { status: 401 });

  const formData = await request.formData();
  const clubId = String(formData.get("clubId") || "").trim();
  const federacionId = String(formData.get("federacionId") || "").trim();
  if (!clubId) return NextResponse.json({ error: "Falta el club." }, { status: 400 });

  const { data: club } = await supabase
    .from("professors")
    .select("id,name,kind,owner_id,parent_id")
    .eq("id", clubId)
    .maybeSingle();
  if (!club) return NextResponse.json({ error: "No encontramos ese club." }, { status: 404 });
  if (club.owner_id !== user.id) {
    return NextResponse.json({ error: "Solo el dueno del club puede afiliarlo." }, { status: 403 });
  }
  if (!TIPOS_CON_EQUIPOS.includes(String(club.kind))) {
    /* Un profe no se afilia y una federacion no se afilia a otra: la federacion es la punta de arriba. */
    return NextResponse.json(
      { error: "Solo un club o una escuela se afilia a una federacion." },
      { status: 400 }
    );
  }

  /* Desafiliar: mandar la federacion vacia. */
  if (!federacionId) {
    const { data: desafiliado } = await supabase
      .from("professors")
      .update({ parent_id: null })
      .eq("id", clubId)
      .select("id");
    if (!desafiliado || desafiliado.length === 0) {
      return NextResponse.json({ error: "No se pudo desafiliar el club." }, { status: 403 });
    }
    return NextResponse.json({ ok: true, federacion: null });
  }

  if (federacionId === clubId) {
    return NextResponse.json({ error: "Un club no puede ser su propia federacion." }, { status: 400 });
  }

  const { data: federacion } = await supabase
    .from("professors")
    .select("id,name,kind")
    .eq("id", federacionId)
    .maybeSingle();
  if (!federacion) {
    return NextResponse.json(
      { error: "No encontramos esa federacion. Tiene que estar verificada para poder elegirla." },
      { status: 400 }
    );
  }
  if (String(federacion.kind) !== "federacion") {
    return NextResponse.json({ error: "Esa ficha no es una federacion." }, { status: 400 });
  }

  const { data: afiliado, error } = await supabase
    .from("professors")
    .update({ parent_id: federacionId })
    .eq("id", clubId)
    .select("id,parent_id");
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!afiliado || afiliado.length === 0) {
    return NextResponse.json({ error: "No se pudo afiliar el club." }, { status: 403 });
  }

  return NextResponse.json({ ok: true, federacion: { id: federacion.id, name: federacion.name } });
}
