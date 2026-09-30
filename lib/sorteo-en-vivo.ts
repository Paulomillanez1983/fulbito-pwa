/*
 * ============================================================================================
 * EL REPRODUCTOR DEL SORTEO: HACE SALIR LAS BOLILLAS, UNA POR UNA, AL RITMO DEL RELATO.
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
 * EL RITMO: LO PONE EL RELATOR, NO EL RELOJ
 *
 * Esto se arreglo despues, y por un motivo que se vio al aire. La version anterior sacaba las
 * bolillas con un reloj fijo -una cada tanto tiempo, calculado por adelantado- y el relato iba por su
 * cuenta, disparado desde el cuadro cuando la maquina se daba cuenta de que habia salido una bolilla.
 * Dos relojes para el mismo momento: mientras la frase era corta zafaba, pero cuando el relator se
 * estiraba la frase siguiente se le encimaba, y con dieciseis bolillas el relato terminaba hablando de
 * un equipo que habia salido dos o tres bolillas antes.
 *
 * Ahora el paso de una bolilla a la siguiente es ASINCRONO: se muestra la bolilla, se espera a que el
 * relator aparezca -ese es el momento en que tiene que hablar-, se espera a que TERMINE de decirlo, y
 * recien ahi sale la siguiente. Si el relato tarda mas que la escena, el show lo espera; si tarda
 * menos, queda el resto de la escena y el respiro. El relato y las bolillas no se pueden separar
 * porque el segundo sale del primero.
 *
 * LO QUE NO HACE
 *
 * No sabe de torneos, ni de la base, ni de que pantalla lo llama: recibe el resultado ya calculado,
 * los estados que tiene que escribir, con que etiqueta anunciarlo y quien lo canta. Por eso se puede
 * probar solo, y por eso el dia que haya una tercera forma de sortear no hay que copiar nada.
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
  /**
   * Si este show sigue siendo el que corresponde.
   *
   * Un show viejo no se puede "cancelar" a mano: el que estaba corriendo esta durmiendo entre bolilla
   * y bolilla, y cuando despierta escribiria sobre la pantalla nueva. Con esto se da cuenta solo y se
   * apaga sin tocar nada. Es la unica forma de cortar que hace falta ahora que el paso es asincrono.
   */
  sigueVivo?: () => boolean;
};

export type OpcionesDelSorteo<T extends EquipoDelSorteo> = {
  /** El sorteo ya calculado: de aca salen los equipos y sus destinos. */
  sorteo: { teams: T[] };
  /** A donde va cada equipo: el que llama sabe como averiguarlo. */
  destinoDe: (equipo: T) => string;
  /** El escenario: lo que la animacion toca de la pantalla. */
  escenario: EscenarioDelSorteo<T>;
  /** Como se llama esta fase, para los textos ("Zonas", "Llaves"). */
  etiqueta: string;
  /** Que decir cuando termina la ultima bolilla. */
  mensajeFinal?: string;
  /**
   * Quien canta la bolilla, y cuanto tarda.
   *
   * EL CONTRATO, que es lo unico que importa aca: **se resuelve cuando la frase TERMINO de sonar** -no
   * cuando se pidio, ni cuando se programo-, y devuelve cuantos segundos duro. Las dos voces lo cumplen
   * (`lib/relato.ts`): la del aparato porque avisa cuando termina, y la del motor porque espera lo que
   * dura antes de resolver.
   *
   * De ahi sale el ritmo del show. Si una voz resolviera antes de tiempo, el show se le adelantaria y el
   * relato quedaria atras -sumando retraso en cada bolilla-, que es exactamente lo que se escucho al
   * aire. Si no se pasa `relatar`, el sorteo sale igual pero al ritmo de la escena, sin relato.
   */
  relatar?: (equipo: T, destino: string, indice: number, total: number) => Promise<number>;
  /** El avance, en porcentaje, para la barra de la pantalla. Se llama una vez por bolilla. */
  alAvanzar?: (porcentaje: number) => void;
  /** Para dejar el escenario como corresponde al terminar (barra llena, boton libre). */
  alTerminar?: () => void;
};

/** Cuanto dura la puesta en escena de UNA bolilla en el cuadro: salida, golpe, apertura y revelacion. */
const ESCENA_MS = 3150;
/** Cuando arranca el relato, medido desde que la bolilla aparece en pantalla. */
const RELATO_MS = 1250;
/** El respiro entre bolilla y bolilla: sin esto el sorteo se siente apurado. */
const RESPIRO_MS = 900;
/** La maquina girando sola antes de la primera bolilla, que es lo que arma el clima. */
const ARRANQUE_MS = 3400;
/** Lo que queda el fixture completo antes de cerrar: el publico tiene que poder leerlo. */
const CIERRE_MS = 4200;

