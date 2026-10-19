/**
 * LA CATEGORIA DE UN EQUIPO: LA PUERTA UNICA.
 *
 * ---------------------------------------------------------------------------
 * POR QUE ESTA EN UN ARCHIVO PROPIO Y NO DENTRO DE LA API
 * ---------------------------------------------------------------------------
 *
 * Porque hay DOS puertas y tienen que decir exactamente lo mismo: el alta de un equipo
 * (`POST /api/teams`) y el cambio de categoria de un equipo que ya existe
 * (`POST /api/teams/categoria`). Si cada una validara por su cuenta, tarde o temprano una aceptaria
 * algo que la otra rechaza, y el dato quedaria distinto segun por donde entro.
 *
 * ---------------------------------------------------------------------------
 * LAS CUATRO REGLAS, Y POR QUE CADA UNA
 * ---------------------------------------------------------------------------
 *
 * 1) SIN CLUB NO HAY CATEGORIA. Un equipo de amigos no tiene categoria y sigue funcionando
 *    exactamente como antes: con esos campos vacios, esta funcion devuelve cero columnas y el insert
 *    queda igual al de siempre. La categoria es del club, no del equipo suelto.
 *
 * 2) EL CLUB TIENE QUE SER DEL QUE CARGA EL EQUIPO. Sin este control, cualquiera podria colgar
 *    equipos de un club ajeno y hacerle aparecer categorias que no tiene. Se comprueba contra
 *    `professors` y contra el `owner_id` de la sesion, no contra lo que mande el formulario.
 *
 * 3) LA CATEGORIA ELEGIDA DEL CATALOGO TIENE QUE EXISTIR. Si el formulario manda una clave del
 *    catalogo que no esta, se rechaza: guardar una clave inventada deja un equipo que dice jugar en
 *    una categoria que nadie puede comparar.
 *
 * 4) UNA BANDA QUE NO ESTA EN EL CATALOGO SE ACEPTA, PERO SIN INVENTAR CLAVE. Esto es a proposito y no
 *    es una concesion: el catalogo de `lib/categories.ts` es un dato de PRODUCTO, y las ligas de barrio
 *    tienen categorias propias que no figuran en ningun reglamento de AFA (una "Sub 8", un
 *    "2013-2014" de dos anos). Rechazarlas dejaria a media liga sin poder cargar su equipo. Entonces la
 *    banda se guarda —los anos son ciertos— y la clave canonica queda en NULL: el equipo se muestra
 *    con su banda y su etiqueta local, y el panel avisa que no cruza con el catalogo.
 *    Lo que NO se acepta es una banda que no coincida con la clave que dice tener.
 *
 * Hay un detalle que no es de estilo: los campos los manda el CATALOGO cuando hay una categoria
 * elegida, y el formulario cuando no la hay. El genero y la disciplina no se toman del navegador si el
 * catalogo ya sabe cuales son: una "4ta" de futsal son 16 y 17 anos y una "4ta" de futbol 11 son 19 y
 * 20, y creerle al formulario ahi manda a un chico a jugar con la edad equivocada.
 *
 * Solo se usa desde el servidor: pide el tipo del cliente de Supabase del servidor.
 */

import {
  bandForEntry,
  categoryByKey,
  entryForTeam,
  sameBand,
  seasonYear,
  type YearBand
} from "@/lib/categories";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Los mismos valores que aceptan los CHECK de la base. Se validan aca para poder explicar el error. */
export const GENEROS_VALIDOS = ["masculino", "femenino", "mixto"];
export const DISCIPLINAS_VALIDAS = [
  "futbol",
  "futsal",
  "futbol-playa",
  "arqueros",
  "preparacion-fisica",
  "escuela"
];
/**
 * Los tipos de ficha que agrupan equipos.
 *
 * Un profe TAMBIEN: es quien dirige su equipo y lo inscribe. La diferencia con un club no es
 * quien organiza, sino cuantos equipos tiene y quien paga: el organizador crea gratis y cada
 * equipo paga su inscripcion. Un club puede tener varios equipos; un profe, el suyo.
 */
export const TIPOS_CON_EQUIPOS = ["institucion", "escuela", "club", "profesor"];
/** El CHECK `teams_categoria_etiqueta_larga` de la base. */
export const ETIQUETA_MAXIMA = 40;

export type ResultadoCategoria =
  | { campos: Record<string, unknown>; error?: undefined; status?: undefined }
  | { campos?: undefined; error: string; status: number };

function anio(value: FormDataEntryValue | null): number | null {
  const limpio = String(value ?? "").trim();
  if (!limpio) return null;
  const numero = Number(limpio);
  return Number.isInteger(numero) ? numero : null;
}

export async function readCategoria(
  formData: FormData,
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  userId: string,
  /*
   * Quien puede tener categoria, y con que palabras se lo explica.
   *
   * El equipo de un club y el torneo de una institucion no son lo mismo: un equipo no puede colgar de
   * una federacion (no juega una liga entera), y un torneo SI puede organizarlo una federacion. Por eso
   * los tipos de ficha y los mensajes entran por parametro: la REGLA de la categoria es una sola —y es
   * la que esta escrita mas abajo—, lo unico que cambia es quien puede.
   */
  {
    tipos = TIPOS_CON_EQUIPOS,
    mensajeDelDueno = "Solo el dueno del club puede elegir la categoria del equipo.",
    mensajeDelTipo = "Esa ficha no agrupa equipos: elegi un club, una escuela o un profesor."
  }: { tipos?: string[]; mensajeDelDueno?: string; mensajeDelTipo?: string } = {}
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

  /*
   * Regla 1: sin club y sin categoria, el equipo de siempre. Cero columnas nuevas.
   *
   * El caso "sin club pero con categoria" no es un descuido: es la unica forma de que la categoria
   * siga siendo del club. Si se aceptara, un equipo de amigos podria declararse "Infantil 2013" y
   * aparecer en los cruces de una federacion a la que no pertenece.
   */
  if (!organizationId && !traeCategoria) return { campos: {} };
  if (!organizationId) {
    return { error: "La categoria se carga dentro de un club: elegi de que club es el equipo.", status: 400 };
  }

  /* Regla 2: el club tiene que existir y ser de quien carga el equipo. */
  const { data: club } = await supabase
    .from("professors")
    .select("id,kind,owner_id")
    .eq("id", organizationId)
    .maybeSingle();
  if (!club) return { error: "No encontramos ese club.", status: 400 };
  if (club.owner_id !== userId) {
    /* El mensaje sirve para las dos puertas: la categoria de un equipo es del CLUB, no de quien la
       carga. Que la elija alguien de afuera seria dejar que un tercero decida en que categoria juega. */
    return { error: mensajeDelDueno, status: 403 };
  }
  if (!tipos.includes(String(club.kind))) {
    return { error: mensajeDelTipo, status: 400 };
  }

  /* Regla 3: si vino una clave del catalogo, tiene que existir. */
  const entrada = ageGroupKey ? categoryByKey(ageGroupKey) : null;
  if (ageGroupKey && !entrada) {
    return { error: "Esa categoria no esta en el catalogo.", status: 400 };
  }

  if (categoryLabel.length > ETIQUETA_MAXIMA) {
    return {
      error: `La etiqueta de la categoria no puede pasar de ${ETIQUETA_MAXIMA} caracteres.`,
      status: 400
    };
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
