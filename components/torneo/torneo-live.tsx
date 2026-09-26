"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * EL LATIDO DEL PORTAL
 *
 * QUE HACE
 *
 * Escucha los cambios de los partidos del torneo y vuelve a pedir la pantalla al servidor. La tabla
 * y el fixture se actualizan solos: el organizador carga un gol desde la cancha y quien esta
 * mirando el portal lo ve sin recargar.
 *
 * LA DECISION QUE IMPORTA: AVISA, NO CALCULA
 *
 * Lo facil seria traer los partidos por Realtime y recalcular la tabla en el navegador. Seria un
 * error. La tabla la calcula `lib/standings.ts` en el servidor, y es la misma que decide que equipo
 * pasa de ronda: si el navegador recalculara por su cuenta, habria una tercera implementacion del
 * calculo -ademas de la del portal- y volveriamos al problema que acabamos de sacar. Y esa copia no
 * se probaria nunca, porque solo corre en el navegador de quien mira.
 *
 * Asi que Realtime aca es UNA SEÑAL, no una fuente de datos: llega un cambio, se llama a
 * `router.refresh()`, y el servidor vuelve a renderizar con los datos frescos. El calculo sigue
 * viviendo en un solo lugar.
 *
 * POR QUE UN RESPALDO POR INTERVALO
 *
 * `router.refresh()` es barato pero no es gratis, y Realtime depende de que la tabla este publicada
 * y de que las politicas de lectura la dejen pasar. Si alguna de las dos cosas no esta, la pantalla
 * se quedaria muda sin avisar. El intervalo es la red abajo del trapecio: corre aunque Realtime no
 * enganche. Y solo refresca si la pestaña esta visible, para no gastar bateria de fondo.
 */

type Props = {
  torneoId: string;
  /** Cada cuanto se refresca si nadie avisa. */
  intervaloMs?: number;
};

/** Cuanto se espera entre dos refrescos seguidos, aunque lleguen diez avisos juntos. */
const ESPERA_MINIMA_MS = 3000;

export function TorneoLive({ torneoId, intervaloMs = 60000 }: Props) {
  const router = useRouter();
  const [conectado, setConectado] = useState(false);
  const ultimoRefresco = useRef(0);

  /* Un solo camino para refrescar, con un piso de tiempo: sin esto, cargar un acta con diez
     eventos dispararia diez renders del servidor seguidos. */
  const refrescar = useRef(() => {
    const ahora = Date.now();
    if (ahora - ultimoRefresco.current < ESPERA_MINIMA_MS) return;
    ultimoRefresco.current = ahora;
    router.refresh();
  }).current;

  useEffect(() => {
    let desmontado = false;
    let limpiar: (() => void) | null = null;

    (async () => {
      try {
        const { createSupabaseBrowserClient } = await import("@/lib/supabase/browser");
        const supabase = createSupabaseBrowserClient();
        const canal = supabase
          .channel(`torneo-vivo-${torneoId}`)
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "matches", filter: `tournament_id=eq.${torneoId}` },
            () => refrescar()
          )
          .subscribe((estado) => {
            if (!desmontado) setConectado(estado === "SUBSCRIBED");
          });

        limpiar = () => {
          setConectado(false);
          void supabase.removeChannel(canal);
        };
      } catch {
        /* Sin Supabase configurado o sin Realtime, queda el intervalo. No hay nada que avisar
           al usuario: la pantalla se sigue actualizando, solo que mas despacio. */
      }
    })();

    return () => {
      desmontado = true;
      limpiar?.();
    };
  }, [torneoId, refrescar]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") refrescar();
    }, intervaloMs);
    return () => window.clearInterval(id);
  }, [intervaloMs, refrescar]);

  return (
    <p className="tv-nota" role="status">
      <span aria-hidden="true" className={conectado ? "tv-vivo-punto" : undefined} />{" "}
      {conectado ? "Resultados en vivo" : "Se actualiza solo"}
    </p>
  );
}
