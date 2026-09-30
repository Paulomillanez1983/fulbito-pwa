/**
 * LAS CATEGORIAS DEL FUTBOL ARGENTINO, EN UN SOLO IDIOMA.
 *
 * ---------------------------------------------------------------------------
 * EL PROBLEMA QUE RESUELVE ESTE ARCHIVO
 * ---------------------------------------------------------------------------
 *
 * En el futbol argentino la categoria se define por el ANO DE NACIMIENTO, pero cada organizacion la
 * nombra como quiere, y la misma palabra significa edades distintas segun quien la organice. Medido
 * sobre los reglamentos de la temporada 2026 (AFA y ligas del interior, fuentes en el informe
 * `categorias-futbol-argentino-arquitectura.md`):
 *
 *   "4ta"  en AFA futbol 11 ....... 2006/2007  (hasta 20 anos)
 *   "4ta"  en AFA futsal .......... 2009/2010
 *   "4ta"  en la Liga Pehuajense .. 2009/2010
 *   "4ta"  en la Liga Cordobesa ... 2006/2007
 *
 * Y el mismo equipo (los nacidos en 2013, temporada 2026) se llama:
 *
 *   "2013"  en AFA Futbol Infantil          "Sub 13"  en el Consejo Federal
 *   "7ma"   en la Liga Pehuajense           "PROMO"   en el futsal de Liga Buenos Aires
 *   "Decima" en la Liga Cordobesa           "Cat. 2013" en los barriales
 *
 * Seis nombres, UNA sola categoria. Con este archivo, esos seis equipos se encuentran solos: la app
 * guarda la banda de anos (el dato duro) y cada club sigue viendo su nombre.
 *
 * ---------------------------------------------------------------------------
 * LAS DOS REGLAS QUE NO SE NEGOCIAN
 * ---------------------------------------------------------------------------
 *
 * 1) SE GUARDAN LOS ANOS, SE CALCULA LA ETIQUETA. Los nacidos en 2013 son "Infantil 2013" en 2026 y
 *    "Infantil 2014" en 2027: el equipo no cambia, cambia el nombre de la categoria. Si guardaramos
 *    la etiqueta como identidad, habria que reescribir todos los equipos todos los anos.
 *
 * 2) LA ETIQUETA LOCAL ES COSMETICA. `category_label` ("7ma", "Sub 13") sirve para MOSTRAR, nunca
 *    para comparar: es lo que escribe la liga de cada club. Toda comparacion se hace por banda.
 *
 * ---------------------------------------------------------------------------
 * LO QUE ESTE ARCHIVO NO HACE
 * ---------------------------------------------------------------------------
 *
 * No toca la base ni las pantallas: es el catalogo y las cuentas. La app todavia no lo usa.
 */

export type CategoryEtapa =
  | "escuelita"
  | "infantil"
  | "juvenil"
  | "divisional"
  | "primera"
  | "reserva"
  | "veteranos"
  | "adaptado";

export type CategoryGender = "masculino" | "femenino" | "mixto";

export type CategoryDiscipline =
  | "futbol"
  | "futsal"
  | "futbol-playa"
  | "arqueros"
  | "preparacion-fisica"
  | "escuela";

/** Banda de anos con la que un equipo se identifica. Cualquiera de los dos lados puede faltar. */
export type YearBand = { from: number | null; to: number | null };

/** Lo minimo que necesita un equipo para saber en que categoria juega. */
export type TeamCategoryShape = {
  birth_year_from?: number | null;
  birth_year_to?: number | null;
  gender?: string | null;
  discipline?: string | null;
  category_label?: string | null;
  age_group_key?: string | null;
};

