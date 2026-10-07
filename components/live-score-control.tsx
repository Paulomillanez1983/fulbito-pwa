"use client";

import { useEffect, useState } from "react";
import { RadioTower } from "lucide-react";
import { liveScoreWindowState } from "@/lib/live-score";

/**
 * Bloque corto de marcador en vivo: cada equipo con su boton de mas y su boton de menos.
 *
 * Dos toques por gol: el que maneja el partido toca "+" cuando entra un gol y el marcador queda
 * guardado al instante, sin revision del administrador. Si se cargo un gol de mas, el boton de
 * menos lo saca; el marcador nunca baja de cero.
 *
 * El candado no vive solo aca: la ventana (45 minutos antes del horario y hasta 4 horas despues
 * del inicio) se recalcula cada 30 segundos para que el bloque se cierre solo, y el endpoint
 * vuelve a chequearla del lado del servidor. Pasada la ventana nadie carga goles por este camino,
 * porque si no cualquier capitan podria cambiar un resultado viejo y dar vuelta la tabla.
 */

type LiveScoreControlProps = {
  // Un amistoso o un partido de torneo: cambia a que endpoint se manda el gol.
  kind: "friendly" | "tournament";
  matchId: string;
  homeLabel: string;
  awayLabel: string;
  homeScore?: number | null;
  awayScore?: number | null;
  scheduledAt?: string | null;
  status?: string | null;
  resultLockedAt?: string | null;
  // Permiso del que mira la pantalla. El endpoint lo vuelve a validar con la sesion.
  canLoad: boolean;
};

function currentScore(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

export function LiveScoreControl({
  kind,
  matchId,
  homeLabel,
  awayLabel,
  homeScore,
  awayScore,
  scheduledAt,
  status,
  resultLockedAt,
  canLoad
}: LiveScoreControlProps) {
  const [home, setHome] = useState(currentScore(homeScore));
  const [away, setAway] = useState(currentScore(awayScore));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // La hora se resuelve despues del montaje: el servidor y el navegador pueden ver minutos
  // distintos y el marcador se dibujaria distinto en cada lado.
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setHome(currentScore(homeScore));
    setAway(currentScore(awayScore));
  }, [homeScore, awayScore]);

  const windowState = liveScoreWindowState({ scheduledAt, status, resultLockedAt }, nowMs ?? 0);
  if (!canLoad || nowMs === null) return null;

  /*
    UN REGISTRO YA CERRADO NO SE DIBUJA.

    MEDIDO EN EL TELEFONO EL 07/10/2026, en el amistoso BN15 3-0 CRK ya terminado: este bloque media 206 px
    y mostraba "MARCADOR EN VIVO / 3 - 0" con los botones + y - dibujados -apagados, pero con el mismo
    aspecto que cuando funcionan-. El texto de arriba decia, con todas las letras, "el marcador en vivo no
    se edita": o sea que la pantalla mostraba un control y avisaba en la linea de al lado que ese control
    no servia. Es lo que el dueño describio como "un formulario gigante" y, mas preciso, es una mentira de
    la interfaz: un boton que parece tocable y no lo es.

    POR QUE SE APAGA ENTERO Y NO SOLO LOS BOTONES. Cuando el resultado ya se cerro o el partido termino, el
    bloque no tiene NADA que decir: el marcador ya esta en el tablero de arriba -que es su lugar, ver la
    regla "un dato se dice una vez"-, y el motivo por el que no se edita no le sirve a nadie, porque no hay
    ninguna accion que la persona pueda tomar. Explicar por que no se puede hacer algo que ya no se espera
    que hagas es ruido.

    NO SE PIERDE NINGUNA FUNCION, y se puede demostrar: `touch()` -el unico camino que escribe- arranca con
    `if (busy || !windowState.open) return;`, y el endpoint vuelve a chequear la ventana del lado del
    servidor. Con `resultLockedAt` puesto o con el partido en `final`, `windowState.open` es SIEMPRE falso
    por las dos primeras guardas de `liveScoreWindowState`. O sea que este bloque, en ese estado, ya era
    inerte: no se saca una capacidad, se saca el dibujo de una capacidad que no estaba.

    Y LOS OTROS CIERRES SI SE SIGUEN MOSTRANDO: "se habilita 45 minutos antes", "la ventana ya cerro", "no
    tiene horario", "esta cancelado". Esos SI informan, porque le dicen al que maneja el partido cuando va
    a poder cargar. Lo unico que se apaga es el cierre definitivo, que no espera nada de nadie.
  */
  const registroCerrado = Boolean(resultLockedAt) || status === "final";
  if (registroCerrado) return null;

  async function touch(slot: "home" | "away", delta: 1 | -1) {
    if (busy || !windowState.open) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/live/score", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(kind === "friendly" ? { friendlyMatchId: matchId, slot, delta } : { matchId, slot, delta })
      });
      const result = await response.json() as { score?: { home: number; away: number }; reason?: string; error?: string };
      if (!response.ok || !result.score) throw new Error(result.error || "No se pudo guardar el gol.");
      setHome(currentScore(result.score.home));
      setAway(currentScore(result.score.away));
      setMessage(result.reason ?? "Marcador actualizado.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo guardar el gol.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="live-score-control" aria-label="Marcador en vivo del partido">
      <header>
        <RadioTower size={16} />
        <div>
          <span>Marcador en vivo</span>
          <strong>{home} - {away}</strong>
          <small>
            {windowState.open
              ? "Un toque suma un gol. El botón de menos corrige un gol de más."
              : windowState.reason}
          </small>
        </div>
      </header>
      <div className="live-score-control__teams">
        <div className="live-score-control__team">
          <span>{homeLabel}</span>
          <em>{home}</em>
          {/* Los botones, SOLO con la ventana abierta. Cerrada pero informativa -todavia no empezo, o ya
              cerro- el bloque queda como renglon: dice el marcador y cuando se habilita, que es lo unico
              que le sirve al que va a cargar. Un boton apagado no informa: confunde. */}
          {windowState.open ? (
            <div className="live-score-control__buttons">
              <button
                aria-label={`Sumar un gol a ${homeLabel}`}
                disabled={busy}
                onClick={() => void touch("home", 1)}
                type="button"
              >
                +
              </button>
              <button
                aria-label={`Restar un gol a ${homeLabel}`}
                disabled={busy || home <= 0}
                onClick={() => void touch("home", -1)}
                type="button"
              >
                −
              </button>
            </div>
          ) : null}
        </div>
        <div className="live-score-control__team">
          <span>{awayLabel}</span>
          <em>{away}</em>
          {windowState.open ? (
            <div className="live-score-control__buttons">
              <button
                aria-label={`Sumar un gol a ${awayLabel}`}
                disabled={busy}
                onClick={() => void touch("away", 1)}
                type="button"
              >
                +
              </button>
              <button
                aria-label={`Restar un gol a ${awayLabel}`}
                disabled={busy || away <= 0}
                onClick={() => void touch("away", -1)}
                type="button"
              >
                −
              </button>
            </div>
          ) : null}
        </div>
      </div>
      {message ? <p className="console-message">{message}</p> : null}
    </section>
  );
}
