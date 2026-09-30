"use client";

import { LoaderCircle, RadioTower } from "lucide-react";
import type { FormEvent, ReactNode } from "react";

import { fulbitoKickChannelUrl } from "@/lib/live-channels";
import { streamProviderLabel } from "@/lib/streaming";
import type { LiveStreamMode, LiveStreamProvider } from "@/lib/types";

type LiveCreateMode = Extract<LiveStreamMode, "external_link" | "official_auto">;

/**
 * EL FORMULARIO DEL VIVO, EN SU PROPIO ARCHIVO.
 *
 * Estaba adentro de `arena-experience.tsx`, que tiene un tope de peso que no se puede pasar y que ademas
 * tiene que seguir bajando (varias pruebas lo cuidan). Sacarlo de ahi no cambia nada de lo que se ve: el
 * formulario queda igual, con los mismos nombres de campo, las mismas opciones y los mismos textos.
 *
 * El bloque de seguridad del vivo llega como hijo (`safetyFields`): lo sigue armando la pantalla, asi el
 * aviso de menores y su casilla no se mudan de lugar.
 */
export function LiveCreateForm(props: {
  busy: boolean;
  defaultTitle: string;
  mode: LiveCreateMode;
  onChangeMode: (mode: LiveCreateMode) => void;
  onChangeProvider: (provider: LiveStreamProvider) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  provider: LiveStreamProvider;
  safetyFields: ReactNode;
}) {
  const { busy, defaultTitle, mode, onChangeMode, onChangeProvider, onSubmit, provider, safetyFields } = props;

  /**
   * QUE SIGNIFICA LA ELECCION, EN UNA LINEA Y SIN SIGLAS.
   *
   * El formulario tenia dos preguntas encimadas -de donde sale el video y por que proveedor- y la
   * segunda aparecia en un solo modo, asi que no habia forma de saber que pasaba con cada opcion. Esta
   * linea lo dice: por donde sale el video, que hace Fulbito y que hay que pegar.
   */
  const notaDeLaEleccion = mode === "official_auto"
    ? provider === "kick"
      ? "Sale por el canal de Kick de Fulbito. Al reservar, Fulbito te da la direccion y la clave para salir al aire."
      : "Sale por el canal de YouTube de Fulbito: se crea la transmision y al reservar te da la direccion y la clave."
    : provider === "external"
      ? "Pega cualquier link publico del vivo (TikTok, Facebook, Instagram o tu propia pagina). Fulbito no aloja video."
      : provider === "kick"
        ? "Pega el link de tu canal de Kick. Si vas a transmitir desde el telefono, usa el boton de transmision del partido."
        : "Pega el link del vivo o del replay en YouTube. Fulbito no aloja video: ordena el partido, el overlay, los momentos y el link para compartir.";

  return (
    <form className="live-create-form" onSubmit={onSubmit}>
      {/* Camino directo. Antes, para transmitir por el canal de Fulbito habia que adivinar
          que primero se elige "Canal oficial" en un selector, tildar una casilla y recien
          despues reservar. Este boton deja el canal oficial elegido y explica que sigue. */}
      <button
        className={`live-fast-path${mode === "official_auto" ? " is-active" : ""}`}
        onClick={() => onChangeMode("official_auto")}
        type="button"
      >
        <RadioTower size={16} />
        <span>
          <strong>Transmitir en Fulbito TV</strong>
          <small>Sale por el canal de Fulbito, desde cualquier lado. Sin cargar links.</small>
        </span>
      </button>
      {/* UNA SOLA ELECCION, Y EXPLICADA.
          Antes habia dos preguntas encimadas y la segunda solo se mostraba en un modo, asi que en
          "Canal oficial" el proveedor elegido no cambiaba nada: se pedia Kick y salia YouTube igual.
          Ahora el proveedor se elige siempre y cada combinacion se explica sola. */}
      <p className="live-choice-question">¿Por dónde sale el video?</p>
      <div className="live-mode-switch">
        <button className={mode === "official_auto" ? "is-active" : ""} onClick={() => onChangeMode("official_auto")} type="button">Fulbito TV (canal oficial)</button>
        <button className={mode === "external_link" ? "is-active" : ""} onClick={() => onChangeMode("external_link")} type="button">Ya lo estoy transmitiendo</button>
      </div>
      <div className="live-provider-switch" aria-label="Proveedor de transmision">
        {(["youtube", "kick", "external"] as LiveStreamProvider[]).map((item) => (
          <button
            className={provider === item ? "is-active" : ""}
            key={item}
            onClick={() => onChangeProvider(item)}
            type="button"
          >
            {streamProviderLabel(item)}
          </button>
        ))}
      </div>
      <p className="live-provider-note">{notaDeLaEleccion}</p>
      <input name="title" placeholder="Titulo del vivo" defaultValue={defaultTitle} />
      {mode === "external_link" ? (
        <input
          name="watchUrl"
          placeholder={provider === "kick" ? `Link de tu canal de Kick, ejemplo ${fulbitoKickChannelUrl}` : provider === "youtube" ? "Link del vivo o del replay en YouTube" : "Link publico del vivo"}
        />
      ) : null}
      <div className="live-create-form__grid">
        <input name="sponsorName" placeholder="Sponsor opcional" />
        <select name="visibility" defaultValue="public">
          <option value="public">Publico</option>
          <option value="unlisted">No listado</option>
          <option value="private">Privado</option>
        </select>
      </div>
      {safetyFields}
      <textarea name="description" placeholder="Notas internas o descripcion corta" rows={2} />
      <button disabled={busy} type="submit">
        {busy ? <LoaderCircle className="button-spinner" size={16} /> : <RadioTower size={16} />}
        {mode === "official_auto" ? "Reservar canal oficial" : "Guardar link en vivo"}
      </button>
    </form>
  );
}