export type CategoryEntry = {
  key: string;
  label: string;
  etapa: CategoryEtapa;
  gender: CategoryGender;
  discipline: CategoryDiscipline;
  /**
   * Edad cumplida al 31 de diciembre de la temporada. Es el dato estable: AFA corta por ano
   * calendario de nacimiento y computa la edad al 31/12, asi que la edad de una categoria no cambia
   * nunca y los anos se mudan solos cada temporada.
   *
   * `minAge` nulo = sin techo (los mas chiquitos, "de tal ano en adelante").
   * `maxAge` nulo = sin piso (los "Historicos" de veteranos: 56 anos o mas).
   * Los dos nulos = la categoria no se define por edad (adaptado, primera libre, escuelita abierta).
   */
  minAge: number | null;
  maxAge: number | null;
  /** Quien la usa con este nombre. Se muestra al usuario para que entienda de donde sale. */
  origen: string;
  /** Reglas que no se pueden deducir de la banda y hay que decir. */
  nota?: string;
};

/** El orden en que se muestran las etapas: del mas chico al mas grande. */
export const CATEGORY_ETAPAS: { key: CategoryEtapa; label: string }[] = [
  { key: "escuelita", label: "Escuelita" },
  { key: "infantil", label: "Infantil" },
  { key: "juvenil", label: "Juvenil" },
  { key: "divisional", label: "Divisiones (AFA)" },
  { key: "primera", label: "Primera" },
  { key: "reserva", label: "Reserva" },
  { key: "veteranos", label: "Veteranos" },
  { key: "adaptado", label: "Adaptado e inclusivo" }
];

/**
 * EL CATALOGO.
 *
 * Las claves son ESTABLES y expresan la edad, no el ano: `infantil-13` es "los que cumplen 13", que
 * en 2026 son los nacidos en 2013 y en 2027 los nacidos en 2014. Si la clave dijera "2013" quedaria
 * mintiendo la temporada siguiente.
 */
