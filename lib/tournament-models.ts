/*
 * LOS MODELOS DE TORNEO CON NOMBRE.
 *
 * POR QUE EXISTE ESTE ARCHIVO
 *
 * Fulbito Arena es para profes, colegios, escuelas y federaciones. Un profe NO es director de torneo:
 * si le pedimos que elija formato, cantidad de equipos, zonas, cuantos clasifican y desempates, la
 * mayoria va a elegir cualquier cosa, o no va a crear nada.
 *
 * La solucion no es prohibirle opciones (un torneo de 5 colegios es legitimo, y el futbol escolar
 * real existe con 5 equipos). La solucion es **ofrecerle el formato ya armado**: elige un modelo con
 * nombre, que se llama como se llama en el futbol de verdad, y el sistema configura todo.
 *
 * Esto es DATOS, no codigo. La regla del proyecto es configurar datos en vez de escribir variantes:
 * agregar un modelo es una entrada mas en esta lista, no una funcion nueva.
 *
 * LOS MODELOS SE APOYAN EN FORMATOS QUE YA EXISTEN Y YA ESTAN PROBADOS. `tests/logic/draw-sweep.test.ts`
 * recorre los 16 tamanos y `tests/logic/tournament-models.test.ts` verifica que ningun modelo prometa
 * algo que el motor no sepa hacer. Si un modelo no se puede cumplir todavia, va a `MODELOS_EN_CAMINO`
 * y NO se le ofrece al usuario.
 */

import type { TournamentFormat } from "./types.ts";

/**
 * El orden en que se desempatan dos equipos con los mismos puntos.
 *
 * Ojo con esto: el orden por defecto del motor YA es el del reglamento argentino (diferencia de gol,
 * goles a favor, resultado entre si, fair play). Lo verifique contra el Art. 10 y coincide. Asi que
 * "afa" y "generico" son iguales a proposito: no hay que inventar una variante donde el sistema ya
 * hace lo correcto.
 *
 * CONMEBOL 2026 es distinto y por eso tiene su propio preset: pone el ENFRENTAMIENTO DIRECTO primero,
 * antes de la diferencia de gol. Ese orden ya se puede configurar, lo que faltaba era tenerlo armado.
 */
export type DesempatesDeModelo = readonly string[];

export const DESEMPATES_GENERICO: DesempatesDeModelo = [
  "points",
  "goalDiff",
  "goalsFor",
  "headToHead",
  "fairPlay",
  "name"
];

export const DESEMPATES_AFA: DesempatesDeModelo = DESEMPATES_GENERICO;

export const DESEMPATES_CONMEBOL: DesempatesDeModelo = [
  "points",
  "headToHead",
  "goalDiff",
  "goalsFor",
  "fairPlay",
  "name"
];

export type ModeloDeTorneo = {
  id: string;
  /** Como se llama en el futbol de verdad. Es lo primero que lee el profe. */
  nombre: string;
  /** Para quien es. Una linea, sin jerga. */
  paraQuien: string;
  /** Que pasa cuando lo elige, en castellano llano. */
  descripcion: string;
  /** De que competencia real sale el formato. Sirve para que se entienda y para ganar confianza. */
  espejoDe: string;
  formato: TournamentFormat;
  /** Los tamanos que este modelo acepta. */
  tamanos: readonly number[];
  /** Cuantos equipos hay que tener como minimo para que la app deje SORTEAR. */
  pisoParaCrear: number;
  /** Cuantos equipos hay que tener como minimo para que su campeon VALGA y pueda escalar. */
  pisoParaCalificar: number;
  desempates: DesempatesDeModelo;
};

/*
 * EL PISO PARA CALIFICAR NO ES UN MINIMO OFICIAL, PORQUE NO EXISTE.
 *
 * Lo busque: ni FIFA, ni CONMEBOL, ni AFA fijan un minimo de equipos para que una competencia sea
 * valida. El unico minimo "duro" que existe es de JUGADORES (7 en futbol 11, 5 o 3 en futsal). El
 * unico precedente real de minimo de clubes que encontre es el Art. 6 del reglamento de la AFLP de
 * Bolivia: 8 clubes.
 *
 * Entonces estos numeros son DECISION DE PRODUCTO, no medicion, y hay que decirlo: estan puestos con
 * criterio y hay que ajustarlos con los primeros torneos escolares reales que se jueguen. Lo que si
 * cambia respecto de antes es DONDE se aplican: el piso de creacion es bajo (para no dejar a nadie
 * afuera) y el piso de calificacion es mas alto (para que un campeon signifique algo).
 *
 * Crear 4 / calificar 6 es la regla general. El torneo chico se puede jugar; lo que no puede es
 * mandar un campeon a competir contra el campeon de otro lado.
 */

