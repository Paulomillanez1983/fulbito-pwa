import type { Metadata } from "next";
import { LiveOverlayBoard } from "@/components/live-overlay-board";
import { loadLiveOverlaySnapshot } from "@/lib/live-overlay";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Fulbito TV | Gráfica de transmisión",
  robots: {
    index: false,
    follow: false
  }
};

type OverlayPageProps = {
  params: Promise<{ id: string }>;
};

/**
 * La grafica de Fulbito TV: el cartel que el que transmite pega en OBS como fuente de navegador.
 *
 * Es publica y sin sesion a proposito: en el navegador de OBS no hay cuenta iniciada, y lo que se
 * muestra (equipos, marcador y torneo) ya es publico en el fixture. No se escribe nada desde aca.
 *
 * El `[id]` es el del partido (el de torneo o el del amistoso): el resultado vive en las columnas del
 * partido, asi que la grafica lo lee directo de la fila que se esta jugando. El por que, con mas
 * detalle, esta arriba de `lib/live-overlay.ts`.
 *
 * El estado se actualiza solo: el componente cliente relee el marcador cada pocos segundos y, cada 5
 * minutos, entra el bumper de marca. Nadie tiene que tocar OBS durante el partido.
 */
export default async function OverlayPage({ params }: OverlayPageProps) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const snapshot = supabase ? await loadLiveOverlaySnapshot(supabase, id) : null;

  if (!snapshot) {
    return (
      <main aria-label="Gráfica de Fulbito TV" className="overlay-board-page">
        <p className="overlay-board__empty">
          {supabase
            ? "No encontramos ese partido. Revisá la dirección: tiene que tener el id del partido."
            : "Supabase no está configurado."}
        </p>
      </main>
    );
  }

  return <LiveOverlayBoard apiPath={`/api/live/overlay/${snapshot.matchId}`} initial={snapshot} />;
}
