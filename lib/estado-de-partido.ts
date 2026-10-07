/**
 * EL ESTADO DE UN PARTIDO, DEDUCIDO CON LA FECHA A LA VISTA.
 *
 * POR QUE EXISTE ESTE ARCHIVO
 *
 * Hasta el 06/10/2026 el estado de un partido se deducia SOLO de su `status` y de si tenia marcador:
 *
 *     if (status === "final") return "final";
 *     return hayMarcador ? "en-juego" : "programado";
 *
 * Nunca se miraba la fecha. La consecuencia se vio en produccion: un partido de torneo del
 * 29 de septiembre, que nunca se jugo, seguia diciendo "programado" el 6 de octubre -con el marcador
 * en "vs"- y aparecia en el bloque "Tu agenda / Lo que viene" de la home, arriba de todo.
 *
 * Y no era un problema de un solo lugar. El mismo criterio estaba escrito a mano en el fixture del
 * torneo, en la tabla de la liga y en la placa que se comparte: cuatro copias de la misma regla
 * incompleta. Ahora hay UNA, y vive aca.
 *
 * LA REGLA
 *
 * Un partido sin resultado, cuya fecha paso hace mas de dos dias, NO esta "programado": NO SE JUGÓ
 * (o nadie cargó el resultado). Dos dias es la misma gracia que el proyecto ya usaba para los
 * amistosos (`friendlyIsExpired`, en components/arena-experience.tsx), asi que no es un numero nuevo:
 * es el que ya regia en la mitad de la aplicacion.
 *
 * POR QUE DOS DIAS Y NO "APENAS PASA LA HORA"
 *
 * Porque un partido se puede jugar tarde, y el resultado se carga despues, a mano, desde el telefono
 * del organizador. Declararlo "no jugado" a los diez minutos de la hora prevista seria peor que el
 * problema original: le diria al organizador que su partido no existe justo cuando lo esta jugando.
 *
 * LOS ESTADOS QUE YA ESTABAN EN EL MODELO Y NO SE USABAN
 *
 * `lib/types.ts` declara `postponed` y `cancelled` desde el principio, y el esquema los acepta. Pero
 * NADIE los escribia (se busco en todo el proyecto) y la pantalla los mostraba como "programado". Aca
 * se los empieza a leer: si algun dia se pueden marcar, ya se ven bien.
 */

/** Cuanto se espera antes de dar por no jugado un partido sin resultado. Igual que los amistosos. */
export const GRACIA_SIN_RESULTADO_MS = 2 * 24 * 60 * 60 * 1000;

/** Los estados que le importan a quien mira la pantalla. */
export type EstadoVisible =
  | "final"
  | "en-juego"
  | "programado"
  | "sin-resultado"
  | "aplazado"
  | "suspendido";

/** Lo minimo que hace falta para deducir el estado. */
export type PartidoConEstado = {
  status: string;
  home_score: number | null;
  away_score: number | null;
  scheduled_at: string | null;
};

export function esFinal(partido: PartidoConEstado) {
  return partido.status === "final";
}

export function esAplazado(partido: PartidoConEstado) {
  return partido.status === "postponed";
}

export function esSuspendido(partido: PartidoConEstado) {
  return partido.status === "cancelled";
}

export function tieneMarcador(partido: PartidoConEstado) {
  return partido.home_score !== null && partido.away_score !== null;
}

/**
 * La fecha paso hace mas de la gracia y no hay resultado.
 * Un partido ya cerrado, aplazado o suspendido nunca entra aca: esos ya tienen su propia respuesta.
 */
export function vencioSinResultado(partido: PartidoConEstado, ahora = Date.now()) {
  if (esFinal(partido) || esAplazado(partido) || esSuspendido(partido)) return false;
  if (tieneMarcador(partido)) return false;
  if (!partido.scheduled_at) return false;
  return ahora - new Date(partido.scheduled_at).getTime() > GRACIA_SIN_RESULTADO_MS;
}