export const MODELOS_DE_TORNEO: readonly ModeloDeTorneo[] = [
  {
    id: "copa_de_un_dia",
    nombre: "Copa de un dia",
    paraQuien: "Un colegio o un profe que junta a varios cursos o colegios para jugar en una jornada.",
    descripcion:
      "Eliminacion directa: el que pierde queda afuera. Se juega en un dia o dos, y si un partido termina empatado se define por penales.",
    espejoDe: "Copa Argentina (formato de eliminacion directa)",
    formato: "knockout",
    tamanos: [4, 8, 16],
    pisoParaCrear: 4,
    pisoParaCalificar: 6,
    desempates: DESEMPATES_AFA
  },
  {
    id: "copa_con_zonas",
    nombre: "Copa con zonas",
    paraQuien: "Una federacion, una liga o un grupo de colegios que quiere una fase larga antes de la llave.",
    descripcion:
      "Primero una fase de zonas todos contra todos, y los mejores de cada zona pasan a la eliminacion directa. Es el formato del Mundial y de la Libertadores.",
    espejoDe: "Copa del Mundo y Copa Libertadores (fase de grupos + eliminacion)",
    formato: "world_cup",
    tamanos: [8, 12, 16, 24, 32],
    pisoParaCrear: 8,
    pisoParaCalificar: 8,
    desempates: DESEMPATES_CONMEBOL
  },
  {
    id: "liga_corta",
    nombre: "Liga corta",
    paraQuien: "Un barrio o un grupo de colegios que se conocen todos y quieren una tabla sola.",
    descripcion:
      "Todos contra todos, una sola vez. Como maximo 8 equipos, para que se juegue en pocas fechas y la tabla diga algo.",
    espejoDe: "Liga del interior, rueda corta",
    formato: "league",
    tamanos: [4, 5, 6, 7, 8],
    pisoParaCrear: 4,
    pisoParaCalificar: 6,
    desempates: DESEMPATES_AFA
  },
  {
    id: "liga_larga",
    nombre: "Liga larga",
    paraQuien: "Una liga con muchos equipos que juega durante varios meses.",
    descripcion:
      "Todos contra todos, todos contra todos los rivales. Ojo: con 20 equipos son 19 fechas y 190 partidos. Si son muchos equipos y pocas fechas, conviene una copa con zonas.",
    espejoDe: "Liga Profesional Argentina (todos contra todos)",
    formato: "league",
    tamanos: [9, 10, 12, 16, 20, 24, 32],
    pisoParaCrear: 9,
    pisoParaCalificar: 9,
    desempates: DESEMPATES_AFA
  }
];

/**
 * LOS FORMATOS QUE FALTAN PARA PODER HABLARLE AL FUTBOL DEL INTERIOR.
 *
 * No se le ofrecen al usuario: no se puede prometer un formato que el motor no sabe jugar. Estan aca
 * para que la deuda quede escrita en el codigo y no en un documento que nadie lee.
 */
export const MODELOS_EN_CAMINO: readonly { id: string; nombre: string; falta: string }[] = [
  {
    id: "liga_por_zonas",
    nombre: "Liga con zonas y playoffs",
    falta:
      "El motor no sabe una liga con zonas: `league` es siempre una tabla sola. Es el formato de la liga argentina (zonas por semestre + playoffs) y el de las ligas del interior con muchos equipos."
  },
  {
    id: "copa_de_64",
    nombre: "Copa de 64 equipos",
    falta:
      "La eliminacion directa llega hasta 32. Falta habilitar 64 y su nombre de ronda, que hoy cae en '64 equipos' en vez de '32avos'."
  },
  {
    id: "federal_regional",
    nombre: "Federal regional por cercania",
    falta:
      "Las zonas existen pero se arman por sorteo, nunca por cercania. Para el Federal A y el Regional Amateur las zonas son geograficas."
  },
  {
    id: "copa_con_zonas_y_plata",
    nombre: "Copa con zonas y Copa de Plata",
    falta:
      "El motor sabe UNA sola llave por copa, y el campeonato del interior juega DOS con el mismo " +
      "fixture: los dos primeros de cada zona van a la Copa de Oro y los dos ultimos a la Copa de " +
      "Plata, asi que ningun equipo se vuelve a casa despues de la fase de zonas. Falta que la " +
      "eliminacion se pueda armar DOS veces sobre la misma tabla de zonas (los 1.os y 2.os a una " +
      "llave, los 3.os y 4.os a la otra) y que cada partido sepa a que copa pertenece. Sale del " +
      "Campeonato Provincial de Selecciones de la Federacion Cordobesa de Futbol, que se juega asi: " +
      "16 selecciones, cuatro zonas de cuatro, cuartos el viernes, semifinales el sabado y las dos " +
      "finales el domingo. Hoy la Plata se puede anotar a mano en las notas del torneo, pero no es " +
      "una estructura que el motor entienda."
  }
];

