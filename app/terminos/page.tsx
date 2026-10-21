import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Términos de uso | Fulbito Arena",
  description: "Condiciones de uso de Fulbito Arena para jugadores, organizadores y dueños de cancha."
};

/** Términos de uso: los pide Meta para aprobar la app y los necesita cualquier usuario real. */
export default function Terminos() {
  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "64px 24px 96px", lineHeight: 1.65 }}>
      <p style={{ opacity: 0.6, fontSize: 14, letterSpacing: 1.5, textTransform: "uppercase" }}>
        Fulbito Arena
      </p>
      <h1 style={{ fontSize: 40, margin: "8px 0 8px" }}>Términos de uso</h1>
      <p style={{ opacity: 0.7, marginTop: 0 }}>Última actualización: 21 de octubre de 2026</p>

      <h2>Qué es Fulbito Arena</h2>
      <p>
        Una plataforma para organizar fútbol amateur: torneos con fixture y tabla, equipos con
        plantel, transmisión de partidos y reserva de canchas con horarios y precios publicados por
        cada dueño.
      </p>

      <h2>Reservas</h2>
      <ul>
        <li>El pedido de turno genera un código de referencia y queda pendiente hasta que el dueño lo acepta.</li>
        <li>El precio y la duración los define el dueño de la cancha; la app los muestra antes de pedir.</li>
        <li>La reserva se confirma cuando el dueño la acepta en su panel.</li>
      </ul>

      <h2>Responsabilidad de cada parte</h2>
      <ul>
        <li>El organizador responde por los datos del torneo y por el comportamiento de sus equipos.</li>
        <li>El dueño de la cancha responde por la disponibilidad y el estado del predio.</li>
        <li>Fulbito Arena no intermedia el pago entre jugador y cancha.</li>
      </ul>

      <h2>Conducta</h2>
      <p>
        No se permite publicar datos falsos, suplantar equipos ni usar la plataforma para acosar o
        discriminar. Las cuentas que lo hagan pueden ser suspendidas.
      </p>

      <h2>Contenido generado</h2>
      <p>
        Las piezas de difusión que produce la plataforma usan datos reales del producto y no inventan
        precios, resultados ni testimonios.
      </p>

      <p style={{ marginTop: 40 }}>
        <Link href="/">Volver a Fulbito Arena</Link>
      </p>
    </main>
  );
}
