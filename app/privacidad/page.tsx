import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Política de privacidad | Fulbito Arena",
  description:
    "Qué datos usa Fulbito Arena, para qué los usa, dónde se guardan y cómo pedir su eliminación."
};

/**
 * POLÍTICA DE PRIVACIDAD (21/10/2026).
 *
 * Meta exige una URL de privacidad pública para aprobar la app de publicación. No existía. No es un
 * trámite vacío: es el documento que dice qué se guarda y cómo se borra, y es lo que cualquier
 * usuario (o el propio Meta) mira cuando algo falla.
 *
 * Se escribe con lo que la app hace de verdad: login con Google, nombre y correo, reservas, equipos
 * y notificaciones.
 */
export default function Privacidad() {
  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "64px 24px 96px", lineHeight: 1.65 }}>
      <p style={{ opacity: 0.6, fontSize: 14, letterSpacing: 1.5, textTransform: "uppercase" }}>
        Fulbito Arena
      </p>
      <h1 style={{ fontSize: 40, margin: "8px 0 8px" }}>Política de privacidad</h1>
      <p style={{ opacity: 0.7, marginTop: 0 }}>Última actualización: 21 de octubre de 2026</p>

      <h2>Qué datos usamos</h2>
      <ul>
        <li>
          <strong>Cuenta:</strong> nombre, correo electrónico y foto de perfil que entrega el inicio de
          sesión con Google. Se usan para identificarte y avisarte de tus turnos y torneos.
        </li>
        <li>
          <strong>Reservas:</strong> cancha, fecha, horario, formato y el código de referencia del
          pedido. Es lo que el dueño de la cancha necesita para aceptarte el turno.
        </li>
        <li>
          <strong>Equipos y torneos:</strong> nombre del equipo, categoría, plantel y resultados que se
          cargan para armar el fixture y la tabla.
        </li>
        <li>
          <strong>Notificaciones:</strong> si las activás, guardamos el identificador técnico del
          dispositivo para enviarte el aviso. Se puede desactivar desde el navegador.
        </li>
      </ul>

      <h2>Qué no hacemos</h2>
      <ul>
        <li>No vendemos datos personales.</li>
        <li>No usamos tu contacto para publicidad de terceros.</li>
        <li>No pedimos contraseñas: el acceso es con Google.</li>
      </ul>

      <h2>Dónde se guardan</h2>
      <p>
        La información se aloja en Supabase (base de datos y archivos) y el sitio se sirve desde
        Vercel. Ambos proveedores aplican sus propias medidas de seguridad.
      </p>

      <h2>Cómo pedir la eliminación</h2>
      <p>
        También podés hacerlo vos, sin escribirnos: la pantalla{" "}
        <a href="/eliminar-cuenta">Eliminar mi cuenta</a> explica qué se borra y qué se conserva.
      </p>
      <p>
        Si preferís el correo, escribinos a <a href="mailto:hola@fulbitoarena.com.ar">hola@fulbitoarena.com.ar</a> desde el
        correo con el que te registraste. Eliminamos tu cuenta y tus datos personales; los resultados
        deportivos de torneos ya jugados pueden conservarse de forma agregada para que la tabla no
        pierda coherencia.
      </p>

      <h2>Publicación en redes</h2>
      <p>
        Fulbito Arena publica contenido en su propia cuenta de Instagram y en su página de Facebook.
        No accede a cuentas de terceros ni publica en nombre de otros.
      </p>

      {/*
        RESTAURADA EL 27/10/2026. Esta sección existía y se perdió en la reescritura de la página: el
        texto quedó hablando solo de Instagram y Facebook, cuando la app también transmite a YouTube y
        Kick. No es un detalle de redacción: es el documento que dice a dónde va la imagen de un
        partido, y varios de esos partidos tienen menores. Lo detectó la prueba de seguridad del vivo,
        no una revisión de textos.
      */}
      <h2>Transmisiones y plataformas externas</h2>
      <p>
        Cuando un vivo o un replay se abre en YouTube, Kick u otra plataforma externa, también aplican
        las condiciones y las políticas de privacidad de ese proveedor. Fulbito conserva
        principalmente metadata operativa, enlaces, estados, permisos, auditoría, sponsors y momentos
        destacados; no debe compartirse una clave privada de transmisión dentro de la app ni en
        espacios públicos.
      </p>
      <p>
        Si un partido tiene menores, la transmisión queda sujeta a la declaración de seguridad y al
        consentimiento del adulto responsable, y el replay no se publica hasta que un administrador lo
        apruebe. Cualquier persona puede pedir la <strong>revocación de autorización de imagen</strong>{" "}
        escribiendo a <a href="mailto:hola@fulbitoarena.com.ar">hola@fulbitoarena.com.ar</a>: el
        contenido se retira y no se vuelve a publicar.
      </p>

      <p style={{ marginTop: 40 }}>
        <Link href="/">Volver a Fulbito Arena</Link>
      </p>
    </main>
  );
}
