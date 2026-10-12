"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * EL LATIDO DEL TORNEO DENTRO DE LA APP
 *
 * QUE FALTABA
 *
 * El portal publico (`app/t/[slug]`) ya mantiene el fixture y la tabla al dia solo: `TorneoLive`
 * escucha los cambios de `matches` de ESE torneo y vuelve a pedir la pantalla al servidor. Dentro de
 * la app (`/app`) no habia nada equivalente: los datos llegaban de `lib/arena-data.ts` y solo se
 * refrescaban a mano -al borrar un jugador, al volver de un pago-. Consecuencia: dos personas mirando
 * la misma tabla en la app veian numeros distintos hasta navegar o recargar.
 *
 * QUE HACE ESTE COMPONENTE
 *
 * Escucha los cambios de los partidos del torneo QUE SE ESTA MIRANDO (`data.activeTournament`) y
 * dispara `router.refresh()`. No dibuja nada: devuelve `null`, asi que la pantalla no cambia. Es una
 * SEÑAL, no una fuente de datos.
 *
 * LA DECISION QUE SE MANTIENE: AVISA, NO CALCULA
 *
 * Podria traer los partidos por Realtime y recalcular la tabla en el navegador. Seria el error que el
 * portal ya esquivo: la tabla la calcula `lib/standings.ts` en el servidor y es la que decide quien
 * pasa de ronda. Una copia en el navegador seria una implementacion mas del mismo calculo, y no se
 * probaria nunca. Asi que Realtime aca solo avisa: llega un cambio, se llama a `router.refresh()`, y
 * el servidor vuelve a renderizar con los datos frescos. El calculo sigue en un solo lugar.
 *
 * EL FRENO, EN DOS CAPAS
 *
 *  - AGRUPAR: cargar un acta entera deja el marcador en `matches` una vez por gol, pero tambien
 *    eventos que tocan la fila. Diez avisos seguidos no pueden ser diez renders del servidor: se
 *    agrupan en uno (`AGRUPAR_MS`).
 *  - PISO DE TIEMPO: entre dos refrescos nunca pasa menos de `ESPERA_MINIMA_MS`, aunque el tablero
 *    no deje de moverse. Es el mismo freno que usa el portal, un poco mas conservador.
 *
 * NO SE CORTA UN PAGO, UNA CARGA DE RESULTADO NI UN VIVO
 *
 * `router.refresh()` NO recarga la pagina: vuelve a pedir los datos al servidor sin tocar el estado
 * del cliente, y no hay ninguna recarga forzada de la pantalla. Aun asi, hay tres momentos en los
 * que pedir datos de mas es peor que no pedirlos: alguien pagando, alguien cargando el resultado, o
 * una transmision al aire. Es el mismo espiritu que `components/service-worker-register.tsx` (que no
 * recarga en medio de un flujo), pero aca el freno es mas barato todavia: se saltea el refresco y el
 * proximo aviso -o el respaldo por intervalo- lo vuelve a intentar. Los indicadores son los que YA
 * existen en la app, no inventados: `.enviar.is-vivo` (el vivo del celular, ver
 * `components/phone-broadcast.tsx`), `.invitacion-wizard` (el asistente de una invitacion),
 * `.payment-console` (la consola de pago, ver `components/payment-console.tsx`),
 * `.live-score-control` (la carga del marcador, ver `components/live-score-control.tsx`) y
 * `.draw-broadcast` (el sorteo al aire, ver `components/draw-broadcast.tsx`).
 *
 * SIN TORNEO A LA VISTA NO HAY CANAL
 *
 * Si no hay torneo que mirar (`activeTournament` es `null`), no se abre ningun canal: escuchar los
 * partidos de "todos" o de un id vacio seria trabajo de red tirado y un filtro que no filtra nada.
 *
 * LIMPIEZA
 *
 * El canal se cierra al desmontar (y al cambiar de torneo), y si el componente se llega a desmontar
 * mientras el cliente de Supabase todavia se estaba importando, el canal recien creado se cierra al
 * instante para no dejarlo huerfano ni duplicado.
 *
 * RESPALDO POR INTERVALO
 *
 * Igual que el portal: si Realtime no engancha -la tabla no esta publicada, o las politicas de
 * lectura no dejan pasar el cambio-, la pantalla se actualiza mas despacio pero se actualiza. Corre
 * solo con la pestaña visible y pasa por el mismo freno.
 */

