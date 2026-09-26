import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Politica de Privacidad | Fulbito Arena",
  description: "Como Fulbito Arena recopila, usa, protege y permite gestionar datos personales de usuarios, equipos, canchas y organizadores."
};

const updatedAt = "7 de julio de 2026";

export default function PrivacyPolicyPage() {
  return (
    <main className="legal-page">
      <section className="legal-document">
        <Link className="legal-back" href="/">Volver a Fulbito</Link>
        <p className="legal-kicker">Fulbito Arena</p>
        <h1>Politica de Privacidad</h1>
        <p className="legal-updated">Ultima actualizacion: {updatedAt}</p>

        <p>
          Esta Politica de Privacidad explica como Fulbito Arena recopila, usa, conserva y protege la informacion de las personas que usan la aplicacion,
          incluyendo jugadores, capitanes, organizadores, duenos de canchas, sponsors y administradores.
        </p>

        <h2>1. Datos que podemos recopilar</h2>
        <p>
          Podemos tratar datos de cuenta de Google, nombre, email, foto de perfil, roles dentro de la aplicacion, datos de equipos, escudos, fotos
          personales que carga cada jugador al ficharse, dorsales, posiciones, apodos, datos de canchas, ubicacion o enlace de Google Maps, WhatsApp, comprobantes o referencias de pago,
          solicitudes de soporte, invitaciones, resultados, fixtures, actividad tecnica y registros necesarios para seguridad y funcionamiento.
        </p>

        <h2>2. Uso de Google</h2>
        <p>
          Fulbito usa Google como mecanismo de inicio de sesion. La informacion recibida desde Google se usa para identificar la cuenta, permitir el acceso
          y asociar acciones dentro de la aplicacion. No vendemos datos recibidos de Google ni los usamos para fines no informados en esta politica.
        </p>

        <h2>3. Finalidades</h2>
        <p>
          Usamos los datos para crear y gestionar equipos, torneos, amistosos, canchas, invitaciones, fichas de jugadores, imagenes compartibles,
          notificaciones, soporte, pagos manuales, promociones, control antifraude, auditoria administrativa, mejora de producto y cumplimiento legal.
        </p>

        <h2>4. Imagenes, escudos y contenido cargado</h2>
        <p>
          En el flujo normal, el organizador crea el torneo e invita equipos; el equipo invita jugadores; y cada jugador carga su propia foto y datos de
          ficha al aceptar la invitacion. Quien sube fotos personales, escudos, logos, imagenes de canchas o contenido de terceros declara tener
          autorizacion suficiente para hacerlo. Fulbito puede mostrar ese contenido dentro de la app y en piezas compartibles generadas por la propia
          aplicacion, como invitaciones por WhatsApp, fixture, planteles, resultados y promociones vinculadas al uso del servicio.
        </p>

        <h2>5. Menores de edad</h2>
        <p>
          Si un jugador menor de edad carga o permite cargar datos o imagenes, la persona que realiza la accion declara contar con autorizacion del padre,
          madre, tutor o responsable legal correspondiente. Fulbito podra eliminar contenido cuando reciba una solicitud valida o detecte un uso indebido.
        </p>
        <p>
          Para transmisiones, replays, clips o publicaciones donde haya menores identificables, Fulbito puede solicitar datos minimos de seguridad como
          declaracion de existencia de menores, adulto responsable, confirmacion de autorizacion de imagen/voz, alcance del permiso, estado de revision,
          politica de chat y politica de replay. Estos datos se usan para prevenir publicaciones indebidas, moderar el contenido y atender pedidos de baja
          o revocacion.
        </p>

        <h2>6. Transmisiones y plataformas externas</h2>
        <p>
          Cuando un vivo o replay se abre en YouTube, Kick u otra plataforma externa, tambien aplican las condiciones y politicas de privacidad de ese
          proveedor. Fulbito conserva principalmente metadata operativa, enlaces, estados, permisos, auditoria, sponsors y momentos destacados; no debe
          compartirse una clave privada de transmision dentro de la app ni en espacios publicos.
        </p>

        <h2>7. Compartir informacion</h2>
        <p>
          Algunos datos pueden ser visibles para otros usuarios segun el flujo de la app: integrantes de un equipo, rivales, organizadores, canchas,
          administradores o destinatarios de enlaces compartidos. Tambien usamos proveedores tecnologicos como hosting, base de datos, autenticacion,
          almacenamiento y herramientas de comunicacion necesarias para operar Fulbito.
        </p>

        <h2>8. Pagos manuales y promociones</h2>
        <p>
          Cuando se realizan solicitudes de activacion, renovacion, promociones o beneficios Pro, podemos conservar datos asociados al pedido para validar
          identidad, pago por transferencia, estado de revision, beneficios activos, vencimientos y soporte administrativo.
        </p>

        <h2>9. Seguridad</h2>
        <p>
          Aplicamos controles tecnicos y reglas de acceso para proteger la informacion. Ningun sistema es infalible, pero trabajamos para limitar accesos,
          auditar operaciones y reducir riesgos de uso indebido.
        </p>

        <h2>10. Conservacion y eliminacion</h2>
        <p>
          Conservamos informacion mientras sea necesaria para prestar el servicio, mantener historiales operativos, resolver soporte, cumplir obligaciones
          legales o prevenir abuso. Podes borrar tu cuenta cuando quieras, desde la app o desde la pagina{" "}
          <Link href="/eliminar-cuenta">Eliminar tu cuenta</Link>, que explica paso a paso que se elimina y que se conserva por obligacion legal.
        </p>

        <h2>11. Derechos y contacto</h2>
        <p>
          Para consultas de privacidad, baja de datos, correcciones, reclamos, revocacion de autorizacion de imagen o pedidos de retiro de contenido,
          podes usar el soporte dentro de la app o escribir al canal oficial que Fulbito informe para atencion administrativa.
        </p>

        <h2>12. Cambios</h2>
        <p>
          Podemos actualizar esta politica para reflejar cambios legales, tecnicos o funcionales. La version vigente sera la publicada en esta pagina.
        </p>

        <nav className="legal-nav">
          <Link href="/terminos">Terminos y condiciones</Link>
          <Link href="/responsabilidad">Aviso de responsabilidad</Link>
          <Link href="/eliminar-cuenta">Eliminar tu cuenta</Link>
        </nav>
      </section>
    </main>
  );
}