const esperar = (ms: number) => new Promise<void>((seguir) => window.setTimeout(seguir, Math.max(0, ms)));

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
 * Reproduce el sorteo OFICIAL que ya quedo guardado.
 *
 * Existe por el mismo motivo que `reproducirSorteo`: tener el show en un solo lugar. Aca ademas se
 * arma el resultado a partir de la fila guardada -`teams_snapshot` es exactamente lo que devolvio el
 * motor- para que la pantalla que llama no tenga que saber nada de nombres de columnas.
 *
 * No devuelve una duracion: con el ritmo puesto por el relato, cuanto va a durar el show no se sabe
 * hasta que termina. Quien necesite saber cuando termino tiene `alTerminar`, que es exacto; el numero
 * que se podia calcular antes era una estimacion que ya no le sirve a nadie.
 */
export function reproducirSorteoGuardado<T extends EquipoDelSorteo>({
  guardado,
  etiqueta,
  escenario,
  destinoDe,
  relatar,
  alAvanzar,
  alTerminar
}: {
  guardado: SorteoGuardado<T>;
  etiqueta: string;
  escenario: EscenarioDelSorteo<T>;
  destinoDe: (equipo: T, sorteo: SorteoDeLaPantalla<T>) => string;
  relatar?: (equipo: T, destino: string, indice: number, total: number) => Promise<number>;
  alAvanzar?: (porcentaje: number) => void;
  alTerminar?: () => void;
}): void {
  const sorteo: SorteoDeLaPantalla<T> = {
    algorithm: "bolillero_v1",
    seed: guardado.seed ?? "",
    teams: guardado.teams_snapshot ?? [],
    groups: guardado.groups ?? [],
    bracket: guardado.bracket
  };

  escenario.setBolilla("");
  escenario.setExtraccion(null);

  reproducirSorteo({
    sorteo,
    destinoDe: (equipo) => destinoDe(equipo, sorteo),
    escenario,
    etiqueta,
    mensajeFinal: `${etiqueta} sorteado`,
    relatar,
    alAvanzar,
    alTerminar
  });
}

/**
 * Reproduce el sorteo: una bolilla por vez, y la siguiente cuando el relator termino con la anterior.
 *
 * Es `void` y no devuelve nada a proposito: el show se corta por `escenario.sigueVivo`, no por un
 * numero. Antes se devolvia una duracion para que la pantalla no recargara antes de tiempo; ahora ese
 * trabajo lo hace `alTerminar`, que es cuando el show termino de verdad.
 */
export function reproducirSorteo<T extends EquipoDelSorteo>({
  sorteo,
  destinoDe,
  escenario,
  etiqueta,
  mensajeFinal,
  relatar,
  alAvanzar,
  alTerminar
}: OpcionesDelSorteo<T>): void {
  const total = sorteo.teams.length;
  if (!total) return;
  const vivo = () => !escenario.sigueVivo || escenario.sigueVivo();

  void (async () => {
    // La maquina gira sola un momento antes de la primera bolilla: es lo que arma el clima.
    await esperar(ARRANQUE_MS);

    for (let indice = 0; indice < total; indice += 1) {
      if (!vivo()) return;
      const equipo = sorteo.teams[indice];
      const destino = destinoDe(equipo);

      escenario.setBolilla(equipo.shortName);
      escenario.setExtraccion({ team: equipo, destination: destino, index: indice + 1, total });
      escenario.marcarRevelado(equipo.id);
      escenario.registrarEvento(`${equipo.shortName} -> ${destino}`);
      escenario.setEtapa(
        indice === total - 1 ? `Ultima extraccion / ${etiqueta} completo` : `Extraccion ${indice + 1} de ${total}`
      );
      alAvanzar?.(((indice + 1) / total) * 100);

      /* EL RELATO, Y DESPUES LA BOLILLA SIGUIENTE.
         Se espera a que el equipo aparezca en pantalla -el relato arranca en ese mismo momento, del otro
         lado, cuando el cuadro muestra la extraccion- y despues se espera a que la frase TERMINE. El
         resto de la escena y el respiro van detras, y si la frase duro mas que la escena, el resto es
         cero: el show se estira lo que haga falta para que el relato se escuche entero. */
      await esperar(RELATO_MS);
      if (!vivo()) return;
      const dicho = relatar ? await relatar(equipo, destino, indice + 1, total) : 0;
      if (!vivo()) return;
      await esperar(Math.max(0, ESCENA_MS - RELATO_MS - dicho * 1000) + RESPIRO_MS);
    }

    if (!vivo()) return;
    /* El cierre: se apaga el bolillero y queda el tablero COMPLETO a la vista. Es el momento en que el
       publico lee el fixture entero, asi que dura lo que dura y no se abrevia. */
    escenario.setBolilla("");
    escenario.setExtraccion(null);
    escenario.setEtapa(mensajeFinal ?? `${etiqueta} completo`);
    await esperar(CIERRE_MS);
    if (!vivo()) return;
    alTerminar?.();
  })();
}