/** Los nombres de ronda que usa el futbol argentino, para no inventar vocabulario. */
export const NOMBRES_DE_RONDA_OFICIALES = ["32avos", "16avos", "Octavos", "Cuartos", "Semifinal", "Final"] as const;

/**
 * Con cuantos equipos arranca la sugerencia cuando alguien elige este modelo.
 *
 * El ancla es 8: es el torneo mas chico que ya tiene una fase de grupos de verdad, y es el tamano que
 * un colegio reconoce como "un torneo". Si el modelo no acepta 8, se usa el mas chico que tenga.
 * Es una sugerencia, no un limite: el organizador cambia la cantidad despues.
 */
export function tamanoInicial(modelo: ModeloDeTorneo): number {
  const conOcho = modelo.tamanos.find((tamano) => tamano >= 8);
  return conOcho ?? modelo.tamanos[modelo.tamanos.length - 1];
}

/**
 * QUE LE PASA AL QUE ORGANIZA SI ELIGE ESTE MODELO, EN NUMEROS.
 *
 * POR QUE EXISTE, Y POR QUE NO ALCANZABA CON `paraQuien`.
 *
 * Hasta el 08/10/2026 la pantalla del alta mostraba, en cada opcion, el campo `paraQuien` de arriba:
 * "Un colegio o un profe que junta a varios cursos o colegios", "Un barrio o un grupo de colegios que se
 * conocen todos". El dueño lo miro y dijo lo que era: "es muy generica". Y tenia razon por una razon
 * concreta: ESA FRASE NO AYUDA A ELEGIR, PORQUE EL USUARIO NO SE RECONOCE EN UNA CATEGORIA.
 *
 * Nadie piensa "soy un barrio o un grupo de colegios". Lo que alguien sabe es lo que QUIERE: jugar un
 * domingo y volver a casa con un campeon, o jugar todos los sabados hasta noviembre. Y eso no lo dice
 * quien juega: lo dice CUANTO DURA Y QUE PASA CUANDO PERDES.
 *
 * De ahi sale esta funcion: traduce el modelo a las tres cosas que un organizador si puede comparar
 * -cuantas fechas, cuantos partidos, y que le pasa al que pierde- y les da una forma, para que se puedan
 * DIBUJAR. La forma es la parte que hace que no haya que leer: una llave, unas zonas y una tabla se
 * distinguen de un vistazo, y cuatro renglones de texto iguales no.
 *
 * Es que el patron de las herramientas que resuelven esto bien -los generadores de torneos, y las guias
 * de formato de Toornament-: no describen al publico, muestran la forma de la competencia y lo que
 * produce. Un organizador elige "8 equipos, 7 partidos, se juega en un dia"; con eso decide.
 *
 * LOS NUMEROS SON CALCULABLES, NO ESTIMADOS: son los del formato puro. Eliminacion directa de N equipos
 * son N-1 partidos; una rueda de todos contra todos son N-1 fechas y N(N-1)/2 partidos. La copa con
 * zonas tiene dos fases y por eso NO se promete un numero total de fechas: se dice la fase de zonas, que
 * es la unica que se puede afirmar sin inventar como quedan armadas las llaves.
 */
export type ConsecuenciaDelModelo = {
  /** La forma, para dibujarla: llave, zonas o tabla. */
  forma: "eliminacion" | "zonas" | "tabla";
  /** La linea que se muestra, ya armada. */
  resumen: string;
  /** Cuantas fechas, cuando el formato lo permite afirmar. `null` en la copa con zonas, que tiene dos fases. */
  fechas: number | null;
};

export function consecuenciaDelModelo(modelo: ModeloDeTorneo, equipos: number): ConsecuenciaDelModelo {
  if (modelo.formato === "knockout") {
    /*
     * Eliminacion directa: N equipos, N-1 partidos, y la cantidad de rondas que hace falta para que
     * quede uno. Todo en una jornada, que es lo que la define. El que pierde, no juega mas.
     */
    const partidos = Math.max(equipos - 1, 0);
    return {
      forma: "eliminacion",
      fechas: 1,
      resumen: `1 jornada · ${partidos} partidos · el que pierde queda afuera`
    };
  }
  if (modelo.formato === "world_cup") {
    /*
     * Dos fases. Se afirma lo que se sabe de la primera -zonas de 4, todos contra todos- y se dice que
     * despues viene la eliminacion, sin inventar cuantos clasifican: eso depende del motor y de la
     * cantidad de zonas.
     */
    const zonas = Math.max(Math.floor(equipos / 4), 2);
    const fechasDeZonas = 3;
    const partidosDeZonas = zonas * 6;
    return {
      forma: "zonas",
      fechas: null,
      resumen: `${zonas} zonas de 4 · ${fechasDeZonas} fechas · ${partidosDeZonas} partidos · y despues, eliminacion directa`
    };
  }
  const fechas = Math.max(equipos - 1, 0);
  const partidos = (equipos * (equipos - 1)) / 2;
  return {
    forma: "tabla",
    fechas,
    resumen: `${fechas} fechas · ${partidos} partidos · todos contra todos`
  };
}