export const CATEGORY_CATALOG: CategoryEntry[] = [
  {
    key: "escuelita",
    label: "Escuelita",
    etapa: "escuelita",
    gender: "mixto",
    discipline: "futbol",
    minAge: 5,
    maxAge: 8,
    origen: "Ligas municipales y escuelitas: Pony / Escuelita, 5 a 8 anos"
  },
  {
    key: "infantil-13",
    label: "Infantil 13",
    etapa: "infantil",
    gender: "masculino",
    discipline: "futbol",
    minAge: 13,
    maxAge: 13,
    origen: "AFA Futbol Infantil 2026: categoria 2013 (13 anos), 105 equipos",
    nota: "En 2015 y 2016 todos los cambios son obligatorios y cada jugador juega 10 minutos como minimo"
  },
  {
    key: "infantil-12",
    label: "Infantil 12",
    etapa: "infantil",
    gender: "masculino",
    discipline: "futbol",
    minAge: 12,
    maxAge: 12,
    origen: "AFA Futbol Infantil 2026: categoria 2014"
  },
  {
    key: "infantil-11",
    label: "Infantil 11",
    etapa: "infantil",
    gender: "masculino",
    discipline: "futbol",
    minAge: 11,
    maxAge: 11,
    origen: "AFA Futbol Infantil 2026: categoria 2015, 9 jugadores, arcos 4,50 x 2"
  },
  {
    key: "infantil-10",
    label: "Infantil 10",
    etapa: "infantil",
    gender: "masculino",
    discipline: "futbol",
    minAge: 10,
    maxAge: 10,
    origen: "AFA Futbol Infantil 2026: categoria 2016, 9 jugadores, arcos 4,50 x 2",
    nota: "Por debajo de esta edad no hay torneo nacional de AFA: es escuelita y liga local"
  },
  {
    key: "juvenil-sub-13",
    label: "Juvenil Sub 13",
    etapa: "juvenil",
    gender: "masculino",
    discipline: "futbol",
    minAge: 12,
    maxAge: 13,
    origen: "Consejo Federal y ligas del interior: Sub 13 (nacidos 2013 y 2014 en 2026)"
  },
  {
    key: "juvenil-sub-15",
    label: "Juvenil Sub 15",
    etapa: "juvenil",
    gender: "masculino",
    discipline: "futbol",
    minAge: 14,
    maxAge: 15,
    origen: "Consejo Federal y ligas del interior: Sub 15 (nacidos 2011 y 2012 en 2026)"
  },
  {
    key: "juvenil-sub-17",
    label: "Juvenil Sub 17",
    etapa: "juvenil",
    gender: "masculino",
    discipline: "futbol",
    minAge: 16,
    maxAge: 17,
    origen: "Consejo Federal y ligas del interior: Sub 17 (nacidos 2009 y 2010 en 2026)"
  },
  {
    key: "divisional-9na",
    label: "9na division",
    etapa: "divisional",
    gender: "masculino",
    discipline: "futbol",
    minAge: 14,
    maxAge: 14,
    origen: "AFA, categorias juveniles LPF y Primera Nacional 2026: 9na = 2012",
    nota: "Cupo a inscribir: 35 en LPF, 45 en Primera Nacional. Planilla de 18 en cancha"
  },
  {
    key: "divisional-8va",
    label: "8va division",
    etapa: "divisional",
    gender: "masculino",
    discipline: "futbol",
    minAge: 15,
    maxAge: 15,
    origen: "AFA 2026: 8va = 2011"
  },
  {
    key: "divisional-7ma",
    label: "7ma division",
    etapa: "divisional",
    gender: "masculino",
    discipline: "futbol",
    minAge: 16,
    maxAge: 16,
    origen: "AFA 2026: 7ma = 2010"
  },
  {
    key: "divisional-6ta",
    label: "6ta division",
    etapa: "divisional",
    gender: "masculino",
    discipline: "futbol",
    minAge: 17,
    maxAge: 17,
    origen: "AFA 2026: 6ta = 2009"
  },
  {
    key: "divisional-5ta",
    label: "5ta division",
    etapa: "divisional",
    gender: "masculino",
    discipline: "futbol",
    minAge: 18,
    maxAge: 18,
    origen: "AFA 2026: 5ta = 2008"
  },
  /*
   * LA SUBCATEGORIA 21.
   *
   * Faltaba, y la Federacion Cordobesa de Futbol la juega: sus ligas tienen campeonato Sub-21, que es
   * el puente entre las divisiones juveniles y la Primera. Sigue la misma convencion que el resto de
   * las "Sub": una ventana de dos anos (20 y 21 cumplidos), como Sub 13 son 12 y 13.
   */
  {
    key: "divisional-sub-21",
    label: "Sub 21",
    etapa: "divisional",
    gender: "masculino",
    discipline: "futbol",
    minAge: 20,
    maxAge: 21,
    origen: "Federaciones y ligas del interior: Sub 21 (nacidos 2005 y 2006 en 2026)"
  },
  {
    key: "divisional-4ta",
    label: "4ta division",
    etapa: "divisional",
    gender: "masculino",
    discipline: "futbol",
    minAge: 19,
    maxAge: 20,
    origen: "AFA 2026: 4ta = 2006/2007 (no mas de 20 anos al 31-12-2026)",
    nota: "Extranjeros: hasta 4 en 4ta, hasta 2 de 5ta a 9na"
  },
  {
    key: "futsal-8va",
    label: "Futsal 8va",
    etapa: "infantil",
    gender: "masculino",
    discipline: "futsal",
    minAge: 11,
    maxAge: 11,
    origen: "AFA Futsal 2026: 8va = 2015 (minimo 8 jugadores)"
  },
  {
    key: "futsal-7ma",
    label: "Futsal 7ma",
    etapa: "infantil",
    gender: "masculino",
    discipline: "futsal",
    minAge: 12,
    maxAge: 12,
    origen: "AFA Futsal 2026: 7ma = 2014"
  },
  {
    key: "futsal-6ta",
    label: "Futsal 6ta",
    etapa: "juvenil",
    gender: "masculino",
    discipline: "futsal",
    minAge: 13,
    maxAge: 13,
    origen: "AFA Futsal 2026: 6ta = 2013"
  },
  {
    key: "futsal-5ta",
    label: "Futsal 5ta",
    etapa: "juvenil",
    gender: "masculino",
    discipline: "futsal",
    minAge: 14,
    maxAge: 15,
    origen: "AFA Futsal 2026: 5ta = 2011 y 2012"
  },
  {
    key: "futsal-4ta",
    label: "Futsal 4ta",
    etapa: "juvenil",
    gender: "masculino",
    discipline: "futsal",
    minAge: 16,
    maxAge: 17,
    origen: "AFA Futsal 2026: 4ta = 2009 y 2010",
    nota: "OJO: la 4ta de futsal son 16/17 anos y la 4ta de futbol 11 son 19/20. Mismo nombre, otra edad"
  },
  {
    key: "futsal-3ra",
    label: "Futsal 3ra",
    etapa: "juvenil",
    gender: "masculino",
    discipline: "futsal",
    minAge: 18,
    maxAge: 20,
    origen: "AFA Futsal 2026: 3ra = 2006, 2007 y 2008",
    nota: "No existe 2da categoria: se salta de 1ra a 3ra"
  },
  {
    key: "futsal-1ra",
    label: "Futsal 1ra",
    etapa: "primera",
    gender: "masculino",
    discipline: "futsal",
    minAge: null,
    maxAge: null,
    origen: "AFA Futsal 2026: 1ra, nacidos antes del 01-01-2005",
    nota: "En 1ra no pueden jugar los de 2013 a 2016 ni quien no haya cumplido 15 anos. Cupo 12 a 25"
  },
  {
    key: "femenino-sub-12",
    label: "Femenino Sub 12",
    etapa: "infantil",
    gender: "femenino",
    discipline: "futbol",
    minAge: 10,
    maxAge: 12,
    origen: "AFA 2026, campeonato formativo Sub 12 femenino (nueva en agosto 2026): 2014, 2015 y 2016",
    nota: "Cada jugadora juega 12 minutos como minimo. Arcos 4,50 x 2"
  },
  {
    key: "femenino-sub-14",
    label: "Femenino Sub 14",
    etapa: "juvenil",
    gender: "femenino",
    discipline: "futbol",
    minAge: 12,
    maxAge: 14,
    origen: "AFA 2026: Sub 14 femenino (minimo 12 y maximo 14 anos al 31-12-2026)",
    nota: "Las categorias femeninas de AFA son bandas de TRES anos, no de un ano"
  },
  {
    key: "femenino-sub-16",
    label: "Femenino Sub 16",
    etapa: "juvenil",
    gender: "femenino",
    discipline: "futbol",
    minAge: 13,
    maxAge: 16,
    origen: "AFA 2026: Sub 16 femenino (minimo 13 y maximo 16 anos)"
  },
  {
    key: "femenino-sub-19",
    label: "Femenino Sub 19",
    etapa: "juvenil",
    gender: "femenino",
    discipline: "futbol",
    minAge: 14,
    maxAge: 19,
    origen: "AFA 2026: Sub 19 femenino (minimo 14 y maximo 19 anos)",
    nota: "Se permiten hasta 3 jugadoras de la categoria 2006"
  },
  {
    key: "femenino-primera",
    label: "Femenino Primera",
    etapa: "primera",
    gender: "femenino",
    discipline: "futbol",
    minAge: null,
    maxAge: null,
    origen: "AFA femenino: Primera A (16 equipos), Primera B (20 equipos) y Primera C"
  },
  {
    key: "primera",
    label: "Primera",
    etapa: "primera",
    gender: "masculino",
    discipline: "futbol",
    minAge: null,
    maxAge: null,
    origen: "Ligas: Primera A (Libre). Donde hay piso, suele ser no menor de 14 anos",
    nota: "Los ex profesionales no pueden jugar hasta cumplir 1 ano de su retiro (Liga Country Sur, art. 27)"
  },
  {
    key: "reserva",
    label: "Reserva",
    etapa: "reserva",
    gender: "masculino",
    discipline: "futbol",
    minAge: null,
    maxAge: 21,
    origen: "Ligas: Reserva Sub 21 (en femenino, Liga Santafesina: 2005 o menores, hasta 2 de 2004)"
  },
  {
    key: "veteranos-senior",
    label: "Senior",
    etapa: "veteranos",
    gender: "masculino",
    discipline: "futbol",
    minAge: 36,
    maxAge: 40,
    origen: "FAFUV, Campeonato Argentino de Veteranos: Senior 36 a 40 anos",
    nota: "El oficial arranca en 36, no en +35. Cada liga igual inventa el suyo: +30, +40, +45, +50, +55"
  },
  {
    key: "veteranos-maxi",
    label: "Maxi",
    etapa: "veteranos",
    gender: "masculino",
    discipline: "futbol",
    minAge: 41,
    maxAge: 45,
    origen: "FAFUV: Maxi 41 a 45 anos"
  },
  {
    key: "veteranos-super",
    label: "Super",
    etapa: "veteranos",
    gender: "masculino",
    discipline: "futbol",
    minAge: 46,
    maxAge: 50,
    origen: "FAFUV: Super 46 a 50 anos"
  },
  {
    key: "veteranos-master",
    label: "Master",
    etapa: "veteranos",
    gender: "masculino",
    discipline: "futbol",
    minAge: 51,
    maxAge: 55,
    origen: "FAFUV: Master 51 a 55 anos"
  },
  {
    key: "veteranos-historico",
    label: "Historicos",
    etapa: "veteranos",
    gender: "masculino",
    discipline: "futbol",
    minAge: 56,
    maxAge: null,
    origen: "FAFUV: Graduados, Expertos, Fundadores e Historicos, de 56 a 70 y mas",
    nota: "Sin piso de edad hacia arriba: es la unica banda abierta del catalogo, junto con la escuelita"
  },
  {
    key: "adaptado-b1",
    label: "Futbol para ciegos (B1)",
    etapa: "adaptado",
    gender: "mixto",
    discipline: "futbol",
    minAge: null,
    maxAge: null,
    origen: "FADeC: Futbol 5 para ciegos, categoria B1",
    nota: "El futbol adaptado NO se agrupa por edad: se agrupa por tipo de discapacidad y clase funcional"
  },
  {
    key: "adaptado-ft",
    label: "Futbol PC (FT1/FT2/FT3)",
    etapa: "adaptado",
    gender: "mixto",
    discipline: "futbol",
    minAge: null,
    maxAge: null,
    origen: "FADEPAC / IFCPF: Futbol 7 para paralisis cerebral, ACV y TEC, clases FT1, FT2 y FT3",
    nota: "Minimo 1 jugador FT1 y maximo 1 FT3 en cancha"
  },
  {
    key: "adaptado-t21",
    label: "Sindrome de Down (T21)",
    etapa: "adaptado",
    gender: "mixto",
    discipline: "futbol",
    minAge: null,
    maxAge: null,
    origen: "FADASD: futbol y futsal para personas con sindrome de Down"
  },
  {
    key: "adaptado-intelectual",
    label: "Discapacidad intelectual",
    etapa: "adaptado",
    gender: "mixto",
    discipline: "futbol",
    minAge: null,
    maxAge: null,
    origen: "FADDIM, con ramas masculina, femenina y sindrome de Down"
  },
  {
    key: "adaptado-powerchair",
    label: "Powerchair",
    etapa: "adaptado",
    gender: "mixto",
    discipline: "futbol",
    minAge: null,
    maxAge: null,
    origen: "Powerchair Argentina (FIPFA): Liga Nacional y categoria Desarrollo"
  }
];

