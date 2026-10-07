import { estadoVisibleDe, type PartidoConEstado } from "./estado-de-partido.ts";

/**
 * EL FIXTURE, AGRUPADO POR FECHA, Y CADA PARTIDO EN UNA LINEA.
 *
 * ---------------------------------------------------------------------------
 * EL PROBLEMA QUE RESUELVE
 * ---------------------------------------------------------------------------
 *
 * El dueño, el 07/10/2026, sobre la pantalla de Partidos: "despues tenes el fixture del torneo, un
 * partido bajo el otro. Eso tenemos que mejorarlo".
 *
 * MEDIDO EN EL TELEFONO, sobre el deploy anterior: el bloque del fixture medía 1.228 px -el mas grande
 * de la pantalla, mas que la ficha entera-. Cada partido se dibujaba con la tarjeta completa de 175 px
 * -escudo, nombre, ronda, cancha, fecha, estado-, y como todas las tarjetas de una fecha repiten la
 * MISMA fecha y la MISMA ronda, ese dato se gastaba siete veces para decir una sola cosa.
 *
 * ---------------------------------------------------------------------------
 * LA IDEA
 * ---------------------------------------------------------------------------
 *
 * Si los partidos van agrupados por fecha, la fecha y la ronda suben al encabezado del grupo y dejan de
 * repetirse en cada linea. Lo que queda por partido es lo que cambia: la hora, los dos equipos, el
 * estado y el marcador. Eso entra en UNA linea, y la linea se lee de un vistazo.
 *
 * ---------------------------------------------------------------------------
 * POR QUE ES UN ARCHIVO DE `lib` Y NO UN COMPONENTE
 * ---------------------------------------------------------------------------
 *
 * Es una cuenta, no un dibujo: no usa ganchos ni JSX. Viviendo aca se prueba sin navegador, sin base y
 * sin montar nada -como `agenda-del-inicio`-, que es la unica forma de fijar las reglas de orden y de
 * agrupacion de verdad. El dibujo de la fila esta en `components/torneo/fixture-por-fecha.tsx`.
 *
 * LAS IMPORTACIONES SON RELATIVAS Y CON `.ts` A PROPOSITO: es lo que hace que las pruebas de `logic`
 * puedan cargar este archivo. Ver la nota de `scripts/revisar-tests-crlf.mjs` sobre el mismo tema.
 */

/** Lo minimo que necesita un partido para agruparse y para mostrar su hora. */
export type PartidoParaAgrupar = {
  round_name?: string | null;
  match_order?: number | null;
  scheduled_at?: string | null;
};

/**
 * La porcion argentina de una fecha, sin depender de la zona del telefono.
 *
 * Es el mismo calculo que usaba `formatDate` en `piezas-partido` -que ahora lo llama a este-, y el
 * motivo esta escrito alla: el telefono puede estar en cualquier zona, y la hora del partido es la de
 * la cancha, no la del que mira.
 */
function partesArgentinas(valor: string) {
  const utc = new Date(new Date(valor).getTime() - 3 * 60 * 60 * 1000);
  if (Number.isNaN(utc.getTime())) return null;
  const dias = ["dom", "lun", "mar", "mie", "jue", "vie", "sab"];
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return {
    dia: `${dias[utc.getUTCDay()]}, ${String(utc.getUTCDate()).padStart(2, "0")} ${meses[utc.getUTCMonth()]}`,
    hora: `${String(utc.getUTCHours()).padStart(2, "0")}:${String(utc.getUTCMinutes()).padStart(2, "0")}`
  };
}

/** El dia, sin la hora: "sab, 10 oct". Es lo que encabeza el grupo. */
export function diaDelPartido(valor: string | null | undefined) {
  if (!valor) return null;
  return partesArgentinas(valor)?.dia ?? null;
}

/** La hora: "18:00". Es lo unico de la fecha que queda en la linea, porque el dia ya esta arriba. */
export function horaDelPartido(valor: string | null | undefined) {
  if (!valor) return null;
  return partesArgentinas(valor)?.hora ?? null;
}

/** La fecha completa, como la mostraban las tarjetas: "sab, 10 oct, 18:00". */
export function fechaDelPartidoTexto(valor: string | null) {
  if (!valor) return "A confirmar";
  const partes = partesArgentinas(valor);
  if (!partes) return "A confirmar";
  return `${partes.dia}, ${partes.hora}`;
}

/* --------------------------------------------------------------------------- */
/* La ronda                                                                     */
/* --------------------------------------------------------------------------- */

export function matchRoundNumber(match: Pick<PartidoParaAgrupar, "round_name" | "match_order">) {
  const roundMatch = String(match.round_name || "").match(/fecha\s+(\d+)/i);
  if (roundMatch) return Number(roundMatch[1]);
  return null;
}

export function matchRoundLabel(match: Pick<PartidoParaAgrupar, "round_name" | "match_order">) {
  const round = matchRoundNumber(match);
  return round ? `Fecha ${round}` : match.round_name || "Fecha";
}

