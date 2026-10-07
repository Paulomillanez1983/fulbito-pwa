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

