/**
 * El boton de la invitacion: una DECISION, no una cuenta regresiva.
 *
 * ANTES SE LLEVABA SOLO. Este componente tenia un `setTimeout` que a los 650 ms hacia
 * `location.replace("/?invite=<code>")`. Quien recibe una invitacion —muchas veces sin la app instalada
 * y sin cuenta, llegando de un mensaje de WhatsApp— no alcanzaba a leer quien lo invitaba ni a que
 * equipo: la pantalla se iba sola. La invitacion se comportaba como un cartel en la ruta. Y el que
 * alcanzaba a leer, igual era arrastrado.
 *
 * AHORA ESPERA A QUE LA PERSONA TOQUE. El flujo real no cambia: el enlace apunta al mismo lugar y la
 * invitacion se acepta tocando. Lo unico que cambia es QUIEN decide cuando.
 *
 * POR QUE YA NO ES UN COMPONENTE DE CLIENTE. Sin el temporizador no queda nada interactivo: era el
 * primer archivo que se descargaba en la pantalla mas fria de la app (alguien que abre un enlace por
 * primera vez, con datos moviles y sin nada en cache). Sacarle el JavaScript es la mejora mas barata
 * que se puede hacer aca.
 */
/*
  LA DIRECCION DE LA INVITACION, EN UN SOLO LUGAR (10/10/2026).

  Sale de aca y no escrita a mano en cada lado porque ahora la usan dos: el boton y la placa. La placa es
  la imagen que se ve primero —la misma que muestra el mensaje de WhatsApp— y adentro tiene dibujado un
  boton que dice "Abrir Invitacion". Ese boton es parte de la ilustracion: no se puede tocar.

  Medido con el dueño: tocaba la placa, no pasaba nada, y daba por hecho que la invitacion estaba rota.
  Por eso la placa entera ahora es el enlace, con la misma direccion que el boton.
*/
export function hrefDeInvitacion(code: string) {
  return `/?invite=${encodeURIComponent(code)}`;
}

export function InviteLandingRedirect({ code, label }: { code: string; label: string }) {
  return (
    <a className="invite-landing__button" href={hrefDeInvitacion(code)}>
      {label}
    </a>
  );
}
