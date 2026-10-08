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
          SOLO EL LOGO, Y ABAJO UNA SOLA PALABRA: "Suscribirse".

          Pedido del dueño, 08/10/2026: "lo que tiene que ser es el boton: solamente el logo de YouTube
          y el logo de Kick, y de abajo que diga 'suscribirse'".

          POR QUE ES MEJOR QUE LO QUE HABIA, y no solo porque lo pidio: la plataforma ya la dice el
          LOGO -un triangulo rojo y una K verde no necesitan que nadie escriba "YouTube" y "Kick"
          debajo-, asi que el texto de la plataforma era repetir lo que ya estaba dicho, en el lugar
          donde el ojo ya habia leido. Y quitar esa linea es lo que permite que los dos digan
          EXACTAMENTE lo mismo: una sola palabra, igual en los dos, que es lo que los hace leerse como
          un par y no como dos cosas distintas.

          LA HISTORIA QUE ESTO CIERRA. El 07/10/2026 el dueño dijo, mirando su telefono: "uno dice 'ya
          lo abrimos', y el otro dice 'no, no, no'. O sea, no comprendo lo que dicen". Los recuadros
          tenian un texto fijo cada uno y YouTube ademas cambiaba el suyo despues de tocarlo, asi que
          quedaban dos formas distintas de contar lo mismo. Despues se probo con la accion arriba y la
          plataforma abajo, y el dueño volvio a pedir menos: solo el logo y una palabra. Menos texto,
          menos formas de leerse distinto.

          EL ESTADO DE "YA ESTUVE" SIGUE, COMO ANILLO. No se cuenta con palabras encima del boton
          -que era justamente lo que confundia-, sino con un anillo que no ocupa lugar ni cambia el
          texto. Y sigue sin prometer de mas: la app NO puede verificar una suscripcion -no existe API
          para suscribir a otro-, asi que el anillo marca que abriste el canal, no que estas suscripto.

          NOTA PARA QUIEN LEA EL CODIGO: en YouTube la accion se llama "suscribirse" y en Kick
          "seguir". Se unifico en "Suscribirse" por pedido explicito del dueño: una sola palabra para
          los dos es lo que hace que se lean como un par. Si algun dia se quiere el termino propio de
          cada plataforma, es cambiar este texto y nada mas.
        */}
        {/*
          EL LOGO ES EL BOTON, Y LA PALABRA VA POR DEBAJO Y AFUERA.

          Pedido del dueño: "el logo de YouTube tiene que ser el boton. 'Suscribirse' no tiene que
          estar dentro del boton... la palabra 'suscribirse' debe estar por debajo del boton".

          Antes el enlace abarcaba las dos cosas, asi que la palabra tambien era tocable y el boton
          medía lo que mide la tarjeta entera. Ahora el enlace es SOLO el logo -lo que se toca es lo
          que se ve- y la palabra queda debajo como etiqueta, fuera del area que dispara la accion.
          Es lo que hace que se lea "este logo es un boton" en vez de "esta tarjeta tiene texto".
        */}
        <div className={`seguinos__canal seguinos__canal--youtube${followed ? " is-visto" : ""}`}>
          <a
            className="seguinos__logo seguinos__logo--youtube"
            href={fulbitoYouTubeSubscribeUrl}
            onClick={markFollowed}
            rel="noreferrer"
            target="_blank"
            aria-label="Suscribite al canal de Fulbito en YouTube"
          >
            <span className="seguinos__mark">
              <YouTubeLogo size={38} />
            </span>
          </a>
          <span className="seguinos__copy">
            <strong>Suscribirse</strong>
          </span>
        </div>
        <div className="seguinos__canal seguinos__canal--kick">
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
          </a>
          <span className="seguinos__copy">
            <strong>Suscribirse</strong>
          </span>
        </div>
      </div>
    </section>
  );
}
