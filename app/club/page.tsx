import { ClubPanel } from "@/components/club-panel";
import type { InscripcionDelClub, ResponsableDeCategoria } from "@/components/club-panel";
import type { InvitacionDelClub } from "@/components/club-invite-team";
import type { PersonaDeCuerpoTecnico } from "@/components/club-staff-editor";
import type { TorneoDelClub } from "@/components/club-tournaments";
import { seasonYear, teamCategoryLabel } from "@/lib/categories";
import { siteUrl } from "@/lib/site";
import { MODELOS_DE_TORNEO } from "@/lib/tournament-models";
import { LoginPanel } from "@/components/login-panel";
import type { EquipoDeClub } from "@/lib/club-teams";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/*
 * EL PANEL DEL CLUB.
 *
 * ---------------------------------------------------------------------------
 * POR QUE ESTA PANTALLA ES UNA RUTA APARTE Y NO UNA PESTANA DE LA APP
 * ---------------------------------------------------------------------------
 *
 * La app vive en una sola pantalla (`/app`) y esa pantalla tiene un tope de peso medido y probado:
 * `arena-experience.tsx` esta a menos de 600 bytes de los 270.000 que aguanta el navegador del
 * telefono —el dia que se pasa, la pantalla se queda sin memoria y no queda ni el mensaje de error—.
 * Un panel de tres pestanas con listas y agrupaciones no entra ahi sin romper eso, y romperlo se paga
 * en el telefono de un club de barrio, no en un grafico.
 *
 * Ademas es donde tiene que estar: el club no administra una copa, administra SUS CATEGORIAS, y eso
 * se mira una vez por semana y con calma. Es la misma decision que se tomo con `/mis-canchas`, que es
 * la cara del dueno de la cancha.
 *
 * ---------------------------------------------------------------------------
 * QUE DATO SALE DE DONDE
 * ---------------------------------------------------------------------------
 *
 *   - El club: `professors` con `kind` de institucion (la pantalla dice "Club") o escuela, y con
 *     `owner_id` de la sesion. Un club que no es de la cuenta no se puede ver como panel: es el de
 *     otro.
 *   - Los equipos: `teams` con `organization_id` apuntando a esa ficha. La lectura de `teams` es
 *     publica, asi que alcanza con el cliente de la sesion.
 *   - Las inscripciones: `tournament_teams` de esos equipos, con el nombre de la copa.
 *   - El responsable de cada categoria: `profiles.display_name` del dueno de la ficha del equipo (la
 *     lectura de `profiles` es publica). Es lo unico que hoy se puede afirmar sobre el cuerpo tecnico:
 *     ver el comentario de `components/club-panel.tsx`.
 */

/** Los tipos de ficha que agrupan equipos. Mismo criterio que `/api/teams` y que el selector. */
const TIPOS_CON_EQUIPOS = ["institucion", "escuela", "club"];

/** Las columnas que necesita el panel. Se piden por nombre para no traer la fila entera de `teams`. */
const COLUMNAS_EQUIPO =
  "id,name,slug,short_name,organization_id,owner_id,birth_year_from,birth_year_to,gender,discipline,category_label,age_group_key";

type FichaDeClub = { id: string; name: string; slug: string | null; kind: string | null; parent_id?: string | null };

type ClubPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

/** El formato, en palabras, cuando no quedo guardado el modelo con nombre (torneos viejos). */
function formatoEnPalabras(formato: string | null): string {
  if (formato === "world_cup") return "Copa con zonas";
  if (formato === "knockout") return "Copa de un dia";
  if (formato === "league") return "Liga";
  return "Torneo";
}

