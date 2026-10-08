"use client";

/**
 * "EL CLUB X TE INVITA A SUMAR TU EQUIPO": LA PANTALLA DEL QUE RECIBE EL LINK.
 *
 * ---------------------------------------------------------------------------
 * AHORA ES EL MISMO WIZARD QUE LA INVITACION DE TORNEO
 * ---------------------------------------------------------------------------
 *
 * Hasta el 08/10/2026 esta pantalla era un `<select>` de mis equipos con el primero preseleccionado, y
 * un aviso que sacaba del flujo a quien no tenia ninguno ("crea uno y volve a abrir este link"). El
 * diseno acordado con el dueno (`diseno-aceptacion-paso-a-paso.md`) unifica las DOS invitaciones en un
 * mismo wizard de cuatro pasos: se ve que ofrece el club, se elige el equipo SIN preseleccionar, se
 * invita al plantel y se confirma.
 *
 * Este archivo se queda con lo unico que es del CLUB -el tipo de dato del equipo que suma y la
 * adaptacion al wizard- y delega la mecanica a `components/invitacion/wizard-de-aceptacion.tsx`, que es
 * el mismo que usa el torneo. Asi no hay dos ideas de que es aceptar una invitacion.
 *
 * ---------------------------------------------------------------------------
 * QUIEN ACEPTA ES EL DUENO DEL EQUIPO, Y NO HACE FALTA QUE SEA DEL CLUB
 * ---------------------------------------------------------------------------
 *
 * Del otro lado del link hay alguien que puede perfectamente no ser del club: el DT de esa categoria,
 * el que armo el equipo con amigos. Lo unico que tiene que tener es un equipo propio en la app. Por eso
 * esta pantalla no pide nada del club ni del catalogo: el club ya eligio la categoria, y aca solo se
 * elige CUAL de mis equipos suma.
 */

import { WizardDeAceptacion, type EquipoElegible } from "@/components/invitacion/wizard-de-aceptacion";
import type { YearBand } from "@/lib/categories";

export type EquipoParaSumar = {
  id: string;
  name: string;
  /** El club en el que ya esta, si esta en alguno. */
  clubActual: string | null;
  /** La banda de anos del equipo, para que el wizard muestre con que se anota. */
  birthYearFrom?: number | null;
  birthYearTo?: number | null;
  gender?: string | null;
  discipline?: string | null;
};

export function ClubInviteAccept({
  code,
  clubNombre,
  clubSlug,
  categoria,
  banda,
  equipos
}: {
  code: string;
  clubNombre: string;
  clubSlug: string | null;
  categoria: string;
  banda: YearBand | null;
  equipos: EquipoParaSumar[];
}) {
  const elegibles: EquipoElegible[] = equipos.map((equipo) => ({
    id: equipo.id,
    nombre: equipo.name,
    clubActual: equipo.clubActual,
    birthYearFrom: equipo.birthYearFrom ?? null,
    birthYearTo: equipo.birthYearTo ?? null,
    gender: equipo.gender ?? null,
    discipline: equipo.discipline ?? null
  }));

  return (
    <WizardDeAceptacion
      equipos={elegibles}
      invitacion={{ tipo: "club", codigo: code, titulo: clubNombre, categoria, banda }}
    />
  );
}

/** El link publico del club, si lo tiene: lo usa la pantalla cuando el equipo ya entro. */
export function clubLink(clubSlug: string | null): string | null {
  return clubSlug ? `/p/${clubSlug}` : null;
}
