import type { Metadata } from "next";
import { ClubInviteAccept, type EquipoParaSumar } from "@/components/club-invite-accept";
import { LoginPanel } from "@/components/login-panel";
import { seasonYear, teamCategoryLabel } from "@/lib/categories";
import { defaultSocialImageUrl, siteUrl } from "@/lib/site";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/*
 * LA PANTALLA DE LA INVITACION DE UN CLUB: "el Club X te invita a sumar tu equipo".
 *
 * ---------------------------------------------------------------------------
 * POR QUE TIENE PANTALLA PROPIA Y NO CAE EN LA APP
 * ---------------------------------------------------------------------------
 *
 * Las invitaciones que ya existian (a un torneo, a un plantel) redirigen a la app, y ahi vive toda su
 * aceptacion. Esta no puede: la aceptacion de un club NO ES CREAR UN EQUIPO ni inscribirse a algo, es
 * ELEGIR cual de mis equipos suma. Y el que la recibe puede no tener cuenta todavia.
 *
 * Ademas tiene una consecuencia practica: `arena-experience.tsx` esta a menos de 600 bytes de los
 * 270.000 que aguanta el navegador del telefono, asi que una pantalla nueva con su propia logica no
 * entra ahi sin romper eso. Una ruta propia es la forma de sumar sin restar.
 *
 * ---------------------------------------------------------------------------
 * LO QUE SE PUEDE VER SIN ENTRAR, Y LO QUE NO
 * ---------------------------------------------------------------------------
 *
 * El nombre del club y la categoria los ve cualquiera que tenga el link: es lo que se comparte. Cuales
 * son MIS equipos, no: eso aparece recien con la sesion iniciada, y sale de `teams` con `owner_id` de
 * quien entro. Sin sesion, la pantalla muestra la invitacion y el boton para entrar.
 */

type InvitacionResuelta = {
  organization_id: string;
  club_name: string;
  club_slug: string | null;
  age_group_key: string | null;
  birth_year_from: number | null;
  birth_year_to: number | null;
  gender: string | null;
  discipline: string | null;
  category_label: string | null;
  expires_at: string | null;
};

/** La categoria ofrecida, dicha como se lee: banda primero, etiqueta del club despues. */
function categoriaDeLaInvitacion(invitacion: InvitacionResuelta): string {
  return teamCategoryLabel(
    {
      birth_year_from: invitacion.birth_year_from,
      birth_year_to: invitacion.birth_year_to,
      gender: invitacion.gender,
      discipline: invitacion.discipline,
      category_label: invitacion.category_label
    },
    seasonYear()
  );
}

/** Resuelve el link. Devuelve null si no existe, vencio, se revoco o ya se uso. */
async function leerInvitacion(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  code: string
): Promise<InvitacionResuelta | null> {
  const { data, error } = await supabase.rpc("resolve_club_invite", { club_invite_code: code });
  if (error) return null;
  const filas = (data ?? []) as InvitacionResuelta[];
  return filas[0] ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { title: "Invitacion" };

  const invitacion = await leerInvitacion(supabase, code);
  if (!invitacion) {
    return { title: "Esta invitacion ya no sirve", robots: { index: false, follow: false } };
  }

  const categoria = categoriaDeLaInvitacion(invitacion);
  const title = `${invitacion.club_name} te invita a sumar tu equipo`;
  const description = `Categoria ${categoria}. Suma tu equipo a ${invitacion.club_name} desde Fulbito Arena.`;

  return {
    title,
    description,
    /* Un link de invitacion no se indexa: es de quien lo recibio. */
    robots: { index: false, follow: false },
    openGraph: {
      title,
      description,
      url: `${siteUrl}/c/${encodeURIComponent(code)}`,
      siteName: "Fulbito Arena",
      images: [{ url: defaultSocialImageUrl }]
    },
    twitter: { card: "summary_large_image", title, description, images: [defaultSocialImageUrl] }
  };
}