/* --------------------------------------------------------------------------- */
/* El agrupado                                                                  */
/* --------------------------------------------------------------------------- */

export type GrupoDeFixture<T> = {
  /** La clave con la que React identifica al grupo. Es la etiqueta de la ronda. */
  clave: string;
  /** "Fecha 2", "Cuartos 4", "Semifinales", "Final 1". */
  etiqueta: string;
  /** El dia del grupo, para el encabezado: "sab, 10 oct". */
  dia: string | null;
  partidos: T[];
};

/**
 * Agrupa conservando el orden en el que vienen.
 *
 * Los partidos llegan ordenados por fecha, asi que los grupos salen en orden cronologico y, adentro de
 * cada uno, tambien. NO SE ORDENA ACA: ordenar seria una segunda regla de orden que podria decir algo
 * distinto de la que ya eligio la pantalla. El que llama decide el orden; aca solo se junta lo que es
 * de la misma fecha.
 *
 * La clave del grupo es la ETIQUETA de la ronda, no el `round_name` crudo: de eso se encarga
 * `matchRoundLabel`, que es la misma funcion que usan las tarjetas. Si se usara el crudo, "fecha 2" y
 * "Fecha 2" serian dos grupos distintos y la pantalla mostraria la misma fecha dos veces.
 */
export function agruparFixturePorFecha<T extends PartidoParaAgrupar>(partidos: T[]): GrupoDeFixture<T>[] {
  const grupos: GrupoDeFixture<T>[] = [];
  const porClave = new Map<string, GrupoDeFixture<T>>();
  for (const partido of partidos) {
    const etiqueta = matchRoundLabel(partido);
    let grupo = porClave.get(etiqueta);
    if (!grupo) {
      grupo = { clave: etiqueta, etiqueta, dia: diaDelPartido(partido.scheduled_at), partidos: [] };
      porClave.set(etiqueta, grupo);
      grupos.push(grupo);
    }
    grupo.partidos.push(partido);
  }
  return grupos;
}

/* --------------------------------------------------------------------------- */
/* La etiqueta de estado                                                        */
/* --------------------------------------------------------------------------- */

export type EtiquetaDePartido = {
  /** "En vivo", "Replay", "Final", "Programado", "Sin resultado", "Por jugar". */
  texto: string;
  /** La clase que le da el color: is-live, has-replay, is-scheduled, is-overdue, o vacia. */
  clase: string;
  /** Lo que va en el medio de la fila: "3 - 0", "S/R" o "VS". */
  marcador: string;
};

/**
 * El estado y el marcador de un partido, con la MISMA precedencia que las tarjetas.
 *
 * LAS REGLAS SON LAS DE LAS TARJETAS A PROPOSITO. `MatchTile` decide asi: en vivo gana a todo, despues
 * replay, despues final, despues programado, despues sin resultado, y si no "Por jugar" -y el marcador
 * cae al cero cuando el partido esta cerrado, porque un lado vacio en la base es un cero, no una duda
 * (eso se midio el 06/10/2026: un amistoso terminado decia "3 - null")-.
 *
 * POR QUE ESTA ESCRITO DE NUEVO ACA Y NO SE IMPORTA DE LA TARJETA: la tarjeta es `.tsx` y esto tiene que
 * poder probarse sin navegador, y ademas las pruebas de `agenda-separada` fijan esas mismas lineas
 * adentro de `tarjetas-de-partido.tsx`, asi que moverlas romperia lo que custodian. Lo que garantiza
 * que las dos no se separen es la prueba de `lib/fixture-por-fecha`: fija la precedencia, y la de
 * `agenda-separada` fija la de las tarjetas. Si alguien cambia una, la otra queda en rojo.
 *
 * `replayDisponible` lo calcula el componente, porque saber si hay replay depende de la direccion del
 * video (`getLiveEventWatchUrl`), que es de `lib/streaming`.
 */
export function etiquetaDePartido(
  match: PartidoConEstado,
  liveEvent: { lifecycle_status?: string | null } | null | undefined,
  opciones: { ahora: number | null; replayDisponible?: boolean }
): EtiquetaDePartido {
  const isLive = liveEvent?.lifecycle_status === "live" || liveEvent?.lifecycle_status === "testing";
  const isScheduledLive = liveEvent?.lifecycle_status === "scheduled" || liveEvent?.lifecycle_status === "ready";
  const isFinal = match.status === "final";
  const sinResultado = opciones.ahora !== null && estadoVisibleDe(match, opciones.ahora) === "sin-resultado";
  const texto = isLive ? "En vivo" : opciones.replayDisponible ? "Replay" : isFinal ? "Final" : isScheduledLive ? "Programado" : sinResultado ? "Sin resultado" : "Por jugar";
  const clase = isLive ? "is-live" : opciones.replayDisponible ? "has-replay" : isScheduledLive ? "is-scheduled" : sinResultado ? "is-overdue" : "";
  const marcador = isFinal ? `${match.home_score ?? 0} - ${match.away_score ?? 0}` : sinResultado ? "S/R" : "VS";
  return { texto, clase, marcador };
}
