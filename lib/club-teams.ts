/**
 * UN CLUB CON VARIAS CATEGORIAS, Y UNA FEDERACION CON VARIOS CLUBES.
 *
 * ---------------------------------------------------------------------------
 * EL PROBLEMA QUE RESUELVE ESTE ARCHIVO
 * ---------------------------------------------------------------------------
 *
 * Un club de barrio no tiene "un equipo": tiene una categoria por ano de nacimiento (los 2013, los
 * 2012, los 2011...) y cada una es una fila de `teams` con su `organization_id`. Con eso, la pregunta
 * que el club y la federacion se hacen todo el tiempo es siempre la misma:
 *
 *     ¿estos dos equipos juegan en la misma categoria?
 *
 * Y no se puede contestar mirando como se llama el equipo. Un club la llama "7ma" y el de la vuelta
 * la llama "Decima": los dos son los nacidos en 2013. La respuesta sale de la BANDA DE ANOS, que es
 * el dato duro que ya guarda `lib/categories.ts`. Este archivo agrupa por esa banda y NUNCA por la
 * etiqueta.
 *
 * ---------------------------------------------------------------------------
 * LAS DOS COSAS QUE ESTE ARCHIVO NO HACE, A PROPOSITO
 * ---------------------------------------------------------------------------
 *
 * 1) NO COMPARA ETIQUETAS. `category_label` ("7ma", "Sub 13", "2013") sirve para MOSTRAR. Si dos
 *    equipos tienen la misma banda y etiquetas distintas, son la misma categoria y se agrupan juntos.
 *
 * 2) NO MEZCLA UN EQUIPO SIN CATEGORIA CON UNO QUE LA TIENE. Un equipo con la banda nula, o con la
 *    disciplina vacia, no se puede AFIRMAR que juegue con otro: queda en su propio grupo. Es
 *    conservador a proposito, porque el error caro no es "no se agruparon", es "se agruparon y no
 *    jugaban juntos".
 *
 * La comparacion de verdad (¿compten juntos?) la contesta `compitenEnLaMismaCategoria`, que ya mira
 * genero, disciplina y banda. Aca solo se la usa para armar los grupos y la lista de un torneo.
 */

import {
  bandLabel,
  compitenEnLaMismaCategoria,
  entryForTeam,
  seasonYear,
  teamBand,
  teamCategoryLabel,
  type TeamCategoryShape,
  type YearBand
  /* Relativo y con extension: asi lo puede correr `tests/logic` con `node --experimental-strip-types`,
     que no conoce el alias `@/`. Es la misma convencion que `lib/tournament-structure.ts`. */
} from "./categories.ts";

/** Lo minimo que necesita este archivo de un equipo. Es a proposito chico: lo llena la pantalla. */
export type EquipoDeClub = TeamCategoryShape & {
  id: string;
  name: string;
  short_name?: string | null;
  slug?: string | null;
  /** El club al que pertenece. Nulo = equipo de amigos (no aparece en ningun panel). */
  organization_id?: string | null;
  /** Quien lo administra hoy. Es lo que el panel muestra como responsable de la categoria. */
  owner_id?: string | null;
};

/**
 * Un grupo de equipos que JUEGAN EN LA MISMA CATEGORIA.
 *
 * `clave` es la identidad del grupo y no se muestra: es banda + genero + disciplina. `titulo` es lo
 * que se lee. La diferencia importa porque dos clubes pueden escribir etiquetas distintas para el
 * mismo grupo, y las dos tienen que poder verse.
 */
export type GrupoDeCategoria = {
  clave: string;
  banda: YearBand | null;
  /** "2013" · "2012-2014" · "sin categoria por edad". La banda, que es lo que hace entenderse. */
  titulo: string;
  /** La etiqueta del catalogo, si la banda coincide con una entrada. "Infantil 13". */
  catalogo: string | null;
  /** Falso cuando la banda no esta en el catalogo: la liga del club tiene su propia categoria. */
  enCatalogo: boolean;
  genero: string | null;
  disciplina: string | null;
  equipos: EquipoDeClub[];
};

/** Un texto vacio no es un dato: se normaliza para que no invente un grupo distinto. */
function dato(value?: string | null): string | null {
  const limpio = (value ?? "").trim();
  return limpio || null;
}

/**
 * La identidad de un grupo: la banda y, si estan, el genero y la disciplina.
 *
 * El genero y la disciplina van adentro de la clave por un motivo medido: la "4ta" de futsal son
 * 16/17 anos y la "4ta" de futbol 11 son 19/20. Si la clave fuera solo la banda, dos equipos que no
 * pueden jugar juntos quedarian en el mismo grupo. Y con la banda sola tampoco alcanza para el otro
 * lado: dos equipos de la misma banda en deportes distintos no compiten entre si.
 *
 * No lleva el ano de la temporada adentro, pero tampoco lo necesita: la banda ya son anos.
 */
export function claveDeCategoria(equipo: EquipoDeClub): string {
  const banda = teamBand(equipo);
  const desde = banda?.from ?? "*";
  const hasta = banda?.to ?? "*";
  return `${desde}-${hasta}|${dato(equipo.gender) ?? "*"}|${dato(equipo.discipline) ?? "*"}`;
}

/**
 * El orden en que se muestran las categorias: del mas chico al mas grande.
 *
 * `banda.from` es el ano del mas grande del grupo (el que nacio antes). Ordenando de mayor a menor
 * ano queda arriba el mas chico, que es como se lee una cantera: escuelita, infantil, juveniles,
 * primera. Las bandas sin `from` (no deberia haber, pero la base lo permite) van al final en vez de
 * romper el orden.
 */
