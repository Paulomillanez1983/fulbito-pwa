import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { createSupabaseServiceClient } from "@/lib/supabase/server";

/* La entrada se comparte por WhatsApp y se puede abrir sin cuenta: nada de datos personales
   mas alla del nombre que el propio jugador escribio. */
export const metadata: Metadata = {
  title: "Tu turno · Fulbito Arena",
  robots: { index: false, follow: false }
};

export const dynamic = "force-dynamic";

const SITIO = "https://fulbitoarena.com.ar";

function fechaLarga(dia: string) {
  return new Date(`${dia}T12:00:00`).toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long"
  });
}

export default async function EntradaPage({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const limpio = (codigo || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  const supabase = createSupabaseServiceClient();
  if (!supabase || !limpio) notFound();

  const { data: turno } = await supabase
    .from("venue_slots")
    .select("dia, hora, estado, solicitante, codigo, venue_id")
    .eq("codigo", limpio)
    .maybeSingle();

  if (!turno) notFound();

  const { data: cancha } = await supabase
    .from("venues")
    .select("name, neighborhood, address, phone")
    .eq("id", turno.venue_id)
    .maybeSingle();

  const url = `${SITIO}/turno/${limpio}`;
  const qr = await QRCode.toString(url, { type: "svg", margin: 0, width: 190, errorCorrectionLevel: "M" });

  const confirmado = turno.estado === "confirmado";
  const hora = `${String(turno.hora).padStart(2, "0")}:00`;

  return (
    <main className="entrada">
      <section className={`entrada__placa ${confirmado ? "is-ok" : "is-pendiente"}`}>
        <header className="entrada__cabecera">
          <span className="entrada__marca">Fulbito Arena</span>
          <span className={`entrada__estado ${confirmado ? "is-ok" : "is-pendiente"}`}>
            {confirmado ? "Confirmado" : "Pendiente de confirmar"}
          </span>
        </header>

        <h1 className="entrada__cancha">{cancha?.name ?? "Cancha"}</h1>
        <p className="entrada__lugar">
          {[cancha?.address, cancha?.neighborhood].filter(Boolean).join(" / ")}
        </p>

        <div className="entrada__turno">
          <div>
            <span>Día</span>
            <strong>{fechaLarga(turno.dia)}</strong>
          </div>
          <div>
            <span>Hora</span>
            <strong>{hora}</strong>
          </div>
        </div>

        <div className="entrada__qr">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <div dangerouslySetInnerHTML={{ __html: qr }} />
          <div>
            <span>Referencia</span>
            <strong>#{limpio}</strong>
            <small>{turno.solicitante ?? "Jugador"}</small>
          </div>
        </div>

        <p className="entrada__pie">
          {confirmado
            ? "Mostrá esta pantalla al llegar. El código y el QR son tu comprobante."
            : "Todavía no está confirmado por la cancha. Guardá esta pantalla: se actualiza cuando te respondan."}
        </p>
      </section>

      <Link className="entrada__volver" href="/">
        Ver canchas
      </Link>
    </main>
  );
}
