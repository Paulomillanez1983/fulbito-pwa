import { ameritaSorteo, destinosPosibles, llavesDelTorneo, nombreDeZona, zonasDeUnTorneo } from "@/lib/draw";
import type { TournamentFormat } from "@/lib/types";

/**
 * TODO LO QUE EL SORTEO SACA DE LA FORMA DEL TORNEO, EN UN SOLO LUGAR.
 *
 * Esto vivia suelto dentro de `arena-experience.tsx`, que es el archivo mas grande de la aplicacion y
 * tiene un tope de tamaño que tiene que seguir bajando. Y el lugar natural de estas cuentas no es un
 * componente de pantalla: son reglas del torneo.
 *
 * Las tres cosas que salen de aca, y por que:
 *
 * 1. SI AMERITA SORTEO. Un sorteo reparte por suerte lugares que no tienen orden natural: a que zona
 *    va cada equipo, en que lugar de la llave cae. La LIGA no tiene nada de eso: es una sola tabla y el
 *    fixture sale del calendario (todos contra todos), igual que en el futbol argentino, donde el
 *    fixture de Primera lo arma la AFA y no un bolillero. Antes la liga tambien pasaba por el sorteo, y
 *    como tiene un solo grupo, todos los equipos caian en la misma zona y el relator cantaba lo mismo en
 *    cada bolilla: no habia nada que sortear. Ahora la liga no llega al sorteo.
 *
 * 2. LAS ZONAS. Cuantas y de que tamaño, segun la practica de la region (3 a 6 por zona, 4 de medida
 *    de copa). Ver `zonasDelTorneo`.
 *
 * 3. LOS DESTINOS DEL RELATOR. Las palabras que puede llegar a decir ("Zona B", "Llave 12", "local"),
 *    con las que se generan las piezas de voz ANTES del aire. Salen de las mismas funciones que arman
 *    el sorteo, asi que siguen al torneo y no a una lista escrita a mano.
 */

/** Una columna del tablero cuando todavia no hay sorteo: los lugares vacios que se van a llenar. */
export type ColumnaVacia = string;

export type PanelDelSorteo = {
  /** Si este torneo lleva sorteo. La liga no: es una tabla y el fixture sale por calendario. */
  amerita: boolean;
  /** Cuantas zonas tiene el torneo de verdad. */
  zonas: number;
  /** Las letras de las zonas (A, B, C...), para el tablero y las bolillas vacias. */
  groupLabels: string[];
  /** Las columnas del tablero antes de sortear ("Zona A", "Llave 3", "Tabla general"). */
  columnasVacias: ColumnaVacia[];
  /** Los lugares que el relator puede llegar a anunciar. */
  destinos: string[];
  /** Los equipos anotados, con el nombre y el nombre corto que usa el sorteo. */
  equiposDeVoz: Array<{ nombre?: string; shortName: string }>;
};

export function panelDelSorteo({
  format,
  maxTeams,
  equipos
}: {
  format: TournamentFormat;
  maxTeams: number;
  equipos: Array<{ name: string; short_name: string }>;
}): PanelDelSorteo {
  // Manda la configuracion del torneo: si el organizador lo armo para 16, se prepara para 16 aunque
  // todavia haya 9 anotados. El sorteo arma las zonas con `maxTeams`, no con los que llegaron.
  const total = Math.max(maxTeams, equipos.length);
  // Una liga de hasta 6 equipos es UNA tabla; una liga mas grande se juega en zonas, como la Primera y
  // el Federal A. Las copas no cambian: siempre zonas (ver `zonasDeUnTorneo`).
  const zonas = zonasDeUnTorneo(format, total);
  const groupLabels = Array.from({ length: zonas }, (_, index) => String.fromCharCode(65 + index));
  const tablaUnica = format === "league" && zonas === 1;

  const columnasVacias: ColumnaVacia[] =
    format === "knockout"
      ? Array.from({ length: llavesDelTorneo(maxTeams) }, (_, index) => `Llave ${index + 1}`)
      : tablaUnica
        ? ["Tabla general"]
        : groupLabels.map((group) => nombreDeZona(group));

  return {
    amerita: ameritaSorteo(format, total),
    zonas,
    groupLabels,
    columnasVacias,
    destinos: destinosPosibles({ format, maxTeams, teamCount: total }),
    equiposDeVoz: equipos.map((equipo) => ({ nombre: equipo.name, shortName: equipo.short_name }))
  };
}