/**
 * ¿Todavia hay que jugarlo? Es lo que decide si entra en "lo que viene".
 * Un partido vencido sin resultado NO esta pendiente: ya no va a empezar.
 */
export function esPendiente(partido: PartidoConEstado, ahora = Date.now()) {
  if (esFinal(partido) || esAplazado(partido) || esSuspendido(partido)) return false;
  return !vencioSinResultado(partido, ahora);
}

export function estadoVisibleDe(partido: PartidoConEstado, ahora = Date.now()): EstadoVisible {
  if (esAplazado(partido)) return "aplazado";
  if (esSuspendido(partido)) return "suspendido";
  if (esFinal(partido)) return "final";
  if (tieneMarcador(partido)) return "en-juego";
  if (vencioSinResultado(partido, ahora)) return "sin-resultado";
  return "programado";
}

/**
 * El estado SIN la regla de fecha, para el primer dibujado de un componente de cliente.
 *
 * POR QUE HACE FALTA. En un componente de cliente, el primer dibujado ocurre DOS veces: una en el
 * servidor, para armar el HTML, y otra en el navegador, al hidratar. Si en ese primer dibujado se
 * mirara la hora, el servidor y el navegador podrian no coincidir -basta un partido cerca del limite
 * de los dos dias- y React tiraria la hidratacion entera con el error #418.
 *
 * Con esto, el primer dibujado usa solo el estado guardado (igual en los dos lados), y la regla de
 * fecha se aplica despues, apenas se sabe la hora. El componente de servidor no necesita esto: ahi el
 * estado se calcula una sola vez y el HTML ya sale correcto.
 */
export function estadoSinFecha(partido: PartidoConEstado): EstadoVisible {
  // Con el tiempo en el minimo posible, `vencioSinResultado` nunca da verdadero: la fecha queda fuera
  // de la cuenta sin necesidad de una rama aparte.
  return estadoVisibleDe(partido, Number.NEGATIVE_INFINITY);
}

export function etiquetaDeEstado(estado: EstadoVisible): string {
  switch (estado) {
    case "final":
      return "Final";
    case "en-juego":
      return "En juego";
    case "aplazado":
      return "Aplazado";
    case "suspendido":
      return "Suspendido";
    case "sin-resultado":
      return "Sin resultado";
    default:
      return "Programado";
  }
}

/** La fecha en milisegundos. Un partido sin fecha va al final del orden, no al principio. */
export function fechaDelPartido(partido: PartidoConEstado) {
  return partido.scheduled_at ? new Date(partido.scheduled_at).getTime() : Number.POSITIVE_INFINITY;
}

/**
 * EL PROXIMO PARTIDO DE VERDAD: el primero por fecha entre los que todavia hay que jugar.
 *
 * Esto es lo que arregla la agenda. Antes se hacia `data.matches.find((m) => m.status !== "final")`,
 * que toma el primero del arreglo en el orden en que vino y no mira la fecha: por eso un partido del
 * 29 de septiembre encabezaba "Lo que viene" un 6 de octubre.
 *
 * Devuelve null cuando no hay ninguno. Quien lo use tiene que contemplarlo: la agenda ya lo hace
 * (`nextMatch ? ... : null`), y el panel de detalle necesita su propio respaldo.
 */
export function proximoPartido<T extends PartidoConEstado>(partidos: T[], ahora = Date.now()): T | null {
  const pendientes = partidos
    .filter((partido) => esPendiente(partido, ahora))
    .sort((a, b) => fechaDelPartido(a) - fechaDelPartido(b));
  return pendientes[0] ?? null;
}

/** Los proximos, ordenados y limitados. Para las listas de "proximos cruces". */
export function proximosPartidos<T extends PartidoConEstado>(partidos: T[], cuantos: number, ahora = Date.now()): T[] {
  return partidos
    .filter((partido) => esPendiente(partido, ahora))
    .sort((a, b) => fechaDelPartido(a) - fechaDelPartido(b))
    .slice(0, cuantos);
}
