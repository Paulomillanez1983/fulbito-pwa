/*
 * Import RELATIVO a proposito, con la extension: este archivo tiene que poder leerse con `node --test`
 * (`npm run test:logic`) sin que nadie resuelva los alias `@/...` del proyecto. Es la misma razon por la
 * que `lib/player-card-data.ts` importa asi su vecino.
 */
import { esPendiente, fechaDelPartido, type PartidoConEstado } from "./estado-de-partido.ts";

/**
 * LA AGENDA DEL INICIO: LO QUE VIENE, Y UN ANTERIOR PARA PODER VOLVER.
 *
 * EL REPORTE DEL DUEÑO, 07/10/2026, mirando su telefono:
 *
 *     "En la pantalla de inicio, donde dice 'Tu agenda'... siempre el partido mas proximo al dia de la
 *      fecha va a aparecer. Ahora dice un torneo... hay del dia lunes cinco de octubre y hoy es siete de
 *      octubre: ya no deberia estar este partido, deberia estar el proximo partido. Y si el proximo es el
 *      sabado que viene y hoy me invitan a un amistoso, el que se ve primero es el amistoso. Siempre
 *      manejamos por fecha."
 *
 * POR QUE NO ALCANZABA CON `proximoPartido`
 *
 * `proximoPartido` (en `lib/estado-de-partido.ts`) elige el primero entre los que "todavia hay que
 * jugar", y su regla para el pasado es la gracia de DOS DIAS: un partido sin resultado, cuya fecha paso
 * hace menos de dos dias, sigue contando como pendiente. Tiene sentido para el fixture -un resultado se
 * carga a mano, y a las dos horas de la hora prevista nadie cerro nada todavia- pero no para esta
 * pantalla: el dueño abrio la app el miercoles 7 y lo primero que vio fue un partido del lunes 5.
 *
 * Entonces aca la frontera es otra, y es la que el dueño nombro: EL DIA DE HOY. Lo que viene es lo de
 * hoy en adelante; lo de antes de hoy ya paso, aunque su resultado todavia no este cargado. Ese partido
 * no se esconde: baja al lugar del anterior, que es justo el que alguien tiene que ir a completar.
 *
 * Y UNA SOLA COSA MAS: aca entran tambien los amistosos. `proximoPartido` mira `data.matches`, que son
 * los partidos de torneo; el amistoso de un equipo propio vive en otra lista. Si hoy te invitan a jugar
 * el sabado, ese amistoso tiene que encabezar la agenda, y eso solo pasa si las dos listas se ordenan
 * juntas por fecha.
 */

/**
 * Cuantos partidos que vienen entran en la tira.
 *
 * Seis es el limite de los puntitos que se pueden leer de un vistazo en un telefono. El resto no se
 * pierde: esta entero en la pantalla Partidos, que es la que existe para eso.
 */
export const AGENDA_PROXIMOS_MAXIMOS = 6;

/** Cuantos anteriores viajan en la tira. Uno: el de la vuelta atras. */
export const AGENDA_ANTERIORES_MAXIMOS = 1;

/** La medianoche de hoy, en la hora del aparato. */
export function inicioDelDia(ahora: number) {
  const fecha = new Date(ahora);
  fecha.setHours(0, 0, 0, 0);
  return fecha.getTime();
}

export type AgendaDelInicio<T> = {
  /** El de atras, para poder volver. Nunca mas de uno. */
  anteriores: T[];
  /** Los que vienen, del mas cercano al mas lejano. */
  proximos: T[];
};

/**
 * La agenda partida en dos, con el corte en el dia de hoy.
 *
 * Un partido va a "lo que viene" cuando todavia hay que jugarlo Y su fecha es hoy o despues. Un partido
 * sin fecha no puede ubicarse en el tiempo: se lo trata como pendiente y va adelante, porque esconderlo
 * seria peor que mostrarlo de mas.
 *
 * Lo que no entra en "lo que viene" cae en "anteriores", y de ahi se guarda el mas cercano: si el
 * resultado quedo sin cargar, esta a un desliz de distancia.
 */
export function agendaDelInicio<T extends PartidoConEstado>(partidos: T[], ahora: number): AgendaDelInicio<T> {
  const arranqueDeHoy = inicioDelDia(ahora);

  const proximos = partidos
    .filter((partido) => esPendiente(partido, ahora))
    .filter((partido) => !partido.scheduled_at || new Date(partido.scheduled_at).getTime() >= arranqueDeHoy)
    .sort((a, b) => fechaDelPartido(a) - fechaDelPartido(b))
    .slice(0, AGENDA_PROXIMOS_MAXIMOS);

  const yaEnLaTira = new Set(proximos);
  const anteriores = partidos
    .filter((partido) => !yaEnLaTira.has(partido))
    .sort((a, b) => fechaDelPartido(b) - fechaDelPartido(a))
    .slice(0, AGENDA_ANTERIORES_MAXIMOS);

  return { anteriores, proximos };
}

/**
 * TODOS los anteriores, del mas nuevo al mas viejo, para el desplegable.
 *
 * POR QUE ADEMAS DE `anteriores`. La tira guarda uno solo -la vuelta atras-, pero el organizador que
 * quedo con tres resultados sin cargar necesita verlos todos, y no puede depender de deslizar a ciegas.
 * Es la misma lista, sin el recorte.
 */
export function anterioresDelInicio<T extends PartidoConEstado>(partidos: T[], ahora: number) {
  const { proximos } = agendaDelInicio(partidos, ahora);
  const yaEnLaTira = new Set(proximos);
  return partidos.filter((partido) => !yaEnLaTira.has(partido)).sort((a, b) => fechaDelPartido(b) - fechaDelPartido(a));
}

/** La posicion en la que arranca la tira: el primer partido que viene, y si no hay, el anterior. */
export function posicionInicialDeLaAgenda(agenda: AgendaDelInicio<unknown>) {
  return agenda.proximos.length ? agenda.anteriores.length : 0;
}
