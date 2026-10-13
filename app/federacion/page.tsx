import { ClubTournaments } from "@/components/club-tournaments";
import type { TorneoDelClub } from "@/components/club-tournaments";
import { FederationPanel } from "@/components/federation-panel";
import type { NodoAfiliado } from "@/components/federation-panel";
import { LoginPanel } from "@/components/login-panel";
import { seasonYear, teamCategoryLabel } from "@/lib/categories";
import type { EquipoDeClub } from "@/lib/club-teams";
import { MODELOS_DE_TORNEO, formatoEnPalabras } from "@/lib/tournament-models";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/*
 * EL PANEL DE LA INSTITUCION QUE AGRUPA: UNA FEDERACION O UNA LIGA.
 *
 * ---------------------------------------------------------------------------
 * LA CADENA TIENE DOS NIVELES Y ESTA PANTALLA LOS ARMA
 * ---------------------------------------------------------------------------
 *
 * Una federacion de futbol argentina no agrupa clubes: agrupa LIGAS, y son las ligas las que afilian a
 * los clubes. La Federacion Cordobesa de Futbol publica 18 ligas afiliadas. Por eso aca se leen TRES
 * cosas:
 *
 *   1. Los afiliados directos de la cabeza: ligas y tambien clubes sueltos (los que dependen de la
 *      federacion sin liga de por medio, que en las ciudades grandes existen).
 *   2. Los clubes de cada liga afiliada.
 *   3. Los equipos de TODOS esos clubes, que son los que se cruzan por categoria.
 *
 * La misma pantalla sirve para una liga: en ese caso sus afiliados directos son clubes y no tiene
 * sublistas. Lo unico que cambia es el titulo, que sale del tipo de ficha.
 *
 * ---------------------------------------------------------------------------
 * EL LIMITE DE PERMISOS, DICHO EN VOZ ALTA
 * ---------------------------------------------------------------------------
 *
 * Las fichas de `professors` se leen si son propias, si estan verificadas o si la cuenta es
 * administradora. Para que una federacion vea a sus ligas Y a los clubes de esas ligas hay dos
 * politicas escritas en las migraciones 20260929160000 y 20260929210000 (esta ultima es la que cubre
 * el segundo nivel). Mientras no esten aplicadas, esta pantalla muestra lo que puede leer y lo dice.
 */

const TIPOS_AFILIADOS = ["institucion", "escuela", "club", "liga"];
const TIPOS_CABEZA = ["federacion", "liga"];
const COLUMNAS_EQUIPO =
  "id,name,slug,short_name,organization_id,owner_id,birth_year_from,birth_year_to,gender,discipline,category_label,age_group_key";

type Ficha = { id: string; name: string; slug: string | null; kind: string | null; parent_id?: string | null };

