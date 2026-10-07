/*
 * Import de tipos, relativo: tiene que poder leerse con `node --test` sin resolver los alias `@/...`.
 */
import type { ArenaTournament } from "./types.ts";

/**
 * LA TARJETA DE UN TORNEO: QUE DICE CUANDO ESTA CERRADA, Y QUE SE PUEDE HACER CUANDO ESTA ABIERTA.
 *
 * LO QUE PIDIO EL DUEÑO, 07/10/2026
 *
 *     "Cada torneo aparezca con un boton, o sea, un boton tipo card. Entonces cada torneo tiene un boton y
 *      cada vez que apretas sobre el se despliega algo que sea ordenado y entendible. Actualmente tenemos un
 *      formulario del torneo y necesitamos algo que sea entendible, porque la verdad yo no lo entiendo. Y
 *      aparte estan todos juntos los torneos, y necesitamos que cada torneo este ordenado, separado. Y
 *      tampoco veo la posibilidad de eliminar un torneo."
 *
 * LA DECISION QUE TOME, Y POR QUE
 *
 * ARCHIVAR ES LA ACCION PRINCIPAL; ELIMINAR SOLO SI EL TORNEO ESTA VACIO.
 *
 * Su torneo tiene 16 equipos y 31 partidos cargados. Con ese contenido, "eliminar" casi nunca es lo que se
 * quiere: lo que se quiere es que no ensucie la lista, y eso es archivar -que ademas es reversible-. El
 * estado "archived" ya existe en `ArenaTournament`, asi que archivar no necesita tocar la base.
 *
 * Y para el caso legitimo -el torneo de prueba creado por error, sin nada adentro- queda eliminar de
 * verdad, APAGADO mientras haya contenido y diciendo por que. Apagado con motivo y no escondido: esconder
 * el motivo deja al usuario buscando un boton que no existe, que es exactamente lo que reporto.
 *
 * QUE NO SE MUESTRA
 *
 * Los ceros. La tarjeta vieja repetia "0 jugadores" en las ocho filas: un dato que no informa multiplicado
 * por ocho. Los datos se arman en una lista y los ceros no entran.
 */

export type ResumenDeTorneo = {
  nombre: string;
  /** Como esta el torneo, para el chip: "En juego", "Archivado", "Terminado". */
  estado: string;
  /** El dia de arranque, corto y sin idioma del sistema: "28 sep". Vacio si no hay fecha. */
  arranque: string;
  /** Los datos que SI informan, ya sin ceros. La pantalla los une con " · ". */
  datos: string[];
  puedeArchivar: boolean;
  puedeEliminar: boolean;
  /** Por que no se puede eliminar, en castellano. `null` cuando si se puede. */
  motivoDeBloqueo: string | null;
};

/** Los meses en castellano y a mano. Con `Intl` el servidor y el navegador pueden escribir distinto, y
 *  React descarta el HTML entero cuando eso pasa. */
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "28 sep" a partir del ISO, sin depender del idioma ni de la zona del aparato. */
export function arranqueCorto(iso?: string | null) {
  const texto = String(iso ?? "").slice(0, 10);
  const [anio, mes, dia] = texto.split("-");
  const indice = Number(mes) - 1;
  if (!anio || !dia || !MESES[indice]) return "";
  return `${Number(dia)} ${MESES[indice]}`;
}

/** COMO SE DICE EL ESTADO, en una palabra que sirva para el chip de la tarjeta cerrada. */
export function estadoDelTorneo(estado?: string | null) {
  const valor = String(estado ?? "").trim().toLowerCase();
  if (valor === "archived") return "Archivado";
  if (valor === "draft") return "Sin publicar";
  if (valor === "finished" || valor === "complete" || valor === "completed") return "Terminado";
  return "En juego";
}

export function resumenDeTorneo(entrada: {
  tournament: Pick<ArenaTournament, "name" | "status" | "starts_on" | "max_teams">;
  partidosCargados: number;
  equiposAnotados: number;
}): ResumenDeTorneo {
  const { tournament, partidosCargados, equiposAnotados } = entrada;

  /*
    LOS DATOS QUE INFORMAN, sin ceros. "16 equipos" dice algo; "0 jugadores" no dice nada y ocupa el mismo
    lugar. El tope de equipos se agrega solo si hay algo que comparar: sin equipos anotados, "de 16" no
    significa nada.
  */
  const datos: string[] = [];
  if (equiposAnotados > 0) {
    datos.push(tournament.max_teams ? `${equiposAnotados} de ${tournament.max_teams} equipos` : `${equiposAnotados} equipos`);
  }
  if (partidosCargados > 0) {
    datos.push(partidosCargados === 1 ? "1 partido cargado" : `${partidosCargados} partidos cargados`);
  }

  /*
    EL BLOQUEO DE ELIMINAR, CON SU MOTIVO EN CASTELLANO.

    Se nombra lo que hay adentro, con los numeros: "Tiene 31 partidos cargados y 16 equipos anotados." Un
    "no se puede" sin motivo obliga a adivinar, y adivinar es lo que el dueño ya dijo que no quiere.
  */
  const puedeEliminar = partidosCargados === 0 && equiposAnotados === 0;
  let motivoDeBloqueo: string | null = null;
  if (!puedeEliminar) {
    const partes: string[] = [];
    if (partidosCargados > 0) partes.push(partidosCargados === 1 ? "1 partido cargado" : `${partidosCargados} partidos cargados`);
    if (equiposAnotados > 0) partes.push(equiposAnotados === 1 ? "1 equipo anotado" : `${equiposAnotados} equipos anotados`);
    motivoDeBloqueo = `Tiene ${partes.join(" y ")}. Archivalo: sale de la lista y el historial queda.`;
  }

  return {
    arranque: arranqueCorto(tournament.starts_on),
    datos,
    estado: estadoDelTorneo(tournament.status),
    motivoDeBloqueo,
    nombre: tournament.name,
    puedeArchivar: tournament.status !== "archived",
    puedeEliminar
  };
}