type Props = {
  /** El torneo a la vista. Sin torneo no hay nada que escuchar y no se abre ningun canal. */
  torneoId?: string | null;
  /** Cada cuanto se refresca si nadie avisa. Respaldo, como en el portal. */
  intervaloMs?: number;
};

/** Cuanto se espera para agrupar una rafaga de avisos en un solo pedido. */
const AGRUPAR_MS = 1200;
/** Piso entre dos refrescos seguidos: nunca mas de uno cada pocos segundos. */
const ESPERA_MINIMA_MS = 4000;

/**
 * HAY UN FLUJO EN CURSO QUE UN REFRESCO DE MAS NO DEBE TOCAR.
 *
 * Son los indicadores reales de la app, los mismos que mira `components/service-worker-register.tsx`
 * para no recargar en medio de un flujo. Aca el costo de saltear el refresco es nulo: el proximo
 * aviso o el intervalo lo retoman.
 */
function hayUnFlujoEnCurso() {
  try {
    return Boolean(
      document.querySelector(".enviar.is-vivo") ||
        document.querySelector(".invitacion-wizard") ||
        document.querySelector(".payment-console") ||
        document.querySelector(".live-score-control") ||
        document.querySelector(".draw-broadcast")
    );
  } catch {
    return false;
  }
}

export function AppTorneoLive({ torneoId, intervaloMs = 60000 }: Props) {
  const router = useRouter();
  const ultimoRefresco = useRef(0);
  const agendado = useRef<number | null>(null);

  /* Un solo camino para refrescar, con agrupado y piso de tiempo. */
  const programar = useRef(() => {
    if (agendado.current !== null) return; // Ya hay un refresco en camino: la rafaga se agrupa aca.
    const desdeElUltimo = Date.now() - ultimoRefresco.current;
    const espera = Math.max(AGRUPAR_MS, ESPERA_MINIMA_MS - desdeElUltimo);
    agendado.current = window.setTimeout(() => {
      agendado.current = null;
      // No se pide la pantalla en medio de un pago, una carga de resultado o un vivo.
      if (hayUnFlujoEnCurso()) return;
      ultimoRefresco.current = Date.now();
      router.refresh();
    }, espera);
  }).current;

  useEffect(() => {
    // Sin torneo a la vista, no se abre ningun canal.
    if (!torneoId) return;

    let activo = true;
    let quitar: (() => void) | null = null;

    (async () => {
      try {
        const { createSupabaseBrowserClient } = await import("@/lib/supabase/browser");
        const supabase = createSupabaseBrowserClient();
        const canal = supabase
          .channel(`app-torneo-vivo-${torneoId}`)
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "matches", filter: `tournament_id=eq.${torneoId}` },
            () => programar()
          )
          .subscribe();

        // Se desmonto mientras se importaba el cliente: se cierra el canal recien creado para no
        // dejarlo huerfano (y para que un remontaje no sume un canal duplicado).
        if (!activo) {
          void supabase.removeChannel(canal);
          return;
        }
        quitar = () => {
          void supabase.removeChannel(canal);
        };
      } catch {
        /* Sin Supabase configurado o sin Realtime queda el respaldo por intervalo. No hay nada que
           avisarle a la persona: la pantalla se sigue actualizando, solo que mas despacio. */
      }
    })();

    return () => {
      activo = false;
      quitar?.();
    };
  }, [torneoId, programar]);

  useEffect(() => {
    // Sin torneo a la vista tampoco corre el respaldo: no hay nada que mantener al dia.
    if (!torneoId) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") programar();
    }, intervaloMs);
    return () => window.clearInterval(id);
  }, [torneoId, intervaloMs, programar]);

  useEffect(
    () => () => {
      if (agendado.current !== null) window.clearTimeout(agendado.current);
    },
    []
  );

  // No dibuja nada: es una señal, no una parte de la pantalla.
  return null;
}