export default async function FederacionPage() {
  const env = getSupabaseEnv();
  const supabase = await createSupabaseServerClient();

  if (!env.configured || !supabase) {
    return (
      <main className="club-shell">
        <section className="club-vacio console-panel">
          <span>Mi federacion</span>
          <h1>Supabase no esta configurado</h1>
          <p>Configura las variables de entorno para que una federacion pueda ver sus afiliadas.</p>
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
            Este panel muestra las ligas y los clubes que la apuntan, sus categorias, y el cruce para
            armar un torneo entre clubes que juegan la misma categoria.
          </p>
          <LoginPanel configured={env.configured} nextTarget="/federacion" />
        </section>
      </main>
    );
  }

  const { data: fichas } = await supabase
    .from("professors")
    .select("id,name,slug,kind,parent_id")
    .eq("owner_id", user.id)
    .order("name", { ascending: true });

  const cabeza = ((fichas ?? []) as Ficha[]).find((ficha) => TIPOS_CABEZA.includes(String(ficha.kind))) ?? null;

  if (!cabeza) {
    return (
      <main className="club-shell">
        <section className="club-vacio console-panel">
          <span>Mi federacion</span>
          <h1>Tu cuenta no tiene una federacion ni una liga</h1>
          <p>
            Este panel es para la ficha de una institucion que agrupa a otras: una federacion, que agrupa
            ligas, o una liga, que agrupa clubes. Una cuenta puede tener un club, una escuela, una liga y
            una federacion a la vez —son fichas distintas—, asi que si ya tenes un club, la federacion va
            aparte.
          </p>
          <a href="/app?tab=professors">Crear la ficha</a>
        </section>
      </main>
    );
  }

  /* 1. Los afiliados directos: ligas y clubes sueltos. */
  const { data: filasHijos } = await supabase
    .from("professors")
    .select("id,name,slug,kind")
    .eq("parent_id", cabeza.id)
    .order("name", { ascending: true });

  const hijos = ((filasHijos ?? []) as Ficha[]).filter((ficha) =>
    TIPOS_AFILIADOS.includes(String(ficha.kind))
  );
  const ligas = hijos.filter((ficha) => String(ficha.kind) === "liga");
  const clubesDirectos = hijos.filter((ficha) => String(ficha.kind) !== "liga");

  /* 2. Los clubes de cada liga afiliada. */
  let clubesDeLigas: Ficha[] = [];
  if (ligas.length) {
    const { data } = await supabase
      .from("professors")
      .select("id,name,slug,kind,parent_id")
      .in("parent_id", ligas.map((liga) => liga.id))
      .order("name", { ascending: true });
    clubesDeLigas = ((data ?? []) as Ficha[]).filter(
      (ficha) => TIPOS_AFILIADOS.includes(String(ficha.kind)) && String(ficha.kind) !== "liga"
    );
  }

  /*
   * 3. Los equipos de TODAS las fichas afiliadas, a cualquier profundidad.
   *
   * Y aca esta la otra mitad del mismo defecto, que costo una vuelta mas de la necesaria: esta
   * consulta pedia los equipos de `[...clubesDirectos, ...clubesDeLigas]`, y las LIGAS no estaban en
   * esa lista. Como una seleccion es un equipo cuyo `organization_id` es LA LIGA, no se leia nunca:
   * las 18 ligas de la Federacion Cordobesa quedaban una por una en "Sin equipos cargados" aunque
   * tuvieran sus dos selecciones cargadas, y el cruce por categoria armaba 2 equipos en vez de 36.
   *
   * El mapa esta indexado por `organization_id`, asi que alcanza con meter las ligas en la consulta:
   * el resto del armado ya buscaba por el id de la ficha.
   */
  const fichasConEquipos = [...ligas, ...clubesDirectos, ...clubesDeLigas];
  const equiposPorClub = new Map<string, EquipoDeClub[]>();
  if (fichasConEquipos.length) {
    const { data } = await supabase
      .from("teams")
      .select(COLUMNAS_EQUIPO)
      .in("organization_id", fichasConEquipos.map((ficha) => ficha.id))
      .order("name", { ascending: true });
    for (const equipo of (data ?? []) as EquipoDeClub[]) {
      const clave = String(equipo.organization_id ?? "");
      const lista = equiposPorClub.get(clave);
      if (lista) lista.push(equipo);
      else equiposPorClub.set(clave, [equipo]);
    }
  }

  const nodoDe = (ficha: Ficha, hijosDelNodo: NodoAfiliado[]): NodoAfiliado => ({
    id: ficha.id,
    name: ficha.name,
    slug: ficha.slug,
    kind: ficha.kind,
    hijos: hijosDelNodo,
    /*
     * LOS EQUIPOS PROPIOS DE LA FICHA, SIEMPRE.
     *
     * Aca decia `hijosDelNodo.length ? [] : ...`, con la razon escrita al lado: "una liga no tiene
     * equipos propios: los tienen sus clubes". Es falso, y lo desmintio una liga con datos reales:
     * la seleccion.
     *
     * El Campeonato Provincial de Selecciones de la Federacion Cordobesa de Futbol no lo juegan los
     * clubes: lo juegan las selecciones de las ligas, o sea equipos cuyo `organization_id` es LA
     * LIGA. Con la regla vieja, una liga que ademas tiene clubes afiliados escondia su propia
     * seleccion: no aparecia en su ficha y —peor— no entraba en el cruce por categoria, asi que la
     * copa se armaba con un equipo menos del que despues se inscribia.
     */
    equipos: equiposPorClub.get(ficha.id) ?? []
  });

  const afiliados: NodoAfiliado[] = [
    ...ligas.map((liga) =>
      nodoDe(
        liga,
        clubesDeLigas
          .filter((club) => club.parent_id === liga.id)
          .map((club) => nodoDe(club, []))
      )
    ),
    ...clubesDirectos.map((club) => nodoDe(club, []))
  ];

  /*
   * 4. LAS COPAS QUE ORGANIZA ESTA INSTITUCION.
   *
   * Es el mismo trabajo que hace el panel del club, y por el mismo motivo: un torneo es de una
   * institucion por su `organization_id`, no de la persona que lo creo. Sin esta lista, la
   * Federacion Cordobesa tenia sus dos copas provinciales cargadas —con sus 16 inscriptas y sus
   * zonas— y ni un solo lugar en la pantalla donde verlas: existian para la ficha publica y no para
   * quien las organiza. Un panel que no muestra lo que la institucion hizo no sirve para operarla.
   */
  const torneos: TorneoDelClub[] = [];
  const { data: filasTorneos } = await supabase
    .from("tournaments")
    .select(
      "id,name,slug,format,model_key,max_teams,status,commercial_status,birth_year_from,birth_year_to,gender,discipline,category_label"
    )
    .eq("organization_id", cabeza.id)
    .order("created_at", { ascending: false });

  const idsTorneos = ((filasTorneos ?? []) as { id: string }[]).map((fila) => fila.id);
  const equiposPorTorneo = new Map<string, number>();
  if (idsTorneos.length) {
    const { data: anotados } = await supabase
      .from("tournament_teams")
      .select("tournament_id")
      .in("tournament_id", idsTorneos);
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
      modelo:
        MODELOS_DE_TORNEO.find((modelo) => modelo.id === fila.model_key)?.nombre ??
        formatoEnPalabras(fila.format),
      /* La categoria se muestra como la lee el futbol argentino: la banda y la etiqueta local. */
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
          /* Sin banda (una copa "Categoria libre") se muestra su rotulo guardado; nunca "sin categoria"
             por ser libre. Las copas con banda siguen leyendose como "banda · etiqueta". */
          : (fila.category_label ?? "").trim() || null,
      equipos: equiposPorTorneo.get(fila.id) ?? 0,
      cupo: fila.max_teams ?? 0,
      estado: fila.status,
      pagoPendiente: (fila.commercial_status ?? "") === "pending_payment"
    });
  }

  /* Una liga tambien organiza copas —la liga del interior organiza el campeonato de su zona—, asi
     que el sujeto de la lista sale del tipo de ficha y no de una suposicion. */
  const esLiga = String(cabeza.kind) === "liga";

  return (
    <main className="club-shell">
      <FederationPanel afiliados={afiliados} cabeza={cabeza} />
      <ClubTournaments
        clubId={cabeza.id}
        clubNombre={cabeza.name}
        sujeto={esLiga ? "la liga" : "la federacion"}
        titulo={esLiga ? "Copas de la liga" : "Copas de la federacion"}
        torneos={torneos}
      />
      {afiliados.length === 0 ? (
        <p className="fed-aviso console-panel">
          Una institucion ve las fichas que la apuntan. Si una liga o un club ya la apunta y no aparece
          aca, es porque su ficha todavia no esta verificada: las politicas que le permiten a una
          federacion leer a sus afiliadas —y a los clubes de sus ligas— estan escritas en
          `supabase/migrations/20260929160000_...` y `20260929210000_...`.
        </p>
      ) : null}
    </main>
  );
}
