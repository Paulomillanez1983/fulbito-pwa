import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Aviso de Responsabilidad | Fulbito Arena",
  description: "Alcance del rol de Fulbito Arena como proveedor tecnologico para torneos, amistosos, equipos y canchas."
};

const updatedAt = "7 de julio de 2026";

export default function LiabilityPage() {
  return (
    <main className="legal-page">
      <section className="legal-document">
        <Link className="legal-back" href="/">Volver a Fulbito</Link>
        <p className="legal-kicker">Fulbito Arena</p>
        <h1>Aviso de Responsabilidad</h1>
        <p className="legal-updated">Ultima actualizacion: {updatedAt}</p>

        <p>
          Fulbito Arena presta una herramienta tecnologica para organizar, visualizar, compartir y administrar informacion deportiva amateur. Este aviso
          aclara el alcance del servicio y las responsabilidades de quienes usan la plataforma.
        </p>

        <h2>1. Fulbito como proveedor tecnologico</h2>
        <p>
          Fulbito no organiza fisicamente partidos, torneos, amistosos, alquileres de cancha, traslados, arbitrajes, cobros externos ni eventos
          presenciales, salvo que lo informe expresamente. La app brinda infraestructura digital para que usuarios, equipos, canchas y organizadores
          gestionen sus propias actividades.
        </p>

        <h2>2. Responsabilidad de usuarios y organizadores</h2>
        <p>
          Los usuarios, jugadores, capitanes, organizadores y canchas son responsables por la veracidad de la informacion cargada, el cumplimiento de
          horarios, reglas, acuerdos, pagos externos, autorizaciones, conducta de participantes, seguridad del evento y decisiones tomadas fuera de la app.
          Cuando un jugador completa su ficha y sube su foto, esa carga queda bajo su responsabilidad o la de su representante legal si corresponde.
        </p>

        <h2>3. Lesiones, danos o incidentes</h2>
        <p>
          Fulbito no responde por lesiones, danos materiales, robos, perdidas, peleas, cancelaciones, incumplimientos, condiciones del predio, estado de
          la cancha, clima, arbitrajes, decisiones deportivas, traslados o cualquier hecho ocurrido durante actividades presenciales organizadas por
          terceros.
        </p>

        <h2>4. Informacion de canchas y disponibilidad</h2>
        <p>
          La informacion de canchas, precios, horarios, fotos, ubicacion y disponibilidad es provista por terceros o administradores. Fulbito puede
          validar datos, pero no garantiza disponibilidad real ni condiciones comerciales fuera de la aplicacion.
        </p>

        <h2>5. WhatsApp, redes y acuerdos externos</h2>
        <p>
          Muchas invitaciones se comparten por WhatsApp o redes. Las conversaciones, acuerdos, pagos, reservas o cambios realizados fuera de Fulbito son
          responsabilidad de las partes que los realizan.
        </p>

        <h2>6. Contenido generado por usuarios</h2>
        <p>
          Fulbito puede moderar o eliminar contenido, pero no asume responsabilidad previa por todo contenido cargado por usuarios. Quien publica o sube
          contenido responde por sus derechos, permisos, exactitud y consecuencias.
        </p>

        <h2>7. Transmisiones, imagen y menores</h2>
        <p>
          Las transmisiones, replays y clips dependen de quien organiza, opera o autoriza el partido. Cuando existan menores identificables, el adulto
          responsable, organizador, equipo o institucion interviniente debe verificar que cuenta con autorizacion suficiente para captar y difundir imagen,
          voz y datos vinculados al evento. Fulbito puede proveer controles tecnicos, estados de seguridad, limitaciones de visibilidad, moderacion o
          retiro de contenido, pero esos controles no reemplazan las autorizaciones legales que correspondan fuera de la app.
        </p>

        <h2>8. Alcance razonable</h2>
        <p>
          Ninguna clausula busca excluir responsabilidades que legalmente no puedan excluirse. El objetivo es delimitar que Fulbito opera como plataforma
          digital y que la organizacion real de actividades corresponde a los usuarios o entidades intervinientes.
        </p>

        <nav className="legal-nav">
          <Link href="/privacidad">Politica de privacidad</Link>
          <Link href="/terminos">Terminos y condiciones</Link>
        </nav>
      </section>
    </main>
  );
}
