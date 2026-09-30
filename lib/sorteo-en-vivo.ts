/*
 * ============================================================================================
 * EL REPRODUCTOR DEL SORTEO: HACE SALIR LAS BOLILLAS, UNA POR UNA.
 * ============================================================================================
 *
 * POR QUE EXISTE ESTE ARCHIVO
 *
 * El sorteo oficial NO FUNCIONABA, y el sintoma era este: se apretaba "Sortear y transmitir en vivo",
 * el sorteo se guardaba bien en la base, y el bolillero se quedaba diciendo "SIN EXTRAER" para
 * siempre. El publico miraba una maquina quieta.
 *
 * La causa: la unica linea que hace salir una bolilla es `setCurrentReveal(...)`, y estaba escrita
 * adentro del camino de la DEMO. El camino oficial guardaba el resultado y recargaba la pagina, pero
 * no animaba nada. Dos caminos, y solo uno tenia la animacion.
 *
 * Asi que la animacion se mudo aca, a un solo lugar, y ahora la usan los dos: la demo (que no guarda
 * nada) y el sorteo oficial (que guarda de verdad). Es la misma funcion, con los mismos tiempos, la
 * misma voz y el mismo orden. Lo unico que cambia es de donde sale el resultado.
 *
 * LO QUE NO HACE
 *
 * No sabe de torneos, ni de la base, ni de que pantalla lo llama: recibe el resultado ya calculado,
 * los estados que tiene que escribir y con que etiqueta anunciarlo. Por eso se puede probar solo, y
 * por eso el dia que haya una tercera forma de sortear no hay que copiar nada.
 */

/** El equipo, reducido a lo que la animacion necesita. */
export type EquipoDelSorteo = {
  id: string;
  name: string;
  shortName: string;
  badgeUrl?: string | null;
};

/**
 * Los estados de la pantalla que la animacion escribe. Los pone quien llama: aca no hay React.
 *
 * `T` es el equipo tal como lo tiene quien llama. No se fija un tipo propio a proposito: el sorteo
 * oficial y la demo tienen el equipo en dos formas distintas (uno es la fila guardada en la base, el
 * otro es el resultado recien calculado) y las dos son validas. Pidiendo solo lo que se usa, las dos
 * entran sin conversiones.
 */
export type EscenarioDelSorteo<T> = {
  /** El nombre corto del equipo que acaba de salir (lo que se ve en la bandeja). */
  setBolilla: (bolilla: string) => void;
  /** La extraccion completa: el equipo, a donde va, y que numero es de cuantas. */
  setExtraccion: (extraccion: { team: T; destination: string; index: number; total: number } | null) => void;
  /** El equipo ya salio: el tablero lo puede pintar. */
  marcarRevelado: (idEquipo: string) => void;
  /** Una linea para la lista de ultimas extracciones. */
  registrarEvento: (linea: string) => void;
  /** El texto de estado ("Extraccion 3 de 16"). */
  setEtapa: (etapa: string) => void;
  /** Para poder cortar todo si la pantalla se desmonta o el usuario aprieta otra cosa. */
  guardarTemporizador: (id: number) => void;
};

export type OpcionesDelSorteo<T extends EquipoDelSorteo> = {
  /** El sorteo ya calculado: de aca salen los equipos y sus destinos. */
  sorteo: { teams: T[] };
  /** Cuantos segundos dura el show completo. */
  duracionSegundos: number;
  /** A donde va cada equipo: el que llama sabe como averiguarlo. */
  destinoDe: (equipo: T) => string;
  escenario: EscenarioDelSorteo<T>;
  /** Como se llama esta fase, para los textos ("Zonas", "Llaves"). */
  etiqueta: string;
  /** Que decir cuando termina la ultima bolilla. */
  mensajeFinal?: string;
  /** Para dejar el escenario como corresponde al terminar (barra llena, boton libre). */
  alTerminar?: () => void;
};

/**
 * Reproduce el sorteo: una bolilla por vez, repartidas a lo largo del show.
 *
 * El reparto de los tiempos es el mismo que ya usaba la demo y no es casual: `(index + 1) / (total + 1)`
 * deja la primera bolilla un poco despues del arranque y la ultima un poco antes del cierre, asi que
 * el show EMPIEZA con la maquina girando sola y TERMINA con un momento de silencio antes del cartel.
 * Si la ultima bolilla cayera justo en el ultimo segundo, el cierre del sorteo no tendria aire.
 */