export default async function ClubInvitePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const env = getSupabaseEnv();
  const supabase = await createSupabaseServerClient();

  if (!env.configured || !supabase) {
    return (
      <main className="invitacion-shell">
        <section className="invitacion-panel console-panel">
          <span className="invitacion-etiqueta">Invitacion</span>
          <h1>No se puede abrir la invitacion</h1>
          <p>Supabase no esta configurado en este entorno.</p>
          <a href="/">Volver a Fulbito</a>
        </section>
      </main>
    );
  }

  const invitacion = await leerInvitacion(supabase, code);

  if (!invitacion) {
    return (
      <main className="invitacion-shell">
        <section className="invitacion-panel console-panel">
          <span className="invitacion-etiqueta">Invitacion</span>
          <h1>Esta invitacion ya no sirve</h1>
          <p>
            Vencio, el club la revoco, o el equipo ya la uso. Pedile al club que te mande una nueva: se
            genera en el momento.
          </p>
          <a href="/">Ir a Fulbito Arena</a>
        </section>
      </main>
    );
  }

  const categoria = categoriaDeLaInvitacion(invitacion);
  const { data: sesion } = await supabase.auth.getUser();
  const user = sesion.user;

  if (!user) {
    return (
      <main className="invitacion-shell">
        <section className="invitacion-panel console-panel">
          <span className="invitacion-etiqueta">Invitacion</span>
          <h1>{invitacion.club_name} te invita a sumar tu equipo</h1>
          <p>
            La categoria que te ofrece es <strong>{categoria}</strong>. Entra con tu cuenta para elegir
            cual de tus equipos suma.
          </p>
          <LoginPanel configured={env.configured} nextTarget={`/c/${encodeURIComponent(code)}`} />
        </section>
      </main>
    );
  }

  const { data: filas } = await supabase
    .from("teams")
    .select("id,name,organization_id,birth_year_from,birth_year_to,gender,discipline")
    .eq("owner_id", user.id)
    .order("name", { ascending: true });

  const misEquipos = (filas ?? []) as {
    id: string;
    name: string;
    organization_id: string | null;
    birth_year_from: number | null;
    birth_year_to: number | null;
    gender: string | null;
    discipline: string | null;
  }[];
  const idsClubes = [...new Set(misEquipos.map((equipo) => equipo.organization_id).filter(Boolean))] as string[];

  const nombreDeClub = new Map<string, string>();
  if (idsClubes.length) {
    const { data: clubes } = await supabase.from("professors").select("id,name").in("id", idsClubes);
    for (const club of (clubes ?? []) as { id: string; name: string }[]) nombreDeClub.set(club.id, club.name);
  }

  const equipos: EquipoParaSumar[] = misEquipos.map((equipo) => ({
    id: equipo.id,
    name: equipo.name,
    /* Si el club no se puede leer (ficha sin verificar), igual se avisa que esta en alguno. */
    clubActual: equipo.organization_id ? nombreDeClub.get(equipo.organization_id) ?? "otro club" : null,
    birthYearFrom: equipo.birth_year_from,
    birthYearTo: equipo.birth_year_to,
    gender: equipo.gender,
    discipline: equipo.discipline
  }));

  /*
   * La banda que el club ofrece, para que el wizard la muestre y sepa si la invitacion es por categoria.
   * Viene de `resolve_club_invite`, que ya la devuelve: no hay otra consulta.
   */
  const bandaDelClub =
    invitacion.birth_year_from === null && invitacion.birth_year_to === null
      ? null
      : { from: invitacion.birth_year_from, to: invitacion.birth_year_to };

  return (
    <main className="invitacion-shell">
      <ClubInviteAccept
        banda={bandaDelClub}
        categoria={categoria}
        clubNombre={invitacion.club_name}
        clubSlug={invitacion.club_slug}
        code={code}
        equipos={equipos}
      />
    </main>
  );
}
