import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terminos y Condiciones | Fulbito Arena",
  description: "Reglas de uso de Fulbito Arena para usuarios, equipos, canchas, organizadores, sponsors y administradores."
};

const updatedAt = "7 de julio de 2026";

export default function TermsPage() {
  return (
    <main className="legal-page">
      <section className="legal-document">
        <Link className="legal-back" href="/">Volver a Fulbito</Link>
        <p className="legal-kicker">Fulbito Arena</p>
        <h1>Terminos y Condiciones</h1>
        <p className="legal-updated">Ultima actualizacion: {updatedAt}</p>

        <p>
          Estos Terminos regulan el uso de Fulbito Arena, una plataforma tecnologica para gestionar equipos, canchas, torneos, amistosos, invitaciones,
          fichas, resultados, publicidad, soporte y beneficios comerciales.
        </p>

        <h2>1. Aceptacion</h2>
        <p>
          Al crear una cuenta, iniciar sesion con Google, cargar datos, subir imagenes, crear equipos, registrar canchas, organizar torneos, aceptar
          invitaciones o usar cualquier funcion de Fulbito, aceptas estos Terminos y la Politica de Privacidad.
        </p>

        <h2>2. Cuenta y uso correcto</h2>
        <p>
          El usuario debe brindar informacion verdadera, mantener el control de su cuenta y no usar Fulbito para fraude, spam, suplantacion, acoso,
          contenido ilegal, imagenes sin permiso, manipulacion de resultados o cualquier uso que afecte a otros usuarios o al servicio.
        </p>

        <h2>3. Roles dentro de la app</h2>
        <p>
          Un usuario puede actuar como jugador, capitan, organizador, dueno de cancha, sponsor, veedor o administrador, segun los permisos y beneficios
          habilitados. Fulbito puede revisar, aprobar, rechazar, suspender o limitar funciones cuando detecte inconsistencias o abuso.
        </p>

        <h2>4. Canchas</h2>
        <p>
          Las canchas que se registran deben cargar informacion real y, cuando se solicite, demostrar su existencia mediante datos verificables como
          enlace de Google Maps, WhatsApp, domicilio, fotos o comprobantes. La publicacion, disponibilidad, precios, horarios y condiciones reales de la
          cancha son responsabilidad de la cancha o persona que la administra.
        </p>

        <h2>5. Equipos, torneos y amistosos</h2>
        <p>
          Los equipos, amistosos y torneos son creados y gestionados por usuarios, capitanes, canchas u organizadores. El flujo previsto permite que un
          organizador invite equipos, que cada equipo invite a sus jugadores y que cada jugador complete su propia ficha, incluyendo foto personal cuando
          corresponda. Cada organizador es responsable por sus reglas, convocatorias, horarios, conducta, validacion de participantes, carga de resultados
          y comunicacion externa.
        </p>

        <h2>6. Pagos manuales, precios y promociones</h2>
        <p>
          Fulbito puede ofrecer planes gratuitos, Pro, promociones, descuentos, bonificaciones o beneficios temporales. Los precios, cupos, duracion,
          requisitos y condiciones pueden ser modificados desde el panel administrador. Los pagos por transferencia quedan sujetos a validacion manual y
          no activan beneficios hasta ser aprobados, salvo promociones bonificadas expresamente habilitadas.
        </p>

        <h2>7. Contenido y derechos de imagen</h2>
        <p>
          El usuario conserva la responsabilidad sobre el contenido que carga. En particular, el jugador que carga su foto personal declara que esa imagen
          le corresponde o que cuenta con permiso suficiente para usarla. Al subir imagenes, escudos, fotos, logos o textos, autoriza a Fulbito a
          mostrarlos, optimizarlos y usarlos dentro de funcionalidades de la app, incluyendo imagenes compartibles, invitaciones y materiales asociados al
          equipo, cancha, torneo o amistoso correspondiente.
        </p>

        <h2>8. Transmisiones, replays y menores</h2>
        <p>
          Fulbito puede permitir que partidos, torneos o amistosos se vinculen con transmisiones, canales externos, replays, clips u overlays de
          transmision. Fulbito no aloja el video cuando el contenido se transmite por plataformas externas como YouTube, Kick u otros proveedores; la
          persona que opera el vivo, el organizador, la cancha o el equipo responsable deben contar con permisos suficientes para captar, transmitir y
          publicar imagen, voz, nombres, camisetas, escudos y cualquier dato identificable de los participantes.
        </p>
        <p>
          Si hay menores identificables, la transmision solo debe activarse cuando exista autorizacion del padre, madre, tutor, responsable legal u
          organizacion habilitada, segun corresponda. Fulbito puede exigir una declaracion de seguridad, limitar la visibilidad, apagar o moderar el chat,
          bloquear replays, dejar clips pendientes de revision, rechazar transmisiones o eliminar contenido cuando falten permisos, exista reclamo valido
          o se detecte riesgo para la comunidad.
        </p>

        <h2>9. Publicidad y sponsors</h2>
        <p>
          Fulbito puede mostrar publicidad, sponsors y piezas promocionales dentro de la aplicacion. Los anunciantes son responsables por la veracidad de
          sus datos comerciales, promociones externas y enlaces publicados.
        </p>

        <h2>10. Suspensiones</h2>
        <p>
          Fulbito puede limitar, suspender o eliminar cuentas, equipos, canchas, torneos, publicaciones, invitaciones o beneficios cuando exista sospecha
          razonable de abuso, fraude, incumplimiento, datos falsos, contenido indebido o riesgo para la comunidad.
        </p>

        <h2>11. Disponibilidad del servicio</h2>
        <p>
          Trabajamos para mantener Fulbito disponible y rapido, pero pueden existir interrupciones por mantenimiento, proveedores, conectividad, cambios de
          version, errores tecnicos o causas ajenas a Fulbito.
        </p>

        <h2>12. Cambios en los terminos</h2>
        <p>
          Podemos modificar estos Terminos. La version aplicable sera la publicada en esta pagina, salvo que se indique una comunicacion especifica dentro
          de la app.
        </p>

        <nav className="legal-nav">
          <Link href="/privacidad">Politica de privacidad</Link>
          <Link href="/responsabilidad">Aviso de responsabilidad</Link>
        </nav>
      </section>
    </main>
  );
}
