import type { Metadata } from "next";

import { PhoneBroadcast, type Auspiciante } from "@/components/phone-broadcast";

import "./enviar.css";
import { canCreateLiveStream } from "@/lib/live";
import { loadLiveOverlaySnapshot } from "@/lib/live-overlay";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * LA VERSION DEL CODIGO, TAMBIEN EN LA PAGINA.
 *
 * Va en la metadata (una etiqueta invisible del HTML) y ademas se le pasa a la pantalla para que la
 * muestre. Por que importa: esta pantalla puede quedar con una version vieja guardada por el service
 * worker, y desde afuera no habia forma de saber cual estaba corriendo. Con la version en el HTML, un
 * simple pedido a la pagina dice que build esta sirviendo produccion.
 */
export async function generateMetadata(): Promise<Metadata> {
  return {
    other: { "fulbito-version": versionDelCodigo() },
    robots: {
      follow: false,
      index: false
    },
    title: "Fulbito TV | Transmitir desde el teléfono"
  };
}

/** Los primeros caracteres del commit desplegado (vacio en local, donde no hay commit de Vercel). */
function versionDelCodigo() {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA ?? "";
  return sha.trim().slice(0, 7);
}

type TransmitirPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ puente?: string }>;
};

/** La pantalla con el aviso, para los casos en los que no se puede transmitir. */
function Aviso({ texto }: { texto: string }) {
  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        padding: "20px",
        background: "#05070c",
        color: "#fff8e6",
        fontFamily: "Inter, system-ui, sans-serif"
      }}
    >
      <p style={{ maxWidth: "40ch", lineHeight: 1.55, margin: 0 }}>{texto}</p>
    </main>
  );
}

/**
 * Transmitir el partido desde el navegador del telefono, sin instalar nada.
 *
 * Como funciona: el telefono manda el video por WebRTC al puente y el puente lo reenvia al canal de
 * Fulbito en RTMP. El `[id]` es el del partido, y es el mismo que usa la grafica: el marcador que se
 * dibuja dentro del video sale de ahi.
 *
 * La puerta es la misma que la del vivo oficial (`canCreateLiveStream`): sin sesion y sin permiso sobre
 * ese partido, esta pagina no deja transmitir. La direccion del puente y sus credenciales se piden
 * recien cuando la persona aprieta el boton, y viajan solo hacia esa sesion.
 *
 * El `?puente=` existe solo para las pruebas locales (apuntar a un MediaMTX de prueba).
 */
export default async function TransmitirPage({ params, searchParams }: TransmitirPageProps) {
  const { id } = await params;
  const { puente } = await searchParams;

  const supabase = await createSupabaseServerClient();
  if (!supabase) return <Aviso texto="Fulbito no está configurado en este servidor." />;

  const partido = await loadLiveOverlaySnapshot(supabase, id);
  if (!partido) return <Aviso texto="No encontramos ese partido. La dirección tiene que llevar el id del partido." />;

  /*
   * La puerta es la misma que la del vivo oficial. El unico camino que no la pide es el de las pruebas
   * locales (`?puente=`): ese camino no puede publicar en nuestro puente, porque las credenciales las
   * entrega -con permiso- la ruta /api/live/puente, y sin ellas el puente responde 401.
   */
  if (!puente) {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth?.user) return <Aviso texto="Entrá con Google para transmitir el partido desde el teléfono." />;

    /*
     * DE DONDE SALE EL PERMISO: del torneo si es un partido de torneo, y del amistoso si lo es.
     *
     * La pantalla se abre con el id del partido y nada mas: no dice de que tabla sale. Antes se pedia
     * siempre como amistoso, asi que un partido de torneo pasaba la puerta de la politica del
     * amistoso -que es la mas abierta- y el rechazo aparecia recien al apretar el boton, con el puente
     * como unico aviso. Ahora el partido de torneo se mide contra su torneo, igual que el sorteo.
     */
    const { data: amistoso } = await supabase
      .from("friendly_matches")
      .select("scheduled_at")
      .eq("id", id)
      .maybeSingle();
    const { data: partidoDeTorneo } = amistoso
      ? { data: null }
      : await supabase
          .from("matches")
          .select("tournament_id,scheduled_at")
          .eq("id", id)
          .maybeSingle();

    const permiso = await canCreateLiveStream({
      supabase,
      userId: auth.user.id,
      tournamentId: partidoDeTorneo?.tournament_id ?? "",
      matchId: id,
      mode: "official_auto",
      streamType: "match",
      scheduledStartAt: amistoso?.scheduled_at ?? partidoDeTorneo?.scheduled_at ?? undefined
    });
    if (!permiso.allowed) return <Aviso texto={permiso.reason} />;
  }

  /*
   * Las tiendas que ya estan publicadas en la app, para el banner de la pantalla de arranque: es la
   * vidriera de las que se suman a Fulbito, en la cara del que va a transmitir. Se piden solo las
   * activas y solo lo publico (nombre y logo). Si la consulta falla o no hay ninguna, la pantalla queda
   * con los lugares libres y no se rompe nada.
   */
  const lectorTiendas = createSupabaseServiceClient() ?? supabase;
  const { data: tiendas } = await lectorTiendas
    .from("stores")
    .select("name, logo_url")
    .eq("status", "active")
    .order("name", { ascending: true })
    .limit(12);

  const auspiciantes: Auspiciante[] = ((tiendas ?? []) as { name: string | null; logo_url: string | null }[])
    .map((tienda) => ({ nombre: (tienda.name ?? "").trim(), logo: tienda.logo_url ?? null }))
    .filter((tienda) => tienda.nombre.length > 0);

  /*
   * YOUTUBE YA SE PUEDE ELEGIR.
   *
   * Antes esta pantalla no le pasaba nada, asi que la opcion quedaba apagada con "Proximamente": el
   * motivo escrito era que al puente le faltaba el camino de salida hacia YouTube. Ese motivo vencio. El
   * puente tiene el camino (`celular-youtube`, que la ruta del apretón de manos ya usa) y el canal de
   * Fulbito LATAM esta autorizado y andando: hoy mismo se creo una transmision real ahi.
   *
   * El dato sale de la propia idea que tiene la app de "YouTube conectado": si estan las credenciales
   * que usa `lib/youtube-live.ts` para hablar con Google, el canal se puede usar. Apagarlo por las dudas
   * no protegia a nadie: le sacaba al partido la mitad de su alcance.
   */
  const youtubeConectado = Boolean(
    process.env.YOUTUBE_CLIENT_ID?.trim() && process.env.YOUTUBE_REFRESH_TOKEN?.trim()
  );

  return (
        <PhoneBroadcast
          auspiciantes={auspiciantes}
          version={versionDelCodigo()}
      matchId={id}
      partidoInicial={partido}
      puenteDePrueba={puente}
      youtubeConectado={youtubeConectado}
    />
  );
}
