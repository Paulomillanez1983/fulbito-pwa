import { FederationPanel } from "@/components/federation-panel";
import type { ClubAfiliado } from "@/components/federation-panel";
import { LoginPanel } from "@/components/login-panel";
import type { EquipoDeClub } from "@/lib/club-teams";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/*
 * EL PANEL DE LA FEDERACION.
 *
 * ---------------------------------------------------------------------------
 * LA RELACION ES UNA COLUMNA, NO UNA TABLA NUEVA
 * ---------------------------------------------------------------------------
 *
 * Un club se afilia a una federacion escribiendo el id de la federacion en su `parent_id`. La
 * federacion no "contiene" clubes: los clubes la apuntan. Es la diferencia entre una relacion y una
 * pertenencia, y tiene una consecuencia practica: el dia que un club se desafilia, se le borra el
 * padre y no pierde nada. Su ficha, su dueno, su plan y sus equipos siguen siendo suyos.
 *
 * ---------------------------------------------------------------------------
 * EL LIMITE QUE HAY QUE DECIR EN VOZ ALTA
 * ---------------------------------------------------------------------------
 *
 * Las fichas de `professors` se pueden leer si son propias, si estan verificadas o si la cuenta es
 * administradora. Los clubes afiliados son fichas de OTRAS cuentas, asi que una federacion solo ve
 * las que estan verificadas hasta que exista la politica que le permite leer las que la apuntan (esta
 * escrita en `supabase/migrations/20260929160000_federacion_lee_sus_clubes.sql`). Mientras tanto,
 * este panel muestra lo que puede leer y lo dice, en vez de parecer vacio sin motivo.
 */

const TIPOS_CON_EQUIPOS = ["institucion", "escuela", "club"];
const COLUMNAS_EQUIPO =
  "id,name,slug,short_name,organization_id,owner_id,birth_year_from,birth_year_to,gender,discipline,category_label,age_group_key";

type Ficha = { id: string; name: string; slug: string | null; kind: string | null };

export default async function FederacionPage() {
  const env = getSupabaseEnv();
  const supabase = await createSupabaseServerClient();

  if (!env.configured || !supabase) {
    return (
      <main className="club-shell">
        <section className="club-vacio console-panel">
          <span>Mi federacion</span>
          <h1>Supabase no esta configurado</h1>
          <p>Configura las variables de entorno para que una federacion pueda ver sus clubes.</p>
          <a href="/">Volver a Fulbito</a>
        </section>
      </main>
    );
  }

  const { data: sesion } = await supabase.auth.getUser();
  const user = sesion.user;

  if (!user) {
    return (
      <main className="club-shell">
        <section className="club-vacio console-panel">
          <span>Mi federacion</span>
          <h1>Entra para ver tu federacion</h1>
          <p>
            Este panel muestra los clubes que la apuntan con su ficha, sus categorias y el cruce para
            armar un torneo entre clubes que juegan la misma categoria.
          </p>
          <LoginPanel configured={env.configured} nextTarget="/federacion" />
        </section>
      </main>
    );
  }

  const { data: fichas } = await supabase
    .from("professors")
    .select("id,name,slug,kind")
    .eq("owner_id", user.id)
    .order("name", { ascending: true });

  const federacion = ((fichas ?? []) as Ficha[]).find((ficha) => String(ficha.kind) === "federacion") ?? null;

  if (!federacion) {
    return (
      <main className="club-shell">
        <section className="club-vacio console-panel">
          <span>Mi federacion</span>
          <h1>Tu cuenta no tiene una federacion</h1>
          <p>
            Este panel es para la ficha de una federacion: la que agrupa clubes. Una cuenta puede tener
            un club, una escuela y una federacion a la vez —son tres fichas distintas—, asi que si ya
            tenes un club, la federacion va aparte.
          </p>
          {/* Directo a la solapa de fichas: es donde vive el alta, y este es el momento en que hace
              falta. Mandarlo al inicio para que busque la puerta es un paso de mas. */}
          <a href="/app?tab=professors">Crear la ficha de la federacion</a>
        </section>
      </main>
    );
  }

  const { data: filasClubes } = await supabase
    .from("professors")
    .select("id,name,slug,kind")
    .eq("parent_id", federacion.id)
    .order("name", { ascending: true });

  const clubes = ((filasClubes ?? []) as Ficha[]).filter((ficha) =>
    TIPOS_CON_EQUIPOS.includes(String(ficha.kind))
  );
  const idsClubes = clubes.map((ficha) => ficha.id);

  const equiposPorClub = new Map<string, EquipoDeClub[]>();
  if (idsClubes.length) {
    const { data } = await supabase
      .from("teams")
      .select(COLUMNAS_EQUIPO)
      .in("organization_id", idsClubes)
      .order("name", { ascending: true });
    for (const equipo of (data ?? []) as EquipoDeClub[]) {
      const clave = String(equipo.organization_id ?? "");
      const lista = equiposPorClub.get(clave);
      if (lista) lista.push(equipo);
      else equiposPorClub.set(clave, [equipo]);
    }
  }

  const afiliados: ClubAfiliado[] = clubes.map((ficha) => ({
    id: ficha.id,
    name: ficha.name,
    slug: ficha.slug,
    kind: ficha.kind,
    equipos: equiposPorClub.get(ficha.id) ?? []
  }));

  return (
    <main className="club-shell">
      <FederationPanel federacion={{ id: federacion.id, name: federacion.name, slug: federacion.slug }} clubes={afiliados} />
      {afiliados.length === 0 ? (
        <p className="fed-aviso console-panel">
          Una federacion ve las fichas que la apuntan. Si un club ya la apunta y no aparece aca, es
          porque su ficha todavia no esta verificada: hasta que se aplique el permiso que le permite a
          una federacion leer a sus afiliados, solo se leen las fichas verificadas.
        </p>
      ) : null}
    </main>
  );
}
