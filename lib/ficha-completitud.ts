/**
 * QUE LE FALTA A UNA FICHA PARA ESTAR COMPLETA.
 *
 * El alta dejo de pedir todo de una: la ficha nace con el nombre y el resto se completa despues.
 * Eso solo funciona si el sistema SABE decir que falta — si el usuario tiene que adivinar, la
 * pantalla vuelve a ser un formulario, nada mas que partido en pedazos.
 *
 * POR QUE VIVE ACA Y NO ADENTRO DEL FORMULARIO: es una funcion pura sobre los datos de la ficha.
 * Al no depender de React la puede usar el alta, la ficha publica o el servidor, y se puede probar
 * con numeros sin montar una pantalla.
 *
 * LO QUE NO MIRA, A PROPOSITO: el Instagram. Es un dato que suma y que nadie echa en falta; si
 * entrara en la lista, la ficha completa no se podria alcanzar nunca y el "0 de 6" seria una meta
 * que no existe. Una lista de pendientes que no se puede terminar deja de ser una guia y pasa a ser
 * una deuda.
 */

/**
 * El barrio que la base escribe cuando nadie dijo cual es.
 *
 * NO ES UN VALOR MAS: es el marcador de "todavia no lo se". Esta guardado como texto, asi que se
 * lee como un dato real, y una ficha que lo tiene queda ubicada en un barrio que no existe. Por eso
 * el checklist lo cuenta como faltante aunque la columna este llena.
 *
 * La cadena tiene que ser EXACTAMENTE la del default de la tabla (`professors.neighborhood`), que
 * esta en `supabase/migrations/20260918120002_add_professors_actor.sql`. Si alla cambia, aca tiene
 * que cambiar: son el mismo dato escrito dos veces.
 */
export const BARRIO_A_CONFIRMAR = "Barrio a confirmar";

/** Los datos de la ficha que alcanzan para saber que le falta. */
export type FichaMedida = {
  bio: string | null;
  disciplines: string[];
  latitude: number | null;
  longitude: number | null;
  neighborhood: string | null;
  phone: string | null;
  photoUrl: string | null;
};

export type PendienteDeFicha = {
  /** Estable: es lo que permite identificar la fila sin depender del texto, que puede cambiar. */
  id: "barrio" | "whatsapp" | "ubicacion" | "disciplina" | "foto" | "presentacion";
  /** El dato concreto que falta, en una linea. */
  titulo: string;
  /** Por que importa. Va abajo y chico: es el motivo, no la orden. */
  motivo: string;
  /** Panel del alta que lo completa (0 Quien sos, 1 Que ensenas, 2 Como te encuentran). */
  paso: number;
};

/**
 * Cuantas cosas mira `faltantesDeFicha`.
 *
 * Es una constante y no `pendientes.length` a proposito: el resumen tiene que poder decir "2 de 6"
 * aunque todavia no se haya calculado nada, y sobre todo tiene que seguir diciendo 6 cuando se
 * agrega una. Si se suma un faltante nuevo, se suma aca — y hay una prueba que lo exige.
 */
export const TOTAL_DE_FICHA = 6;

/**
 * Los pendientes, en el orden en que se completan.
 *
 * El orden no es alfabetico ni casual: barrio, WhatsApp, ubicacion y foto son el paso 0; disciplina
 * y presentacion, el paso 1. Y estan agrupados por paso, no solo etiquetados: asi el que abre la
 * primera fila y sigue el orden recorre los paneles del alta UNA vez, de arriba abajo, en vez de
 * saltar del 1 al 0 y volver al 1. Hay una prueba que lo exige, porque es lo que se rompe solo
 * cuando alguien agrega un pendiente nuevo al final de la lista.
 */
export function faltantesDeFicha(ficha: FichaMedida): PendienteDeFicha[] {
  const pendientes: PendienteDeFicha[] = [];

  const barrio = (ficha.neighborhood ?? "").trim();
  if (!barrio || barrio === BARRIO_A_CONFIRMAR) {
    pendientes.push({
      id: "barrio",
      titulo: "Falta el barrio",
      motivo: "Es lo que se lee al lado del nombre, y mucha gente no cruza la ciudad.",
      paso: 0
    });
  }

  if (!(ficha.phone ?? "").trim()) {
    pendientes.push({
      id: "whatsapp",
      titulo: "Falta el WhatsApp",
      motivo: "Sin telefono no hay como escribirte: es la accion de la ficha.",
      paso: 0
    });
  }

  if (ficha.latitude === null || ficha.longitude === null) {
    pendientes.push({
      id: "ubicacion",
      titulo: "Falta marcar donde",
      motivo: "Sin ubicacion apareces en el directorio, pero no en el mapa.",
      paso: 0
    });
  }

  if (!ficha.photoUrl) {
    pendientes.push({
      id: "foto",
      titulo: "Falta la foto",
      motivo: "Es lo primero que se mira; sin ella quedan las iniciales.",
      paso: 0
    });
  }

  if (!ficha.disciplines.length) {
    pendientes.push({
      id: "disciplina",
      titulo: "Falta que ensenas",
      motivo: "Es la puerta por la que te buscan.",
      paso: 1
    });
  }

  if (!(ficha.bio ?? "").trim()) {
    pendientes.push({
      id: "presentacion",
      titulo: "Falta la presentacion",
      motivo: "Una linea que diga para quien son tus clases.",
      paso: 1
    });
  }

  return pendientes;
}

/**
 * El "2 de 6" del checklist.
 *
 * Se cuenta sobre el TOTAL y no sobre lo que se miro: si se contara solo lo que falta, una ficha
 * con un pendiente diria "1" y pareceria que le falta una cosa de una, en vez de una de seis. El
 * numero solo sirve si el denominador es siempre el mismo.
 */
export function resumenDeFicha(pendientes: PendienteDeFicha[]): { hechos: number; total: number; texto: string } {
  const total = TOTAL_DE_FICHA;
  const hechos = Math.max(0, total - pendientes.length);
  return {
    hechos,
    total,
    texto: hechos === total ? "Ficha completa" : `${hechos} de ${total}`
  };
}
