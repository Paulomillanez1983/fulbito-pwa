/*
 * Import de tipos, relativo: tiene que poder leerse con `node --test` sin resolver los alias `@/...`.
 */
import type { AppRole } from "./types.ts";

/**
 * LO QUE LA PANTALLA DE TORNEOS DICE DE SI MISMA: MENOS, Y MEJOR.
 *
 * LO QUE HABIA, MEDIDO EN EL TELEFONO EL 07/10/2026
 *
 * Arriba de la lista se leia: "0 participando / 8 organizando / 0 pagos pendientes". Y abajo, los cuatro
 * filtros repetian lo mismo: "Todos 8", "Participo 0", "Organizo 8", "Pendientes 0". El mismo 8 aparecia
 * TRES veces en media pantalla, y los dos ceros ocupaban lugar para no informar nada.
 *
 * El dueño lo resumio asi: "la experiencia de usuario es terrible, horrible, malisima, enkilombada y no se
 * entiende nada".
 *
 * LA REGLA
 *
 * 1. UN NUMERO, UN LUGAR. Los numeros viven en los filtros, que son lo que se toca. La linea del encabezado
 *    no los repite: si los repitiera, volveriamos al 8 tres veces.
 * 2. UN CERO NO ES UN FILTRO. Un filtro que no lleva a ninguna fila no es una opcion: es una puerta cerrada
 *    con un cartel. Se esconde. La excepcion es "Todos", que queda siempre porque es la vista por defecto y
 *    una pantalla de filtros vacia no se entiende.
 * 3. SI NO HAY NADA, SE DICE. Una linea sola, en castellano, en vez de tres ceros.
 */

export type FiltroDeTorneos = {
  /** `all` es la vista por defecto: no se esconde nunca. */
  id: "all" | "organizer" | "participant" | "pending";
  label: string;
  cuantos: number;
};

export type ConteosDeTorneos = {
  organizer: number;
  participant: number;
  pending: number;
};

/**
 * Los filtros que vale la pena mostrar: todos menos los que no llevan a ninguna fila.
 *
 * El orden de entrada se respeta: quien llama decide cual va primero, y esta funcion no lo reordena.
 */
export function filtrosConContenido(filtros: FiltroDeTorneos[]): FiltroDeTorneos[] {
  return filtros.filter((filtro) => filtro.id === "all" || filtro.cuantos > 0);
}

/**
 * La linea del encabezado, SIN numeros.
 *
 * Devuelve `null` cuando no hay nada que decir -que es la mayoria de las veces-, porque los conteos ya estan
 * en los filtros. Solo habla cuando la cuenta esta vacia, y ahi si hace falta: sin la frase, tres ceros
 * escondidos dejarian una pantalla muda y el usuario no sabria si la app fallo o si de verdad no tiene
 * ningun torneo.
 */
export function resumenDeTorneos(conteos: ConteosDeTorneos): string | null {
  const total = conteos.organizer + conteos.participant + conteos.pending;
  if (total > 0) return null;
  return "Todavia no organizas ni jugas ningun torneo. Cuando crees uno, aparece aca.";
}

/**
 * EL ORDEN DE LA LISTA: POR FECHA, Y LO MAS NUEVO PRIMERO.
 *
 * El dueño lo pidio junto con los arreglos: "ordenados por fecha". Se ordena por la fecha de creacion del
 * torneo, de lo mas nuevo a lo mas viejo, que es el orden en que uno busca lo que acaba de hacer.
 *
 * Un torneo sin fecha no se manda al fondo a ciegas: se lo deja donde esta -al final, pero estable-, porque
 * hundirlo mas alla del ultimo seria esconderlo, y esta funcion no decide que se esconde.
 */
export function ordenarPorFecha<T extends { created_at?: string | null }>(torneos: T[]): T[] {
  return [...torneos].sort((a, b) => {
    const fechaA = a.created_at ? new Date(a.created_at).getTime() : Number.NEGATIVE_INFINITY;
    const fechaB = b.created_at ? new Date(b.created_at).getTime() : Number.NEGATIVE_INFINITY;
    return fechaB - fechaA;
  });
}