// ---------------------------------------------------------------------------
// Las cuentas
// ---------------------------------------------------------------------------

/**
 * La temporada es el ano calendario. En Argentina se juega de marzo a diciembre, asi que la
 * temporada 2026 termina el 31/12/2026 y ese dia se computan las edades (es la regla de AFA).
 */
export function seasonYear(date: Date = new Date()): number {
  return date.getFullYear();
}

/** Los anos de nacimiento que caen en una banda de edad, para una temporada. */
export function bandForAges(
  season: number,
  minAge: number | null,
  maxAge: number | null
): YearBand | null {
  if (minAge === null && maxAge === null) return null;
  // El mas grande del grupo nacio antes: de ahi el piso. El mas chico, despues: de ahi el techo.
  const from = maxAge === null ? null : season - maxAge;
  const to = minAge === null ? null : season - minAge;
  return { from, to };
}

/** La banda de una entrada del catalogo, para una temporada. */
export function bandForEntry(entry: CategoryEntry, season: number = seasonYear()): YearBand | null {
  return bandForAges(season, entry.minAge, entry.maxAge);
}

/** "2013" · "2012-2014" · "hasta 2010" · "2013 en adelante" · "sin categoria por edad" */
export function bandLabel(band: YearBand | null): string {
  if (!band) return "sin categoria por edad";
  if (band.from !== null && band.to !== null) {
    return band.from === band.to ? String(band.from) : `${band.from}-${band.to}`;
  }
  if (band.to !== null) return `hasta ${band.to}`;
  return `${band.from} en adelante`;
}

