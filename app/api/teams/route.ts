import { NextResponse, type NextRequest } from "next/server";
import {
  bandForEntry,
  categoryByKey,
  entryForTeam,
  sameBand,
  seasonYear,
  type YearBand
} from "@/lib/categories";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/** Si el nombre no deja tres letras utiles, la sigla cae en un valor que igual se lee. */
function siglaDe(name: string) {
  const limpio = name.replace(/[^A-Za-z0-9]/g, "");
  return (limpio.slice(0, 3).toUpperCase() || "EQU");
}

/*
 * CREAR UN EQUIPO
 *
 * ANTES: este endpoint devolvia 402 SIEMPRE. Ningun equipo podia existir sin pagar, y por eso el
 * modelo arrancaba con una pared en la puerta: para ver algo habia que pagar primero. En un producto
 * que necesita densidad —un equipo solo juega si hay rivales— esa pared impedia justamente la
 * densidad.
 *
 * AHORA: el equipo se crea gratis, y la linea se corre al lugar donde si importa. Un equipo gratis
 * EXISTE, se comparte y juega amistosos. Lo que NO hace es competir ni verse profesional:
 *
 *   - Inscribirse en un torneo sigue exigiendo Equipo Pro vigente. Eso lo aplica
 *     `/api/tournament-teams`, que no se toco.
 *   - Las imagenes (escudo, foto de jugador, cartas) siguen siendo de Equipo Pro. Y no es capricho:
 *     las imagenes son el costo real de Supabase —el propio codigo lo dice en el candado de Equipo
 *     Pro—, asi que un equipo sin imagenes cuesta literalmente cero de almacenar.
 *
 * POR QUE ESTE ENDPOINT NO INSCRIBE A NADIE
 *
 * Antes inscribia en el torneo con `status: "approved"` sin comprobar pago, y era la unica puerta por
 * la que un equipo competia gratis. Por eso la inscripcion NO se hace aca: el camino pago ya la
 * resuelve bien, y al confirmarse el pago `mercadopago_post_approval_team_enrollment` inscribe al
 * equipo en el torneo activo.
 *
 * La respuesta no es un error seco: dice QUE falta, para que la pantalla pueda ofrecer Equipo Pro en
 * el mismo lugar en vez de dejar al usuario en un callejon.
 */
/*
 * LA CATEGORIA DEL EQUIPO: LA BANDA DE ANOS, VALIDADA CONTRA EL CATALOGO.
 *
 * Un equipo de un club no es "un equipo": es UNA CATEGORIA del club. Los nacidos en 2013 son una
 * categoria, los de 2012 otra, y cada una es una fila de `teams` con su `organization_id`. Lo que
 * hace que dos clubes de ligas distintas se entiendan es la BANDA DE ANOS, no el nombre: un club le
 * dice "7ma" y el otro "Decima" a los mismos nacidos en 2013.
 *
 * LAS CUATRO REGLAS DE ESTA PUERTA, Y POR QUE
 *
 * 1) SIN CLUB NO HAY CATEGORIA. Un equipo de amigos no tiene categoria y sigue funcionando
 *    exactamente como antes: con esos campos vacios, esta funcion devuelve cero columnas nuevas y el
 *    insert queda igual al de siempre. La categoria es del club, no del equipo suelto.
 *
 * 2) EL CLUB TIENE QUE SER DEL QUE CREA EL EQUIPO. Sin este control, cualquiera podria colgar
 *    equipos de un club ajeno y hacerle aparecer categorias que no tiene. Se comprueba contra
 *    `professors` y contra el `owner_id` de la sesion, no contra lo que mande el formulario.
 *
 * 3) LA CATEGORIA ELEGIDA DEL CATALOGO TIENE QUE EXISTIR. Si el formulario manda una clave del
 *    catalogo que no esta, se rechaza: guardar una clave inventada deja un equipo que dice jugar en
 *    una categoria que nadie puede comparar.
 *
 * 4) UNA BANDA QUE NO ESTA EN EL CATALOGO SE ACEPTA, PERO SIN INVENTAR CLAVE. Esto es a proposito y
 *    no es una concesion: el catalogo de `lib/categories.ts` es un dato de PRODUCTO, y las ligas de
 *    barrio tienen categorias propias que no figuran en ningun reglamento de AFA (una "Sub 8", un
 *    "2013-2014" de dos anos). Rechazarlas dejaria a media liga sin poder cargar su equipo. Entonces
 *    la banda se guarda —los anos son ciertos— y la clave canonica se deja en NULL: el equipo se
 *    muestra con su banda y su etiqueta local, y queda claro que no cruza con el catalogo.
 *    Lo que NO se acepta es una banda que no coincida con la clave que dice tener.
 */

