import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, MessageCircle } from "lucide-react";

import { ContactForm } from "@/components/contact-form";

/**
 * Contacto: el canal de quien todavia no es usuario.
 *
 * Es la unica pantalla publica que existe para alguien de afuera. Antes de esto, la
 * unica forma de comunicarse con Fulbito era tener cuenta: quien entraba a mirar y
 * queria preguntar algo, no tenia por donde.
 *
 * SE DEJA INDEXAR, al reves que la invitacion: una pagina de contacto es informacion
 * publica y que la gente la encuentre es el punto. Lo que no se publica es la casilla
 * de administracion: el formulario es el canal, y una direccion de correo escrita en
 * una pagina indexada junta spam para siempre.
 */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Contacto | Fulbito Arena",
  description:
    "Escribinos: sumar tu cancha, tu club o tu escuela, problemas con un pago o consultas sobre torneos. Te contestamos por mail.",
  openGraph: {
    title: "Contacto | Fulbito Arena",
    description: "Sumate a Fulbito o escribinos tu consulta. Te contestamos por mail."
  }
};

export default function ContactPage() {
  return (
    <main className="contact-page">
      <div className="contact-card">
        <MessageCircle size={22} />
        <h1>Escribinos</h1>
        <p>
          Si tenes una cancha, un club, una escuela o un torneo, contanos y te ayudamos a sumarte. Si tuviste un
          problema con un pago o con tu cuenta, tambien.
        </p>

        <ContactForm />

        <Link className="ghost-button" href="/" style={{ marginTop: 14, width: "100%" }}>
          <ArrowLeft size={16} />
          Volver
        </Link>
      </div>
    </main>
  );
}
