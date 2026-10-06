"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { LoaderCircle, ShieldCheck, Video } from "lucide-react";
import { ReplayPlayer } from "@/components/replay-player";
import { estadoDelReplay } from "@/lib/live-evento";
import { getLiveEventEmbedUrl, getLiveEventProvider, getLiveEventWatchUrl } from "@/lib/streaming";
import type { LiveStreamEvent } from "@/lib/types";

/**
 * EL REPLAY DE UN AMISTOSO: VERLO, Y CARGARLO.
 *
 * POR QUE EXISTE ESTE ARCHIVO. Hasta hoy el unico lugar con formulario de replay era la pantalla de un
 * partido de torneo (`components/match-replay-panel.tsx`), porque su permiso exige que el partido sea
 * del torneo activo. Un amistoso no entraba nunca por ahi: el organizador podia haber transmitido y no
 * tenia donde pegar el enlace del video. El dueño lo resumio con sus palabras, el 06/10/2026: "los
 * amistosos no tienen replay, no van a tener replay". No era una decision: era que no habia donde.
 *
 * POR QUE NO REUSA EL PANEL DE TORNEO. Aquel arma su titulo con el partido, ofrece el overlay de OBS
 * (`/obs/<id>`, que solo existe para partidos de torneo) y lista los momentos del replay. Aca hay dos
 * cosas y nada mas: el video si esta, y el lugar donde pegarlo si no esta.
 *
 * POR QUE LEE POR SU CUENTA. La pantalla de un amistoso no recibe los vivos por props -el menu de
 * partidos arma ese mapa con los partidos de torneo-, asi que este bloque pide el suyo a
 * `/api/live/replay`, que busca por `match_id` y por `friendly_match_id`.
 *
 * VIVE EN SU PROPIO ARCHIVO, como las otras piezas, por el tope de peso que vigilan las pruebas: la
 * pantalla grande no crece.
 */
type FriendlyReplayProps = {
  canManage: boolean;
  matchId: string;
  title: string;
};

type RespuestaDelReplay = { event?: LiveStreamEvent | null; error?: string; label?: string };

async function leerReplay(matchId: string) {
  const respuesta = await fetch(`/api/live/replay?matchId=${encodeURIComponent(matchId)}`);
  if (!respuesta.ok) return null;
  return ((await respuesta.json()) as RespuestaDelReplay).event ?? null;
}

export function FriendlyReplay({ canManage, matchId, title }: FriendlyReplayProps) {
  const [evento, setEvento] = useState<LiveStreamEvent | null>(null);
  const [leyendo, setLeyendo] = useState(true);
  const [enlace, setEnlace] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    let vigente = true;
    setLeyendo(true);
    leerReplay(matchId)
      .then((encontrado) => {
        if (vigente) setEvento(encontrado);
      })
      .catch(() => {
        if (vigente) setEvento(null);
      })
      .finally(() => {
        if (vigente) setLeyendo(false);
      });
    return () => {
      vigente = false;
    };
  }, [matchId]);

  async function guardarElEnlace(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    setGuardando(true);
    setAviso("");
    try {
      const respuesta = await fetch("/api/live/replay", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ matchId, watchUrl: enlace })
      });
      const datos = (await respuesta.json()) as RespuestaDelReplay;
      if (!respuesta.ok) throw new Error(datos.error || "No se pudo guardar el replay.");
      /*
        Se vuelve a LEER en vez de confiar en lo que se mando: asi el reproductor aparece con la fila tal
        como quedo guardada -con su proveedor y su enlace normalizados por el servidor- y no con lo que
        creiamos haber mandado.
      */
      setEvento(await leerReplay(matchId));
      setEnlace("");
      setAviso(`Replay guardado (${datos.label ?? "enlace"}). Ya queda en este amistoso.`);
    } catch (error) {
      setAviso(error instanceof Error ? error.message : "No se pudo guardar el replay.");
    } finally {
      setGuardando(false);
    }
  }

  const estado = leyendo ? { etiqueta: "Buscando replay", tono: "empty" as const, url: null } : estadoDelReplay(evento);
  const hayVideo = Boolean(!leyendo && estado.tono === "replay" && estado.url);

  return (
    <section aria-busy={leyendo} aria-label="Replay del amistoso" className={`match-replay-panel match-replay-panel--${estado.tono}`}>
      <header>
        <div className="match-replay-title">
          <span>Replay del partido</span>
          <strong>{title}</strong>
        </div>
        <b>{estado.etiqueta}</b>
      </header>

      {hayVideo ? (
        <ReplayPlayer
          embedUrl={getLiveEventEmbedUrl(evento)}
          provider={getLiveEventProvider(evento)}
          sponsorName={evento?.sponsor_name}
          sponsorUrl={evento?.sponsor_url}
          subtitle={evento?.title ?? undefined}
          title={title}
          watchUrl={getLiveEventWatchUrl(evento)}
        />
      ) : (
        <>
          <div className="match-replay-empty">
            <Video size={20} />
            <div>
              <strong>{estado.tono === "invalid" ? "El enlace no esta disponible" : "Todavia no hay replay cargado"}</strong>
              <span>
                {canManage
                  ? "Pega abajo el enlace del vivo que ya se jugo y queda guardado en este amistoso."
                  : "El organizador carga el video cuando queda listo. Mientras tanto podes ver el resultado y las alineaciones."}
              </span>
            </div>
          </div>
          {canManage ? (
            <form className="replay-clip-form" onSubmit={guardarElEnlace}>
              <div>
                <input
                  aria-label="Enlace del vivo que ya se jugo"
                  name="watchUrl"
                  onChange={(input) => setEnlace(input.target.value)}
                  placeholder="https://kick.com/... o https://www.youtube.com/watch?v=..."
                  required
                  type="url"
                  value={enlace}
                />
              </div>
              <button disabled={guardando} type="submit">
                {guardando ? <LoaderCircle className="button-spinner" size={15} /> : <Video size={15} />}
                Guardar replay
              </button>
              {aviso ? <span role="status">{aviso}</span> : null}
            </form>
          ) : null}
        </>
      )}

      {canManage ? null : (
        <footer>
          <span className="match-replay-permission">
            <ShieldCheck size={15} />
            Solo el organizador puede cargar el replay.
          </span>
        </footer>
      )}
    </section>
  );
}