/** Los mismos valores que aceptan los CHECK de la base. Se validan aca para poder explicar el error. */
const GENEROS_VALIDOS = ["masculino", "femenino", "mixto"];
const DISCIPLINAS_VALIDAS = [
  "futbol",
  "futsal",
  "futbol-playa",
  "arqueros",
  "preparacion-fisica",
  "escuela"
];
/** Los tipos de ficha que agrupan equipos. Un profe no: su ficha es suya, no una institucion. */
const TIPOS_CON_EQUIPOS = ["institucion", "escuela", "club"];
/** El CHECK `teams_categoria_etiqueta_larga` de la base. */
const ETIQUETA_MAXIMA = 40;

type ResultadoCategoria =
  | { campos: Record<string, unknown>; error?: undefined; status?: undefined }
  | { campos?: undefined; error: string; status: number };

function anio(value: FormDataEntryValue | null): number | null {
  const limpio = String(value ?? "").trim();
  if (!limpio) return null;
  const numero = Number(limpio);
  return Number.isInteger(numero) ? numero : null;
}

async function readCategoria(
  formData: FormData,
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  userId: string
): Promise<ResultadoCategoria> {
  const organizationId = String(formData.get("organizationId") || "").trim();
  const ageGroupKey = String(formData.get("ageGroupKey") || "").trim();
  const categoryLabel = String(formData.get("categoryLabel") || "").trim();
  const gender = String(formData.get("gender") || "").trim();
  const discipline = String(formData.get("discipline") || "").trim();
  const desde = anio(formData.get("birthYearFrom"));
  const hasta = anio(formData.get("birthYearTo"));

  const traeCategoria = Boolean(
    ageGroupKey || categoryLabel || gender || discipline || desde !== null || hasta !== null
  );
  /* Regla 1: sin club, el equipo de amigos. Cero columnas nuevas, igual que antes de esta funcion. */
  if (!organizationId && !traeCategoria) return { campos: {} };
  if (!organizationId) {
    return { error: "La categoria se carga dentro de un club: elegi de que club es el equipo.", status: 400 };
  }

  /* Regla 2: el club tiene que existir y ser de quien crea el equipo. */
  const { data: club } = await supabase
    .from("professors")
    .select("id,kind,owner_id")
    .eq("id", organizationId)
    .maybeSingle();
  if (!club) return { error: "No encontramos ese club.", status: 400 };
  if (club.owner_id !== userId) {
    return { error: "Solo el dueno del club puede sumarle equipos.", status: 403 };
  }
  if (!TIPOS_CON_EQUIPOS.includes(String(club.kind))) {
    return { error: "Un profe no agrupa equipos: elegi un club o una escuela.", status: 400 };
  }

  /* Regla 3: si vino una clave del catalogo, tiene que existir. */
  const entrada = ageGroupKey ? categoryByKey(ageGroupKey) : null;
  if (ageGroupKey && !entrada) {
    return { error: "Esa categoria no esta en el catalogo.", status: 400 };
  }

  if (categoryLabel.length > ETIQUETA_MAXIMA) {
    return { error: `La etiqueta de la categoria no puede pasar de ${ETIQUETA_MAXIMA} caracteres.`, status: 400 };
  }

  /* La banda: si la clave es del catalogo, la manda el catalogo. Si no, la mandan los anos. */
  let banda: YearBand | null = null;
  if (entrada) {
    banda = bandForEntry(entrada, seasonYear());
    if (desde !== null || hasta !== null) {
      const dicha: YearBand = { from: desde, to: hasta };
      if (!banda || !sameBand(banda, dicha)) {
        return { error: "La banda de anos no coincide con la categoria elegida.", status: 400 };
      }
    }
  } else {
    for (const [nombre, valor] of [["desde", desde], ["hasta", hasta]] as const) {
      if (valor !== null && (valor < 1930 || valor > 2100)) {
        return { error: `El ano ${nombre} tiene que estar entre 1930 y 2100.`, status: 400 };
      }
    }
    if (desde !== null && hasta !== null && desde > hasta) {
      return { error: "El ano desde no puede ser mayor que el hasta.", status: 400 };
    }
    banda = desde === null && hasta === null ? null : { from: desde, to: hasta };
  }

  /* El genero y la disciplina: si hay catalogo, los manda el catalogo y no el formulario. */
  const genero = entrada ? entrada.gender : gender || null;
  const disciplina = entrada ? entrada.discipline : discipline || null;
  if (genero && !GENEROS_VALIDOS.includes(genero)) return { error: "Ese genero no existe.", status: 400 };
  if (disciplina && !DISCIPLINAS_VALIDAS.includes(disciplina)) {
    return { error: "Esa disciplina no existe.", status: 400 };
  }

  /* Regla 4: la clave canonica es la elegida, o la que se deduce de la banda. Nunca una inventada. */
  const forma = {
    birth_year_from: banda?.from ?? null,
    birth_year_to: banda?.to ?? null,
    gender: genero,
    discipline: disciplina
  };
  const clave = entrada?.key ?? entryForTeam(forma, seasonYear())?.key ?? null;

  return {
    campos: {
      organization_id: organizationId,
      birth_year_from: forma.birth_year_from,
      birth_year_to: forma.birth_year_to,
      gender: genero,
      discipline: disciplina,
      age_group_key: clave,
      category_label: categoryLabel || null
    }
  };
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
  const shortName = String(formData.get("shortName") || "").trim() || siglaDe(name);
  const neighborhood = String(formData.get("neighborhood") || "").trim();
  const primaryColor = String(formData.get("primaryColor") || "").trim();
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

  /* La categoria del club, si el formulario la manda. Un equipo de amigos no manda nada y no cambia. */
  const categoria = await readCategoria(formData, supabase, auth.user.id);
  if (categoria.error) return NextResponse.json({ error: categoria.error }, { status: categoria.status });

  /*
    El `slug` es unico en la base, asi que el nombre no alcanza: dos equipos pueden llamarse igual.
    Se prueba el nombre y, si esta tomado, se le agrega un numero. Sin esto, el segundo equipo con el
    mismo nombre devolvia un error de base que el usuario no podia entender ni resolver.
  */
  const base = slugify(name) || "equipo";
  let slug = base;
  for (let intento = 2; intento <= 6; intento += 1) {
    const { data: ocupado } = await supabase.from("teams").select("id").eq("slug", slug).maybeSingle();
    if (!ocupado) break;
    slug = `${base}-${intento}`;
  }

  /* Sin `badge_*`: las imagenes son de Equipo Pro. El equipo gratis nace sin escudo y sin fotos. */
  const { data: creado, error: insertError } = await supabase
    .from("teams")
    .insert({
      owner_id: auth.user.id,
      name,
      slug,
      short_name: shortName,
      neighborhood: neighborhood || null,
      primary_color: primaryColor || "#eec15c",
      /* Vacio en un equipo de amigos: el insert de arriba queda, literalmente, como estaba. */
      ...categoria.campos
    })
    .select("id,name,slug,short_name")
    .single();

  if (insertError) return NextResponse.json({ error: insertError.message }, { status: 400 });

  return NextResponse.json(
    {
      ok: true,
      team: creado,
      /* Para competir hace falta Equipo Pro. Se dice aca para que la pantalla lo ofrezca al instante. */
      competirRequierePro: Boolean(effectiveTournamentId),
      tournamentId: effectiveTournamentId || null,
      planCode: "team_pro"
    },
    { status: 201 }
  );
}