/** El sorteo tal como quedo guardado en la base: lo mismo que devolvio el motor, con otro nombre. */
export type SorteoGuardado<T extends EquipoDelSorteo> = {
  seed?: string | null;
  duration_seconds?: number | null;
  teams_snapshot?: T[] | null;
  groups?: Array<{ code: string; teams: T[] }> | null;
  bracket?: unknown;
};

/** El sorteo armado en memoria, listo para que la pantalla lo lea. */
export type SorteoDeLaPantalla<T extends EquipoDelSorteo> = {
  algorithm: "bolillero_v1";
  seed: string;
  teams: T[];
  groups: Array<{ code: string; teams: T[] }>;
  bracket: unknown;
};

/**
 * Reproduce el sorteo OFICIAL que ya quedo guardado, y devuelve cuantos segundos dura.
 *
 * Existe por el mismo motivo que `reproducirSorteo`: tener el show en un solo lugar. Aca ademas se
 * arma el resultado a partir de la fila guardada -`teams_snapshot` es exactamente lo que devolvio el
 * motor- y se lleva la barra de avance, para que la pantalla que llama no tenga que saber nada de
 * tiempos ni de nombres de columnas.
 *
 * Devuelve la duracion porque la pantalla la necesita para una sola cosa: no recargar la pagina
 * antes de que el show termine.
 */
export function reproducirSorteoGuardado<T extends EquipoDelSorteo>({
  guardado,
  etiqueta,
  escenario,
  destinoDe,
  alAvanzar,
  alTerminar
}: {
  guardado: SorteoGuardado<T>;
  etiqueta: string;
  escenario: EscenarioDelSorteo<T>;
  destinoDe: (equipo: T, sorteo: SorteoDeLaPantalla<T>) => string;
  alAvanzar?: (porcentaje: number) => void;
  alTerminar?: () => void;
}): number {
  const sorteo: SorteoDeLaPantalla<T> = {
    algorithm: "bolillero_v1",
    seed: guardado.seed ?? "",
    teams: guardado.teams_snapshot ?? [],
    groups: guardado.groups ?? [],
    bracket: guardado.bracket
  };
  const duracion = guardado.duration_seconds || Math.max(35, Math.min(75, Math.round(24 + sorteo.teams.length * 2.1)));

  escenario.setBolilla("");
  escenario.setExtraccion(null);

  if (alAvanzar) {
    let segundos = 0;
    const avance = window.setInterval(() => {
      segundos += 1;
      alAvanzar(Math.min(100, (segundos / duracion) * 100));
      if (segundos >= duracion) window.clearInterval(avance);
    }, 1000);
    escenario.guardarTemporizador(avance);
  }

  reproducirSorteo({
    sorteo,
    duracionSegundos: duracion,
    destinoDe: (equipo) => destinoDe(equipo, sorteo),
    escenario,
    etiqueta,
    mensajeFinal: `${etiqueta} sorteado`,
    alTerminar
  });
  return duracion;
}

export function reproducirSorteo<T extends EquipoDelSorteo>({
  sorteo,
  duracionSegundos,
  destinoDe,
  escenario,
  etiqueta,
  mensajeFinal,
  alTerminar
}: OpcionesDelSorteo<T>): void {
  const total = sorteo.teams.length;
  if (!total) return;
  const duracionMs = Math.max(1, duracionSegundos) * 1000;

  sorteo.teams.forEach((equipo, indice) => {
    const retraso = Math.round(((indice + 1) / (total + 1)) * duracionMs);
    const temporizador = window.setTimeout(() => {
      const destino = destinoDe(equipo);
      escenario.setBolilla(equipo.shortName);
      escenario.setExtraccion({ team: equipo, destination: destino, index: indice + 1, total });
      escenario.marcarRevelado(equipo.id);
      escenario.registrarEvento(`${equipo.shortName} -> ${destino}`);
      escenario.setEtapa(
        indice === total - 1 ? `Ultima extraccion / ${etiqueta} completo` : `Extraccion ${indice + 1} de ${total}`
      );
    }, retraso);
    escenario.guardarTemporizador(temporizador);
  });

  /* El cierre: se apaga el bolillero y queda el tablero completo. Veinticinco segundos despues de la
     ultima bolilla, que es cuando el cartel del fixture ya tuvo su tiempo al aire. */
  const cierre = window.setTimeout(() => {
    escenario.setBolilla("");
    escenario.setExtraccion(null);
    escenario.setEtapa(mensajeFinal ?? `${etiqueta} completo`);
    alTerminar?.();
  }, duracionMs);
  escenario.guardarTemporizador(cierre);
}