/** La banda de un equipo, tal como quedo guardada. */
export function teamBand(team: TeamCategoryShape): YearBand | null {
  const from = team.birth_year_from ?? null;
  const to = team.birth_year_to ?? null;
  if (from === null && to === null) return null;
  return { from, to };
}

/**
 * LO QUE VE EL USUARIO: la banda primero, la etiqueta del club despues.
 *
 * Siempre en ese orden y siempre los dos. La banda es lo que hace que dos clubes de ligas distintas
 * se entiendan; la etiqueta es lo que cada club reconoce como propio. Mostrar solo "7ma" es
 * exactamente el error que este archivo existe para evitar: hay cuatro "4tas" con edades distintas.
 */
export function teamCategoryLabel(team: TeamCategoryShape, season: number = seasonYear()): string {
  const banda = bandLabel(teamBand(team));
  const local = (team.category_label ?? "").trim();
  const delCatalogo = entryForTeam(team, season)?.label ?? "";
  const nombre = local || delCatalogo;
  return nombre ? `${banda} · ${nombre}` : banda;
}

/** Las entradas del catalogo que existen para una etapa (para el selector de la pantalla). */
export function categoriesForEtapa(etapa: CategoryEtapa): CategoryEntry[] {
  return CATEGORY_CATALOG.filter((entry) => entry.etapa === etapa);
}