export default async function ClubPage({ searchParams }: ClubPageProps) {
  const env = getSupabaseEnv();
  const supabase = await createSupabaseServerClient();

  if (!env.configured || !supabase) {
    return (
      <main className="club-shell">
        <section className="club-vacio console-panel">
          <span>Mi club</span>
          <h1>Supabase no esta configurado</h1>
          <p>Configura las variables de entorno para que un club pueda ver sus categorias.</p>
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
          <span>Mi club</span>
          <h1>Entra para ver tu club</h1>
          <p>
            Este panel muestra las categorias del club, sus responsables y en que copas juega cada
            equipo. Es de la cuenta que tiene la ficha del club.
          </p>
          <LoginPanel configured={env.configured} nextTarget="/club" />
        </section>
      </main>
    );
  }

  const { data: fichas } = await supabase
    .from("professors")
    .select("id,name,slug,kind,parent_id")
    .eq("owner_id", user.id)
    .order("name", { ascending: true });

  const clubes = ((fichas ?? []) as FichaDeClub[]).filter((ficha) =>
    TIPOS_CON_EQUIPOS.includes(String(ficha.kind))
  );

  if (clubes.length === 0) {
    return (
      <main className="club-shell">
        <section className="club-vacio console-panel">
          <span>Mi club</span>
          <h1>Tu cuenta no tiene un club</h1>
          <p>
            Este panel agrupa las categorias de un club. Para verlo hace falta la ficha del club
            —o de la escuela— y que sea de tu cuenta. Se crea desde el directorio, como cualquier
            ficha: elegi el tipo "Club" y listo.
          </p>
          {/* Directo a la solapa de fichas: mandarlo al inicio para que busque la puerta es un paso
              de mas, y este es justo el momento en que la necesita. */}
          <a href="/app?tab=professors">Crear la ficha del club</a>
        </section>
      </main>
    );
  }

  /* Cual de los clubes: el que pide la direccion, y si no hay o no es de la cuenta, el primero. */
  const params = (await searchParams) ?? {};
  const pedido = typeof params.club === "string" ? params.club : "";
  const club = clubes.find((ficha) => ficha.id === pedido) ?? clubes[0];

  const { data: filasEquipos } = await supabase
    .from("teams")
    .select(COLUMNAS_EQUIPO)
    .eq("organization_id", club.id)
    .order("name", { ascending: true });

  const equipos = (filasEquipos ?? []) as EquipoDeClub[];
  const idsEquipos = equipos.map((equipo) => equipo.id);
  const idsDuenos = [
    ...new Set(equipos.map((equipo) => equipo.owner_id).filter((id): id is string => Boolean(id)))
  ];

  const inscripciones: InscripcionDelClub[] = [];
  if (idsEquipos.length) {
    const { data } = await supabase
      .from("tournament_teams")
      .select("tournament_id,team_id,status,created_at")
      .in("team_id", idsEquipos);
    const filas = (data ?? []) as {
      tournament_id: string;
      team_id: string;
      status: string;
      created_at: string | null;
    }[];
    const idsTorneos = [...new Set(filas.map((fila) => fila.tournament_id))];
    const nombres = new Map<string, string>();
    if (idsTorneos.length) {
      const { data: torneos } = await supabase
        .from("tournaments")
        .select("id,name")
        .in("id", idsTorneos);
      for (const torneo of (torneos ?? []) as { id: string; name: string }[]) {
        nombres.set(torneo.id, torneo.name);
      }
    }
    for (const fila of filas) {
      inscripciones.push({
        teamId: fila.team_id,
        torneo: nombres.get(fila.tournament_id) ?? "Copa",
        torneoSlug: null,
        estado: fila.status,
        anotado: fila.created_at
      });
    }
  }

  const responsables: ResponsableDeCategoria[] = [];
  if (idsDuenos.length) {
    const { data } = await supabase.from("profiles").select("id,display_name").in("id", idsDuenos);
    const nombreDe = new Map<string, string>();
    for (const perfil of (data ?? []) as { id: string; display_name: string | null }[]) {
      if (perfil.display_name) nombreDe.set(perfil.id, perfil.display_name);
    }
    for (const equipo of equipos) {
      responsables.push({
        teamId: equipo.id,
        nombre: equipo.owner_id ? nombreDe.get(equipo.owner_id) ?? null : null
      });
    }
  }

  /* El cuerpo tecnico de cada categoria: quien la dirige, que es distinto de quien tiene la ficha. */
  const cuerpoTecnico: PersonaDeCuerpoTecnico[] = [];
  if (idsEquipos.length) {
    const { data } = await supabase
      .from("team_staff")
      .select("id,team_id,display_name,role")
      .in("team_id", idsEquipos)
      .order("display_name", { ascending: true });
    for (const persona of (data ?? []) as {
      id: string;
      team_id: string;
      display_name: string;
      role: string;
    }[]) {
      cuerpoTecnico.push({
        id: persona.id,
        teamId: persona.team_id,
        displayName: persona.display_name,
        role: persona.role
      });
    }
  }

  /*
   * A que federacion se puede afiliar el club. La lista sale de lo que la sesion puede LEER: las
   * fichas propias y las verificadas, que es el mismo criterio con el que el directorio publica una
   * ficha. La pantalla lo dice cuando esta vacia, en vez de mostrar un selector sin opciones.
   */
  const federaciones: { id: string; name: string; kind: string | null }[] = [];
  const { data: disponibles } = await supabase
    .from("professors")
    .select("id,name,kind")
    .in("kind", ["federacion", "liga"])
    .order("name", { ascending: true });
  for (const ficha of (disponibles ?? []) as { id: string; name: string; kind: string | null }[]) {
    if (ficha.id !== club.id) federaciones.push(ficha);
  }

  /*
   * Las invitaciones vivas para sumar equipos que todavia no son del club. Se leen con la sesion: la
   * politica de `club_invites` deja leer y escribir solo al dueno de esa ficha, asi que no hace falta
   * filtrar por `created_by`.
   */
  const invitaciones: InvitacionDelClub[] = [];
  const { data: filasInvitaciones } = await supabase
    .from("club_invites")
    .select("id,code,age_group_key,birth_year_from,birth_year_to,gender,discipline,category_label,expires_at")
    .eq("organization_id", club.id)
    .is("revoked_at", null)
    .is("used_at", null)
    .order("created_at", { ascending: false });
  for (const fila of (filasInvitaciones ?? []) as {
    id: string;
    code: string;
    birth_year_from: number | null;
    birth_year_to: number | null;
    gender: string | null;
    discipline: string | null;
    category_label: string | null;
    expires_at: string | null;
  }[]) {
    invitaciones.push({
      id: fila.id,
      code: fila.code,
      url: `${siteUrl}/c/${encodeURIComponent(fila.code)}`,
      /* La categoria ofrecida se muestra como se va a leer en la pantalla del que la recibe. */
      categoria: teamCategoryLabel(
        {
          birth_year_from: fila.birth_year_from,
          birth_year_to: fila.birth_year_to,
          gender: fila.gender,
          discipline: fila.discipline,
          category_label: fila.category_label
        },
        seasonYear()
      ),
      vence: fila.expires_at
    });
  }

  /*
   * LAS COPAS QUE ORGANIZA EL CLUB.
   *
   * Se leen por `organization_id`, que es la columna que hace que un torneo sea del CLUB y no de la
   * persona que lo creo: sin ella, esta consulta no tendria por donde preguntar. No son las copas en
   * las que juegan sus equipos —eso es la solapa Inscripciones—, son las que el club organiza.
   */
  const torneos: TorneoDelClub[] = [];
  const { data: filasTorneos } = await supabase
    .from("tournaments")
    .select(
      "id,name,slug,format,model_key,max_teams,status,commercial_status,birth_year_from,birth_year_to,gender,discipline,category_label"
    )
    .eq("organization_id", club.id)
    .order("created_at", { ascending: false });

  const misTorneosIds = ((filasTorneos ?? []) as { id: string }[]).map((fila) => fila.id);
  const equiposPorTorneo = new Map<string, number>();
  if (misTorneosIds.length) {
    const { data: anotados } = await supabase
      .from("tournament_teams")
      .select("tournament_id")
      .in("tournament_id", misTorneosIds);
    for (const fila of (anotados ?? []) as { tournament_id: string }[]) {
      equiposPorTorneo.set(fila.tournament_id, (equiposPorTorneo.get(fila.tournament_id) ?? 0) + 1);
    }
  }

  for (const fila of (filasTorneos ?? []) as {
    id: string;
    name: string;
    slug: string | null;
    format: string | null;
    model_key: string | null;
    max_teams: number | null;
    status: string;
    commercial_status: string | null;
    birth_year_from: number | null;
    birth_year_to: number | null;
    gender: string | null;
    discipline: string | null;
    category_label: string | null;
  }[]) {
    torneos.push({
      id: fila.id,
      name: fila.name,
      slug: fila.slug,
      /* El modelo con nombre si se guardo; si no, el formato en palabras. */
      modelo:
        MODELOS_DE_TORNEO.find((modelo) => modelo.id === fila.model_key)?.nombre ??
        formatoEnPalabras(fila.format),
      categoria:
        fila.birth_year_from || fila.birth_year_to
          ? teamCategoryLabel(
              {
                birth_year_from: fila.birth_year_from,
                birth_year_to: fila.birth_year_to,
                gender: fila.gender,
                discipline: fila.discipline,
                category_label: fila.category_label
              },
              seasonYear()
            )
          : null,
      equipos: equiposPorTorneo.get(fila.id) ?? 0,
      cupo: fila.max_teams ?? 0,
      estado: fila.status,
      pagoPendiente: fila.commercial_status === "pending_payment"
    });
  }

  /* La federacion a la que el club ya pertenece. Si apunta a una que no se puede leer, se dice igual. */
  let federacionActual: { id: string; name: string } | null = null;
  if (club.parent_id) {
    const { data: federacion } = await supabase
      .from("professors")
      .select("id,name")
      .eq("id", club.parent_id)
      .maybeSingle();
    federacionActual = federacion
      ? { id: federacion.id, name: federacion.name }
      : { id: club.parent_id, name: "Una federacion que no se puede leer" };
  }

  return (
    <main className="club-shell">
      {clubes.length > 1 ? (
        <nav aria-label="Tus clubes" className="club-selector">
          {clubes.map((ficha) => (
            <a className={ficha.id === club.id ? "is-active" : ""} href={`/club?club=${ficha.id}`} key={ficha.id}>
              {ficha.name}
            </a>
          ))}
        </nav>
      ) : null}
      <ClubPanel
        club={club}
        clubes={clubes.map((ficha) => ({ id: ficha.id, name: ficha.name }))}
        cuerpoTecnico={cuerpoTecnico}
        equipos={equipos}
        federacionActual={federacionActual}
        federaciones={federaciones}
        inscripciones={inscripciones}
        invitaciones={invitaciones}
        responsables={responsables}
        torneos={torneos}
      />
    </main>
  );
}
