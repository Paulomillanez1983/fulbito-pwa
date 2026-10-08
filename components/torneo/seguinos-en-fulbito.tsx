"use client";

/*
 * SEGUINOS: LOS DOS CANALES DE FULBITO, CON EL LOGO COMO BOTON.
 *
 * POR QUE ESTE ARCHIVO EXISTE
 *
 * Regla del dueno, 07/10/2026: "todo lo que vas a crear o mejorar para no superar los margenes,
 * siempre crees archivos aparte y los exportes en nuestra arena". La pantalla grande tiene tope de
 * 270.000 bytes (lo vigilan las pruebas de seguridad), asi que cada bloque nuevo nace en su archivo.
 *
 * QUE CAMBIA Y POR QUE
 *
 * Antes eran dos paneles grandes separados por una diagonal dorada, y adentro de cada uno un cartel
 * largo ("Suscribirse", "Ver canal") al lado del nombre del canal. Tres cosas peleando por la atencion
 * para pedir UN toque. El dueno lo pidio asi: "en vez del boton largo separado por una diagonal dorada
 * podemos buscar el logo de YouTube y la K de Kick y plasmarlos en la app para que al tocarlos se
 * suscriban directamente".
 *
 * Ahora el logo ES el boton. Se reconoce antes de leer -el color y la forma se procesan primero-, y el
 * texto quedo debajo, chico, para confirmar a donde lleva. Una accion por recuadro.
 *
 * ¿SE PUEDE SUSCRIBIR POR API?
 *
 * No. Y no es un olvido de las plataformas: dejar que un sitio externo suscriba a un usuario con un
 * toque seria un agujero de seguridad. Lo que existe es la API de LECTURA, para que el dueno del canal
 * vea sus propios suscriptores, no para suscribir a otros.
 *
 * Lo mas cerca que se puede estar -y es el estandar de facto- es el enlace con `?sub_confirmation=1`:
 * abre el canal con el dialogo de suscripcion YA desplegado, y la persona confirma con un toque. Por eso
 * los dos recuadros son enlaces y no botones: el toque final lo da la plataforma, no la app.
 */

import { fulbitoKickChannelUrl, fulbitoYouTubeSubscribeUrl } from "@/lib/live-channels";
import { KickLogo, YouTubeLogo, useYouTubeFollowState } from "@/components/torneo/canales-de-fulbito";

export function SeguinosEnFulbito() {
  const { followed, markFollowed } = useYouTubeFollowState();

  return (
    <section className="home-section seguinos" aria-label="Seguinos en los canales oficiales de Fulbito">
      {/* La frase va en el encabezado de la seccion, como en el resto de Inicio. Antes flotaba encima de
          los dos paneles y se superponia con los carteles de abajo; aca no puede tapar nada. */}
      <header className="home-section__head">
        <h3>Seguinos</h3>
        <small>Mirá tus partidos en nuestros canales oficiales.</small>
      </header>
      <div className="seguinos__logos">
        {/*
          LOS DOS RECUADROS DICEN LO MISMO, DE LA MISMA MANERA: una accion arriba y la plataforma
          abajo. "Suscribite / YouTube" y "Seguí el canal / Kick".

          EL DEFECTO QUE ESTO ARREGLA, contado por el dueño el 07/10/2026 sobre su propio telefono:
          "uno dice 'ya lo abrimos', y el otro dice 'no, no, no'. O sea, no comprendo lo que dicen".
          Los recuadros tenian UN texto fijo cada uno y, ademas, YouTube cambiaba el suyo despues de
          tocarlo -"✓ ya lo abrimos"-: quedaban dos formas distintas de contar lo mismo, y la que
          cambiaba no decia que hacia el boton. Ahora el texto del boton NUNCA cambia -dice siempre lo
          que va a pasar si lo tocas-, y el estado de "ya estuve" se cuenta con un anillo, no con
          palabras encima de un boton.

          Lo que sigue siendo cierto y no se promete de mas: la app NO puede verificar una
          suscripcion -no existe API para suscribir a otro-, asi que el estado no dice "ya estas
          suscripto" ni nada que la app no pueda saber. Solo marca que abriste el canal.
        */}
        <a
          className={`seguinos__logo seguinos__logo--youtube${followed ? " is-visto" : ""}`}
          href={fulbitoYouTubeSubscribeUrl}
          onClick={markFollowed}
          rel="noreferrer"
          target="_blank"
          aria-label="Suscribite al canal de Fulbito en YouTube"
        >
          <span className="seguinos__mark">
            <YouTubeLogo size={38} />
          </span>
          <span className="seguinos__copy">
            <strong>Suscribite</strong>
            <small>YouTube</small>
          </span>
        </a>
        <a
          className="seguinos__logo seguinos__logo--kick"
          href={fulbitoKickChannelUrl}
          rel="noreferrer"
          target="_blank"
          aria-label="Seguí el canal de Fulbito en Kick"
        >
          <span className="seguinos__mark">
            <KickLogo size={40} />
          </span>
          <span className="seguinos__copy">
            <strong>Seguí el canal</strong>
            <small>Kick</small>
          </span>
        </a>
      </div>
    </section>
  );
}