/** Una entrada por su clave. */
export function categoryByKey(key: string | null | undefined): CategoryEntry | null {
  if (!key) return null;
  return CATEGORY_CATALOG.find((entry) => entry.key === key) ?? null;
}

/**
 * La entrada del catalogo que corresponde a un equipo, si la banda coincide.
 *
 * Se compara por BANDA DE ANOS, no por etiqueta. La disciplina y el genero tienen que coincidir:
 * si no, la "4ta" de futsal de un club (16/17 anos) se confundiria con la "4ta" de futbol 11
 * (19/20 anos), que es el error clasico de este deporte.
 */
export function entryForTeam(
  team: TeamCategoryShape,
  season: number = seasonYear()
): CategoryEntry | null {
  const banda = teamBand(team);
  if (!banda) return null;
  const gender = (team.gender ?? "").trim();
  const discipline = (team.discipline ?? "").trim();
  return (
    CATEGORY_CATALOG.find((entry) => {
      if (gender && entry.gender !== gender) return false;
      if (discipline && entry.discipline !== discipline) return false;
      const suya = bandForEntry(entry, season);
      if (!suya) return false;
      return sameBand(suya, banda);
    }) ?? null
  );
}

/** Dos bandas son la misma cuando cubren exactamente los mismos anos. */
export function sameBand(a: YearBand, b: YearBand): boolean {
  return a.from === b.from && a.to === b.to;
}