function ordenarPorBanda(a: YearBand | null, b: YearBand | null): number {
  const desdeA = a?.from ?? -1;
  const desdeB = b?.from ?? -1;
  if (desdeA !== desdeB) return desdeB - desdeA;
  return (a?.to ?? -1) - (b?.to ?? -1);
}

/** El titulo de un grupo: la banda primero, la categoria del catalogo despues. */
function tituloDeGrupo(banda: YearBand | null, catalogo: string | null): string {
  const anos = bandLabel(banda);
  return catalogo ? `${anos} · ${catalogo}` : anos;
}

/**
 * LOS EQUIPOS DE UN CLUB, AGRUPADOS POR CATEGORIA.
 *
 * Dos equipos entran al mismo grupo cuando comparten banda, genero y disciplina, sin importar como
 * los llame cada uno. Con `permitirExcepcionDeUnAno` (los clubes de pueblo, que arman la liga con lo
 * que hay) la banda que se toca por un ano tambien alcanza: ahi el grupo se arma comparando de a uno
 * contra el representante del grupo, porque el roce entre bandas no es transitivo —el 2013 toca al
 * 2012 y al 2014, pero el 2012 no toca al 2014—.
 */
export function agruparPorCategoria(
  equipos: EquipoDeClub[],
  temporada: number = seasonYear(),
  { permitirExcepcionDeUnAno = false }: { permitirExcepcionDeUnAno?: boolean } = {}
): GrupoDeCategoria[] {
  const grupos: GrupoDeCategoria[] = [];

  for (const equipo of equipos) {
    const existente = grupos.find((grupo) =>
      permitirExcepcionDeUnAno
        ? compitenEnLaMismaCategoria(grupo.equipos[0], equipo, temporada, { permitirExcepcionDeUnAno })
        : grupo.clave === claveDeCategoria(equipo)
    );
    if (existente) {
      existente.equipos.push(equipo);
      continue;
    }

    const banda = teamBand(equipo);
    const entrada = entryForTeam(equipo, temporada);
    grupos.push({
      clave: claveDeCategoria(equipo),
      banda,
      titulo: tituloDeGrupo(banda, entrada?.label ?? null),
      catalogo: entrada?.label ?? null,
      enCatalogo: Boolean(entrada),
      genero: dato(equipo.gender),
      disciplina: dato(equipo.discipline),
      equipos: [equipo]
    });
  }

  return grupos.sort((a, b) => ordenarPorBanda(a.banda, b.banda));
}

/**
 * LOS EQUIPOS DE UNA FEDERACION, AGRUPADOS POR CLUB Y POR CATEGORIA DENTRO DE CADA CLUB.
 *
 * Es el orden en que una federacion mira a sus afiliados: primero el club (que es quien paga la
 * afiliacion y quien tiene la personeria), despues las categorias que presenta. Los clubes salen
 * ordenados por cantidad de equipos y despues por nombre, para que el que mas trabajo le da a la
 * federacion quede arriba.
 */
export function agruparPorClub(
  equipos: EquipoDeClub[],
  temporada: number = seasonYear()
): { organizationId: string | null; equipos: EquipoDeClub[]; grupos: GrupoDeCategoria[] }[] {
  const porClub = new Map<string, EquipoDeClub[]>();
  for (const equipo of equipos) {
    const clave = equipo.organization_id ?? "";
    const lista = porClub.get(clave);
    if (lista) lista.push(equipo);
    else porClub.set(clave, [equipo]);
  }

  return [...porClub.entries()]
    .map(([organizationId, suyos]) => ({
      organizationId: organizationId || null,
      equipos: suyos,
      grupos: agruparPorCategoria(suyos, temporada)
    }))
    .sort((a, b) => {
      if (a.equipos.length !== b.equipos.length) return b.equipos.length - a.equipos.length;
      return (a.equipos[0]?.name ?? "").localeCompare(b.equipos[0]?.name ?? "");
    });
}

/**
 * LA LISTA QUE HACE FALTA PARA ARMAR UN TORNEO ENTRE CLUBES: ¿que equipos compiten juntos?
 *
 * Devuelve un grupo por categoria, y adentro los equipos de los distintos clubes que pueden jugar
 * entre si. Es exactamente el paso previo a inscribirlos: sin esto, una federacion con veinte clubes
 * tiene que cruzar a mano veinte listas que nombran distinto la misma categoria.
 *
 * No lleva los grupos de un solo equipo: un torneo necesita al menos dos.
 */
export function equiposQueCompitenJuntos(
  equipos: EquipoDeClub[],
  temporada: number = seasonYear(),
  { permitirExcepcionDeUnAno = false }: { permitirExcepcionDeUnAno?: boolean } = {}
): GrupoDeCategoria[] {
  return agruparPorCategoria(equipos, temporada, { permitirExcepcionDeUnAno }).filter(
    (grupo) => grupo.equipos.length > 1
  );
}

/**
 * COMO NOMBRA CADA CLUB A LA MISMA CATEGORIA.
 *
 * Es lo que se muestra en el panel cuando dos clubes llaman distinto a lo mismo: "7ma" y "Decima" no
 * son un error de carga, son dos formas de decir 2013. Se devuelven sin repetir y en orden, para que
 * la pantalla no muestre la misma palabra tres veces.
 */
export function etiquetasLocales(grupo: GrupoDeCategoria, temporada: number = seasonYear()): string[] {
  const vistas = new Set<string>();
  for (const equipo of grupo.equipos) {
    // `teamCategoryLabel` devuelve banda + etiqueta juntas. Aca se quiere solo la parte local, asi
    // que se saca la banda que ya esta en el titulo del grupo.
    const completa = teamCategoryLabel(equipo, temporada);
    const local = completa.includes(" · ") ? completa.split(" · ").slice(1).join(" · ") : "";
    if (local) vistas.add(local);
  }
  return [...vistas];
}