/**
 * COMO SE LLAMA ESA COMPETENCIA EN EL FUTBOL DE VERDAD.
 *
 * `espejoDe` trae la aclaracion entre parentesis -"Copa Argentina (formato de eliminacion directa)"- y en
 * la pantalla la aclaracion sobra: el nombre alcanza, y es el nombre lo que da confianza, porque el
 * organizador ya sabe que es la Copa Argentina. Se corta en el primer parentesis.
 */
export function espejoEnCorto(modelo: ModeloDeTorneo): string {
  return modelo.espejoDe.split("(")[0].trim();
}

/**
 * LA PRIMERA FRASE DE `descripcion`: que pasa, sin el detalle.
 *
 * Las descripciones estan escritas en dos frases -que pasa, y el detalle que lo explica-, y en una lista
 * de cuatro opciones la segunda se lee de corrido y hace que las cuatro parezcan el mismo parrafo. La
 * primera frase es la que decide.
 */
export function quePasaEnCorto(modelo: ModeloDeTorneo): string {
  const corte = modelo.descripcion.split(". ");
  return `${corte[0].replace(/\.$/, "")}.`;
}

/** El modelo mas chico que acepta este formato con esta cantidad de equipos, o `null`. */
export function modeloParaFormato(formato: TournamentFormat, equipos: number): ModeloDeTorneo | null {
  return (
    MODELOS_DE_TORNEO.find((modelo) => modelo.formato === formato && modelo.tamanos.includes(equipos)) ?? null
  );
}

/** Si el campeon de un torneo de este tamano merece escalar a una competencia entre campeones. */
export function elCampeonVale(modelo: ModeloDeTorneo, equipos: number): boolean {
  return equipos >= modelo.pisoParaCalificar;
}

/**
 * EL FORMATO, EN PALABRAS, CUANDO NO QUEDO GUARDADO EL MODELO CON NOMBRE.
 *
 * Estaba escrita adentro del panel del club (`app/club/page.tsx`) y el panel de la federacion
 * necesita exactamente lo mismo: los torneos viejos —los que se crearon antes de que existiera
 * `model_key`— no tienen modelo, y sin esto la lista diria "Torneo" en vez de decir que formato
 * tiene. Vive aca, con el resto del vocabulario de torneos, en vez de en dos pantallas.
 */
export function formatoEnPalabras(formato: string | null): string {
  if (formato === "world_cup") return "Copa con zonas";
  if (formato === "knockout") return "Copa de un dia";
  if (formato === "league") return "Liga";
  return "Torneo";
}

/** Todos los modelos que aceptan una cantidad de equipos, sin importar el formato. */
export function modelosQueAceptan(equipos: number): ModeloDeTorneo[] {
  return MODELOS_DE_TORNEO.filter((modelo) => modelo.tamanos.includes(equipos));
}

/**
 * LOS TAMANOS QUE UN FORMATO ACEPTA, SEGUN LOS MODELOS.
 *
 * POR QUE EXISTE ESTA FUNCION Y NO UNA LISTA EN LA RUTA
 *
 * Porque habia una lista escrita a mano en la ruta de creacion
 * (`normalizeMaxTeams`) y OTRA en el cliente, y las dos se habian separado de los modelos:
 *
 *   - `copa_con_zonas` declara 8, 12, 16, 24 y 32. La pantalla ofrecia 12 y 24 (con el porque escrito:
 *     24 = 6 zonas de 4 con los mejores terceros, "Mundial de 1986 a 1994, y ya esta implementado").
 *     La ruta aceptaba solo 8, 16 y 32. Resultado: elegir "Copa con zonas - 12 equipos" devolvia
 *     "Elegi una cantidad de equipos compatible con el formato", y el motor SI sabia jugarlo.
 *   - Del otro lado, para `league` la ruta aceptaba cualquier entero de 4 a 32, incluidos 11, 13 o 15,
 *     que no son tamanos de ningun modelo.
 *
 * Con los modelos como unica fuente, la regla pasa a ser exactamente lo que el motor promete: ni un
 * tamano de menos (que rompia copas reales) ni uno de mas (que ofrecia torneos sin estructura).
 */
export function tamanosValidos(formato: TournamentFormat): number[] {
  const tamanos = new Set<number>();
  for (const modelo of MODELOS_DE_TORNEO) {
    if (modelo.formato !== formato) continue;
    for (const tamano of modelo.tamanos) tamanos.add(tamano);
  }
  return [...tamanos].sort((a, b) => a - b);
}