/**
 * LOS TORNEOS VENCIDOS: SE HUNDEN. NO SE BORRAN NI SE ARCHIVAN SOLOS.
 *
 * El dueño lo pidio asi, 07/10/2026: "los torneos vencidos o se borran automaticamente o se archivan o lo
 * que corresponda en base a la estructura de la app o lo que consideres mejor". Delego la decision.
 *
 * LA DECISION: NI BORRAR NI ARCHIVAR EN AUTOMATICO. QUE BAJEN.
 *
 * 1. BORRAR EN AUTOMATICO ES LO PEOR DE LAS TRES. Un torneo vencido tiene la temporada entera adentro: 31
 *    partidos, tablas, estadisticas. Que eso desaparezca porque paso una fecha es destruir historia sin que
 *    nadie lo pida, y el dueño ya sabe lo que cuesta -hoy tiene 31 partidos cargados en un torneo-.
 * 2. ARCHIVAR EN AUTOMATICO ESCONDE ALGO QUE TODAVIA NO ESTA LISTO. En esta app un torneo puede terminar con
 *    partidos sin cargar, y el organizador tiene que poder entrar a completarlos. Archivarlo por fecha le
 *    saca de la vista justo lo que le falta cerrar.
 * 3. HUNDIRLO ORDENA SIN DECIDIR NADA POR NADIE. El torneo sigue entero y sigue entrando; lo unico que deja
 *    es de ocupar el lugar de lo que si esta pasando. La lista se lee de arriba, que es lo que pidio.
 *
 * Y NO HAY ESCRITURA: ni cron, ni proceso en segundo plano, ni una fecha que se actualice sola. La posicion
 * se calcula cada vez que se dibuja, a partir de `ends_on` y de la hora. Menos cosas que puedan quedar mal,
 * y ninguna que pueda borrar algo mientras nadie mira.
 */

/** La gracia despues del cierre. Un torneo que termina hoy no esta "vencido" hasta manana: la final se juega
 *  a la tarde, y nadie quiere verla hundida mientras se juega. */
export const DIAS_DE_GRACIA_AL_CERRAR = 1;

/** Si el torneo ya termino, con su fecha de cierre y la hora a la vista. */
export function torneoTerminado(torneo: { ends_on?: string | null }, ahora: number) {
  const cierre = new Date(String(torneo.ends_on ?? "")).getTime();
  if (!Number.isFinite(cierre)) return false;
  return ahora > cierre + DIAS_DE_GRACIA_AL_CERRAR * 24 * 60 * 60 * 1000;
}

/**
 * Los torneos partidos en dos: los que estan vivos y los que ya terminaron.
 *
 * El orden de cada mitad se respeta -quien llama ya los ordeno-, asi que esta funcion no reordena nada:
 * solo decide quien va primero.
 */
export function partirPorVigencia<T>(torneos: T[], ahora: number, cierreDe?: (torneo: T) => string | null | undefined) {
  /*
    DE DONDE SALE LA FECHA DE CIERRE.

    Por defecto se lee `ends_on`. Pero el parametro existe porque la pantalla NO guarda el torneo pelado: guarda
    una fila con los datos ya calculados alrededor (`{ tournament, entitlement, teamCount, ... }`) y la fecha vive
    adentro, en `fila.tournament.ends_on`.

    Con la restriccion vieja -`T extends { ends_on?: ... }`- TypeScript no aceptaba esas filas, y al no poder
    inferir T se quedaba con la forma minima de la restriccion: `{ ends_on?: string | null }[]`. El resultado
    compilaba pero las propiedades de la fila desaparecian para el resto de la pantalla, y el typecheck lo
    reportaba lejos de aca -"Property 'isOrganizer' does not exist"-.
  */
  const leerCierre = cierreDe ?? ((torneo: T) => (torneo as { ends_on?: string | null }).ends_on);
  const vivos: T[] = [];
  const terminados: T[] = [];
  for (const torneo of torneos) (torneoTerminado({ ends_on: leerCierre(torneo) }, ahora) ? terminados : vivos).push(torneo);
  return { terminados, vivos };
}
