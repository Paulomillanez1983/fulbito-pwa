import { NextResponse } from "next/server";
import { isAllowedAdminEmail } from "@/lib/admin-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/*
 * ¿ESTA CUENTA ES EL ADMINISTRADOR PRINCIPAL? Responde si o no, sin cerrar la puerta.
 *
 * `requirePrimaryAdmin` es la version que corta: devuelve una respuesta de error y quien la llama la
 * retorna tal cual. Sirve para las pantallas que SOLO puede ver el administrador.
 *
 * Pero hay un caso distinto, y es el que obligo a escribir esto: una accion que CUALQUIERA puede hacer
 * -crear un torneo- y en la que el administrador tiene un trato distinto. Ahi una respuesta de error no
 * sirve, porque la accion no esta prohibida: cambia de origen. Si el administrador crea un torneo, el
 * torneo no queda "pendiente de pago" -la app no le cobra al dueño por usar su propio producto-, queda
 * bonificado por la via `admin_grant`.
 *
 * Misma regla que la de las pantallas de admin -el correo autorizado Y la fila de rol `admin`-, escrita
 * en un solo lugar: `hasAllowedAdminAccess` de `lib/admin-access.ts`. Si algun dia cambia quien es
 * administrador, cambia para las dos cosas a la vez y no puede quedar una mitad cobrando.
 */
export async function esAdministradorPrincipal(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  userId: string,
  email?: string | null
) {
  if (!supabase || !userId) return false;
  if (!isAllowedAdminEmail(email)) return false;
  const { data: role, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  /*
   * Si la consulta falla se responde que NO. Al reves -asumir que si- cualquier error de red le regalaria
   * un torneo gratis a cualquiera; de este lado, el peor caso es que al administrador le aparezca el
   * precio, que es justo lo que ya pasaba.
   */
  if (error) return false;
  return Boolean(role);
}

export async function requirePrimaryAdmin() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      supabase: null,
      user: null,
      userId: "",
      error: NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 })
    };
  }

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) {
    return {
      supabase,
      user: null,
      userId: "",
      error: NextResponse.json({ error: "Entra con Google." }, { status: 401 })
    };
  }

  if (!isAllowedAdminEmail(auth.user.email)) {
    return {
      supabase,
      user: auth.user,
      userId: auth.user.id,
      error: NextResponse.json({ error: "Esta cuenta no esta autorizada como administrador principal." }, { status: 403 })
    };
  }

  const { data: role, error: roleError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", auth.user.id)
    .eq("role", "admin")
    .maybeSingle();

  if (roleError) {
    return {
      supabase,
      user: auth.user,
      userId: auth.user.id,
      error: NextResponse.json({ error: roleError.message }, { status: 400 })
    };
  }

  if (!role) {
    return {
      supabase,
      user: auth.user,
      userId: auth.user.id,
      error: NextResponse.json({ error: "Esta cuenta no tiene rol admin." }, { status: 403 })
    };
  }

  return {
    supabase,
    user: auth.user,
    userId: auth.user.id,
    error: null
  };
}