/** Dos bandas se cruzan cuando comparten al menos un ano. */
export function bandsOverlap(a: YearBand, b: YearBand): boolean {
  const aFrom = a.from ?? 0;
  const aTo = a.to ?? 9999;
  const bFrom = b.from ?? 0;
  const bTo = b.to ?? 9999;
  return aFrom <= bTo && bFrom <= aTo;
}

/**
 * LA EXCEPCION DE UN ANO, DE VERDAD: dos bandas que se tocan.
 *
 * `bandsOverlap` solo acepta bandas que COMPARTEN un ano, y para el caso que esta funcion existe eso
 * no alcanza. En el masculino la banda es de un solo ano: el 2013 y el 2012 no comparten nada, asi que
 * con la regla estricta la excepcion de un ano no serviria justo donde se usa —la liga del interior
 * donde el club de 2012 completa el torneo de 2013 porque no hay con quien jugar—.
 *
 * Se resuelve ensanchando una banda un ano y preguntando si ahora se cruzan: 2013 se vuelve 2012-2014
 * y ahi si toca al 2012. Con dos anos de distancia ya no alcanza (2013 y 2011 no se tocan), que es
 * exactamente lo que dice el nombre.
 */
export function bandsSeTocan(a: YearBand, b: YearBand): boolean {
  if (bandsOverlap(a, b)) return true;
  const ensanchada: YearBand = {
    from: a.from === null ? null : a.from - 1,
    to: a.to === null ? null : a.to + 1
  };
  return bandsOverlap(ensanchada, b);
}

/**
 * LA OPERACION DE UNA FEDERACION: ¿estos dos equipos compiten en la misma categoria?
 *
 * Es lo que permite armar un torneo entre clubes cuyas ligas nombran distinto la misma categoria.
 * Compara genero, disciplina y BANDA (no etiqueta). Con `permitirExcepcionDeUnAno` acepta tambien la
 * banda VECINA —2013 con 2012—, que es la regla real de las ligas del interior para los clubes de
 * pueblo: en vez de una regla especial, se acepta que las bandas se toquen.
 *
 * El genero y la disciplina se piden iguales aunque haya excepcion, y eso no se negocia: la excepcion
 * es sobre la EDAD, nunca sobre el deporte. Perdonar la disciplina haria jugar al Sub 15 de futbol
 * contra el 5ta de futsal, y confundir la "4ta" de futsal (16/17) con la de futbol 11 (19/20) es
 * exactamente el error que este archivo existe para evitar.
 */
export function compitenEnLaMismaCategoria(
  a: TeamCategoryShape,
  b: TeamCategoryShape,
  season: number = seasonYear(),
  { permitirExcepcionDeUnAno = false }: { permitirExcepcionDeUnAno?: boolean } = {}
): boolean {
  const bandaA = teamBand(a);
  const bandaB = teamBand(b);
  if (!bandaA || !bandaB) return false;

  const generoA = (a.gender ?? "").trim();
  const generoB = (b.gender ?? "").trim();
  if (generoA && generoB && generoA !== generoB) return false;

  const disciplinaA = (a.discipline ?? "").trim();
  const disciplinaB = (b.discipline ?? "").trim();
  if (disciplinaA && disciplinaB && disciplinaA !== disciplinaB) return false;

  return permitirExcepcionDeUnAno ? bandsSeTocan(bandaA, bandaB) : sameBand(bandaA, bandaB);
}

/**
 * Cuantos anos abarca la banda. Un ano = categoria por ano (lo habitual en masculino);
 * tres anos = banda del femenino, que agrupa Sub 12, Sub 14, Sub 16 y Sub 19.
 */
export function bandWidth(band: YearBand | null): number | null {
  if (!band || band.from === null || band.to === null) return null;
  return band.to - band.from + 1;
}
