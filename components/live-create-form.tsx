"use client";

import { LoaderCircle, RadioTower } from "lucide-react";
import type { FormEvent, ReactNode } from "react";

import { KickLogo, YouTubeLogo } from "@/components/torneo/canales-de-fulbito";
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
      {/*
        LOS DOS BOTONES, Y NINGUN LINK QUE PEGAR.

        El dueno lo pidio asi el 07/10/2026: "no hace falta poner link del live, no hace falta nada.
        Presionando, salia directamente la transmision en nuestro canal". Antes habia una pregunta
        -"¿Por donde sale el video?"- con CINCO botones debajo: canal oficial, "ya lo estoy
        transmitiendo", YouTube, Kick y Otra red. Elegir "YouTube" ahi NO queria decir salir por nuestro
        canal de YouTube: queria decir "voy a pegar mi propio link de YouTube". Confundir esas dos cosas
        era el error, y terminaba pidiendo un link que no hacia falta.

        Ahora YouTube y Kick son lo que la persona espera: SALIR POR NUESTRO CANAL, en YouTube o en Kick,
        sin pegar nada. El video sale por el puente, y al reservar llega la direccion y la clave.

        El que si transmite por otro lado -su propio canal, TikTok, Facebook- tiene su boton aparte, y
        recien ahi aparece el campo del link. Deja de ser el camino principal sin dejar de existir.
      */}
      <p className="live-choice-question">¿Por dónde sale el video?</p>
      <div className="live-channel-switch">
        <button
          className={mode === "official_auto" && provider === "youtube" ? "is-active" : ""}
          onClick={() => {
            onChangeMode("official_auto");
            onChangeProvider("youtube");
          }}
          type="button"
        >
          <span className="live-channel-switch__logo" aria-hidden="true">
            <YouTubeLogo size={22} />
          </span>
          <span className="live-channel-switch__texto">
            <strong>YouTube</strong>
            <small>Sale por el canal de Fulbito</small>
          </span>
        </button>
        <button
          className={mode === "official_auto" && provider === "kick" ? "is-active" : ""}
          onClick={() => {
            onChangeMode("official_auto");
            onChangeProvider("kick");
          }}
          type="button"
        >
          <span className="live-channel-switch__logo" aria-hidden="true">
            <KickLogo size={22} />
          </span>
          <span className="live-channel-switch__texto">
            <strong>Kick</strong>
            <small>Sale por el canal de Fulbito</small>
          </span>
        </button>
      </div>
      {/*
        ACA ESTABAN EL BOTON DEL LINK Y SU CAMPO. EL DUENO LOS SACO CON UNA PREGUNTA.

        "El boton dorado 'Transmito por otro canal y pego el link': ¿para que esta?" Y despues: "¿por que es
        asi si el amistoso no lo pide?". La respuesta es que era un resto. Cuando nacio este panel, pegar el
        link era la UNICA forma de transmitir -el puente llego despues-, asi que todo el formulario se armo
        alrededor del link. Cuando el puente paso a ser el camino normal, el link quedo como una puerta de al
        lado que ya nadie necesitaba, puesta en el lugar mas visible y ofreciendo el error.

        El amistoso nunca lo tuvo: se elige YouTube o Kick y sale. El torneo ahora hace lo mismo.

        De aquel camino solo queda la linea de abajo, que dice por donde sale el video.
      */}
      <p className="live-provider-note">{notaDeLaEleccion}</p>
      <input name="title" placeholder="Titulo del vivo" defaultValue={defaultTitle} />
      {/*
        ACA ESTABAN EL SPONSOR Y LA VISIBILIDAD (PUBLICO / NO LISTADO / PRIVADO). SE FUERON LOS DOS.

        El dueno lo definio el 07/10/2026: "todos los partidos se van a transmitir de forma publica... saquemos
        esa parte: publico-privado. El sponsor, nosotros ponemos sponsor. Asi que no, tampoco damos opcion a
        exponer".

        Y el motivo no es de diseno, es de fondo: las transmisiones de torneo salen por NUESTRO canal -el de
        YouTube o el de Kick-, asi que son publicas por definicion. Una transmision en nuestro canal no puede
        ser privada. Ofrecer la opcion era prometer algo que el canal no puede cumplir, y dejaba al que filma
        creyendo que habia elegido no exponerse.

        Quien filma sigue siendo el responsable de la filmacion: eso se declara aparte, en la seguridad, y
        queda registrado.

        El sponsor lo pone Fulbito. No se le pide al organizador ni se expone el de nadie.

        El servidor no los necesita: la visibilidad se deriva de la declaracion de seguridad
        (`decideStreamSafety`) y el sponsor vacio queda en null.
      */}
      {safetyFields}
      <textarea name="description" placeholder="Notas internas o descripcion corta" rows={2} />
      <button disabled={busy} type="submit">
        {busy ? <LoaderCircle className="button-spinner" size={16} /> : <RadioTower size={16} />}
        {mode === "official_auto" ? "Reservar canal oficial" : "Guardar link en vivo"}
      </button>
    </form>
  );
}
