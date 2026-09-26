import type { Metadata } from "next";
import Link from "next/link";
import { DeleteAccountPanel } from "@/components/delete-account-panel";

/**
 * LA PAGINA PUBLICA DEL BORRADO DE CUENTA
 *
 * Esta direccion es la que Google Play pide declarar en "Seguridad de datos" para una app que
 * permite crear cuenta. Tiene que: poder leerse SIN iniciar sesion, decir paso a paso como se
 * pide el borrado, y decir con precision que se borra y que se conserva. Es la parte que el
 * revisor va a leer si algo no le cierra, asi que el detalle incomodo va escrito, no escondido.
 */

export const metadata: Metadata = {
  title: "Eliminar tu cuenta | Fulbito Arena",
  description:
    "Como borrar tu cuenta de Fulbito Arena y los datos asociados: que se elimina, que se conserva por obligacion legal y cuanto tarda.",
  robots: { index: true, follow: true }
};

const updatedAt = "26 de septiembre de 2026";

export default function DeleteAccountPage() {
  return (
    <main className="legal-page">
      <section className="legal-document">
        <Link className="legal-back" href="/">
          Volver a Fulbito
        </Link>
        <p className="legal-kicker">Fulbito Arena</p>
        <h1>Eliminar tu cuenta</h1>
        <p className="legal-updated">Ultima actualizacion: {updatedAt}</p>

        <p>
          En esta pagina podes borrar tu cuenta de Fulbito Arena y pedir la eliminacion de los datos asociados. Funciona
          sin iniciar sesion, para que puedas leerla incluso si perdiste el acceso a tu cuenta de Google.
        </p>

        <DeleteAccountPanel />

        <h2>1. Como pedir el borrado desde la app</h2>
        <p>
          Es el camino mas rapido y no depende de nadie:
        </p>
        <ol>
          <li>Entra a Fulbito con tu cuenta de Google.</li>
          <li>Abre el menu de tu cuenta, arriba a la derecha.</li>
          <li>Entra a <strong>Eliminar mi cuenta</strong>.</li>
          <li>Escribi la palabra <strong>ELIMINAR</strong> y confirma. La cuenta se borra en ese momento.</li>
        </ol>

        <h2>2. Como pedirlo si no podes entrar</h2>
        <p>
          Si perdiste el acceso a tu cuenta de Google, o preferis que lo hagamos nosotros, escribi al soporte dentro de la
          app o al canal oficial de atencion administrativa que Fulbito informa en la pagina de{" "}
          <Link href="/contacto">Contacto</Link>. En el pedido decinos el correo con el que te registraste.
        </p>

        <h2>3. Que se borra</h2>
        <p>
          Al borrar la cuenta se elimina tu cuenta de acceso y todo lo que cuelga de ella:
        </p>
        <ul>
          <li>Tu perfil: nombre, correo electronico, foto y direcciones de correo asociadas.</li>
          <li>Tu ficha de jugador: dorsal, posicion, apodo y estadisticas.</li>
          <li>Tu pertenencia a equipos y planteles, tus roles y tus permisos.</li>
          <li>Las invitaciones que enviaste, tus amistosos y tus bloqueos.</li>
          <li>Tus beneficios Pro y el estado de tu cuenta.</li>
          <li>Tus avisos, tus preferencias de notificacion y los datos de tus dispositivos para notificaciones push.</li>
          <li>Tus pedidos de pago, los mensajes de esos pedidos y los comprobantes que hayas enviado.</li>
          <li>Tus tickets y mensajes de soporte.</li>
          <li>Las opiniones que publicaste sobre la app.</li>
          <li>La constancia de que aceptaste los terminos y la politica de privacidad.</li>
          <li>Los archivos que subiste con tu cuenta: foto de jugador, escudo de equipo, fotos de cancha y de tienda, y comprobantes de pago.</li>
        </ul>

        <h2>4. Que se conserva, y por que</h2>
        <p>
          Hay cosas que no se borran, y las escribimos todas aca en vez de que las descubras despues. En todos los casos
          queda el registro, nunca tu nombre: el vinculo con tu cuenta se corta.
        </p>
        <ul>
          <li>
            <strong>Lo que creaste para otros.</strong> Si armaste un equipo, una cancha, una tienda o un torneo, ese
            contenido sigue publicado con sus datos, sus fotos y su historial. Esta hecho para que otros jueguen, y
            borrarlo dejaria a esos otros sin su torneo. Lo que se va es quien lo creo.
          </li>
          <li>
            <strong>Publicaciones, sorteos y documentos de torneo.</strong> Quedan como parte publica de la competencia,
            sin autoria.
          </li>
          <li>
            <strong>Moderacion y respuestas.</strong> Si ocultaste o respondiste una opinion como administrador, esa
            moderacion queda: deshacerla al borrar tu cuenta volveria a publicar una resena que se decidio ocultar.
          </li>
          <li>
            <strong>Registros tecnicos y de seguridad.</strong> Algunas marcas de auditoria -quien valido un resultado,
            quien aprobo un anuncio, quien bloqueo a alguien- quedan sin nombre, para no romper el historial del torneo.
          </li>
        </ul>
        <p>
          Ninguna de estas cosas te identifica ni permite volver a contactarte, y no se usan para nada mas que sostener el
          historial de lo que otros siguen usando.
        </p>

        <h2>5. Cuanto tarda</h2>
        <p>
          Si lo haces vos desde la app, el borrado es inmediato: se elimina en el momento en que confirmas. Si el pedido
          llega por soporte porque no podes entrar, se resuelve a la brevedad y te confirmamos cuando este hecho, al correo
          desde el que escribiste.
        </p>

        <h2>6. Antes de borrar</h2>
        <p>
          El borrado no se puede deshacer. Antes de confirmarlo, revisa si tenes algo a tu nombre que otros esten usando
          -un equipo, una cancha, un torneo-: eso va a seguir publicado sin vos, asi que conviene dejar a alguien a cargo
          primero.
        </p>

        <nav className="legal-nav">
          <Link href="/privacidad">Politica de privacidad</Link>
          <Link href="/terminos">Terminos y condiciones</Link>
          <Link href="/responsabilidad">Aviso de responsabilidad</Link>
        </nav>
      </section>
    </main>
  );
}
