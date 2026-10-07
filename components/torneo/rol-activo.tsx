"use client";

import { ChevronDown, Info, ShieldCheck, Sparkles } from "lucide-react";
import { useState } from "react";

import { roleCatalog } from "@/lib/demo";
import { ACLARACION_DEL_ROL, POR_QUE_EL_ROL, TITULO_DEL_ROL, rolPredeterminado, type MotivoDelRol } from "@/lib/rol-predeterminado";
import type { AccountEntitlement, AppRole, ArenaData, ArenaMatch, ArenaPlayer, ArenaTeam, ArenaTournament, ArenaTournamentDraw, ArenaTournamentTeam, ArenaVenue, BillingPlanCode, FieldMode, FriendlyMatch, LiveStreamEvent, LiveStreamMode, LiveStreamProvider, PaymentRequest } from "@/lib/types";

/**
 * EL BLOQUE DEL ROL: UN CARTEL QUE EXPLICA, NO UN SELECTOR QUE PREGUNTA.
 *
 * LO QUE HABIA Y POR QUE SE FUE
 *
 * El bloque abria con tres tarjetas numeradas -"cuenta unica", "club y jugador", "acciones"- y despues una
 * fila de botones para elegir entre cinco roles, con un "+" para agregarse los que faltaban. El dueÃ±o lo
 * corto con una frase, el 07/10/2026: "un boton que dice rol activo: Organizador... Equipo rapido, Barrio
 * Norte Sur 15. Eso NUNCA LO ENTENDI."
 *
 * Tenia razon en no entenderlo: la pantalla pedia elegir algo que no es una eleccion. Si la cuenta creo el
 * torneo, organiza; si es dueÃ±a del equipo, es capitan; si solo juega, juega. Preguntarlo permitia que el
 * rol contradijera a la realidad.
 *
 * AHORA
 *
 * El rol se DEDUCE -`lib/rol-predeterminado.ts`, una funcion pura con su prueba- y el bloque contesta la
 * unica pregunta que el dueÃ±o necesitaba: POR QUE le toca ese. Un rol sin explicacion es un cartel que
 * aparece solo, y ese fue el problema original.
 *
 * LOS PROPS DE CAMBIO QUEDAN ACEPTADOS PERO YA NO SE USAN
 *
 * `onChangeRole` y `onAddRole` siguen en el tipo para no obligar a tocar la pantalla en el mismo movimiento
 * que cambia el comportamiento: la pantalla los sigue pasando y el bloque los ignora. Cuando el cambio este
 * verificado, se sacan de los dos lados.
 */
export const playableRoles: AppRole[] = ["player", "captain", "venue_owner", "organizer", "professor"];

export function RoleConsole({
  motivo: motivoDeLaPantalla,
  rol: rolDeLaPantalla,
  roles,
  message,
  team
}: {
  user?: ArenaData["user"];
  /**
   * El rol que muestra la pantalla, y la razon. Son LA MISMA DEDUCCION que usa el resto de la pantalla
   * (`rolDeducido` en `arena-experience.tsx`), y por eso llegan por props: si el cartel dedujera por su
   * cuenta, el cartel y los botones podrian decir cosas distintas, que es el defecto que este cambio viene
   * a cerrar.
   *
   * Siguen siendo opcionales para que el bloque pueda usarse solo -ahumado en una prueba, por ejemplo-, y
   * en ese caso deduce de `roles`.
   */
  rol?: AppRole;
  motivo?: MotivoDelRol;
  roles: AppRole[];
  activeRole?: AppRole;
  message: string;
  team?: ArenaTeam | null;
  onChangeRole?: (role: AppRole) => void;
  onAddRole?: (role: AppRole) => void;
}) {
  const [open, setOpen] = useState(false);
  const deducido = rolPredeterminado({ roles });
  const rol = rolDeLaPantalla ?? deducido.rol;
  const motivo = motivoDeLaPantalla ?? deducido.motivo;
  const info = roleCatalog[rol];

  return (
    <section className={`role-console ${open ? "is-open" : ""}`}>
      <button className="role-console__toggle" onClick={() => setOpen((current) => !current)} type="button">
        <ShieldCheck size={20} />
        <div>
          <span>{TITULO_DEL_ROL}</span>
          <strong>{info.label}</strong>
          <small>{team ? `Equipo rapido: ${team.name}` : ACLARACION_DEL_ROL}</small>
        </div>
        <ChevronDown size={18} />
      </button>
      {open ? (
        <>
          <article className="role-console__porque">
            <Info size={18} />
            <div>
              <strong>
                {info.label}: {info.headline}
              </strong>
              <span>{POR_QUE_EL_ROL[motivo]}</span>
            </div>
          </article>
          <article className="role-console__asignado">
            <Sparkles size={18} />
            <div>
              <strong>{ACLARACION_DEL_ROL}</strong>
              <span>Si dejas de organizar, o si sumas un equipo, tu rol cambia solo la proxima vez que entres.</span>
            </div>
          </article>
          <article className="selected-role-card selected-role-card--game">
            <ShieldCheck size={20} />
            <div>
              <strong>Lo que podes hacer</strong>
              <span>{info.actions.slice(0, 3).join(" / ")}</span>
            </div>
          </article>
        </>
      ) : null}
      {message ? <p className="console-message">{message}</p> : null}
    </section>
  );
}
