import { ImageResponse } from "next/og";
import sharp from "sharp";
import { AZUL_MARCA, bloqueDeMarca, escudoComoDataUrl, fotoComoDataUrl, fuenteDeMarca } from "@/lib/og-assets";
import { cargarCanchaPublica } from "@/lib/venue-public";
import { venueHeroImage } from "@/lib/venues/public-venue";
import { amenityLabels } from "@/lib/venue-amenities";
import { chipsDeServicios } from "@/lib/og-servicios";

/**
 * LA VISTA PREVIA DEL ENLACE (1200x630).
 *
 * Cambio de criterio: antes la imagen repetia el nombre de la cancha y el dominio. Pero WhatsApp,
 * Facebook y X ya muestran el titulo del enlace y el dominio DEBAJO de la tarjeta. Repetirlos
 * adentro de la foto no informa: duplica, y ademas se come el espacio donde deberia estar la
 * cancha. En un telefono esa tarjeta se ve a ~300 px de ancho y ahi solo se leen dos cosas.
 *
 * Ahora la foto ocupa todo el cuadro y sobre ella quedan solo tres datos:
 *   - el precio, que es lo que decide si alguien toca o no,
 *   - "Reserva por WhatsApp", que dice como se resuelve,
 *   - el escudo, que dice de donde es.
 * El nombre y el dominio ya viajan en los metadatos del enlace.
 *
 * Se cachea un dia en el borde con una semana de stale-while-revalidate: hoy cada pedido
 * regeneraba la imagen (~0,35 s) y las plataformas abandonan las vistas previas lentas.
 */

export const alt = "Cancha en Fulbito Arena";
export const size = { width: 1200, height: 630 };
export const contentType = "image/jpeg";

// Le dice a Next que la respuesta se puede regenerar cada 24 h en vez de renderizarse
// en cada pedido. Es el mecanismo que hace que Vercel la sirva desde cache (ISR).
export const revalidate = 86400;

/**
 * Cache en memoria del proceso. El CDN cubre el caso normal; esto cubre las invocaciones
 * tibias cuando varias plataformas piden la misma placa en ráfaga (WhatsApp, Facebook y X
 * suelen scrapear el mismo link casi juntas).
 */
const placas = new Map<string, { cuerpo: ArrayBuffer; tipo: string; momento: number }>();
const VIGENCIA_MS = 60 * 60 * 1000;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  const guardada = placas.get(slug);
  if (guardada && Date.now() - guardada.momento < VIGENCIA_MS) {
    return new Response(guardada.cuerpo, {
      headers: {
        "content-type": guardada.tipo,
        "content-length": String(guardada.cuerpo.byteLength),
        "cache-control": "public, max-age=0, must-revalidate",
        "vercel-cdn-cache-control": "public, s-maxage=86400, stale-while-revalidate=604800"
      }
    });
  }

  const { cancha } = await cargarCanchaPublica(slug);

  const precio = cancha?.price_per_hour
    ? `$${Number(cancha.price_per_hour).toLocaleString("es-AR")}`
    : "Reservá";

  /* La vista previa es la primera pieza que ve alguien a quien le pasan el link: si no dice
     que la cancha tiene tercer tiempo, esa cancha se pierde frente a la de al lado. */
  const servicios = amenityLabels(cancha?.amenities);

  const [foto, escudo, anton] = await Promise.all([
    fotoComoDataUrl(cancha ? venueHeroImage(cancha) : null),
    escudoComoDataUrl(),
    fuenteDeMarca()
  ]);

  const imagen = new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          display: "flex",
          width: "100%",
          height: "100%",
          background: AZUL_MARCA,
          color: "#ffffff"
        }}
      >
        {foto ? (
          <img
            alt=""
            height={630}
            src={foto}
            style={{ position: "absolute", top: 0, left: 0, width: 1200, height: 630, objectFit: "cover" }}
            width={1200}
          />
        ) : null}

        {/* El degradado solo cubre el pie: la cancha tiene que llegar limpia hasta arriba. */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            display: "flex",
            background:
              "linear-gradient(180deg, rgba(5,11,24,.42) 0%, rgba(5,11,24,0) 20%, rgba(5,11,24,0) 52%, rgba(5,11,24,.86) 100%)"
          }}
        />

        {/*
          El logo chico no se veia en la miniatura: a 300 px de ancho, 44 px de escudo son 11 px
          y el texto quedaba en 4 px. Ahora va sobre una pildora oscura -para que no compita con
          la foto- y con el escudo a 64 px: en la vista previa del chat se lee "FULBITO ARENA".
        */}
        <div
          style={{
            position: "absolute",
            top: 22,
            left: 28,
            display: "flex",
            background: "rgba(5,11,24,.62)",
            borderRadius: 999,
            padding: "10px 20px 10px 12px"
          }}
        >
          {bloqueDeMarca(escudo, { escudo: 64, titulo: 26, subtitulo: 11 })}
        </div>

        {servicios.length ? (
          <div
            style={{
              position: "absolute",
              left: 40,
              right: 40,
              bottom: 112,
              display: "flex"
            }}
          >
            {chipsDeServicios(servicios, { fontSize: 24, padding: "9px 18px", gap: 10, fondo: "rgba(5,11,24,.72)" })}
          </div>
        ) : null}

        <div
          style={{
            position: "absolute",
            left: 40,
            right: 40,
            bottom: 34,
            display: "flex",
            alignItems: "center"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div
              style={{
                display: "flex",
                background: "#ffd66d",
                color: "#08110d",
                padding: "14px 28px",
                borderRadius: 999,
                fontSize: 38,
                fontWeight: 900
              }}
            >
              {precio}
            </div>
            <div style={{ display: "flex", fontSize: 28, fontWeight: 700, color: "#ffffff" }}>
              Reservá por WhatsApp
            </div>
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts: anton ? [{ name: "Anton", data: anton, weight: 400 as const, style: "normal" as const }] : undefined
    }
  );

  const png = Buffer.from(await imagen.arrayBuffer());

  try {
    const jpeg = await sharp(png).jpeg({ quality: 84 }).toBuffer();
    const cuerpo = jpeg.buffer.slice(jpeg.byteOffset, jpeg.byteOffset + jpeg.byteLength) as ArrayBuffer;
    placas.set(slug, { cuerpo, tipo: "image/jpeg", momento: Date.now() });
    return new Response(cuerpo, {
      headers: {
        "content-type": "image/jpeg",
        "content-length": String(jpeg.length),
        "cache-control": "public, max-age=0, must-revalidate",
        "vercel-cdn-cache-control": "public, s-maxage=86400, stale-while-revalidate=604800"
      }
    });
  } catch {
    return new Response(new Uint8Array(png), {
      headers: {
        "content-type": "image/png",
        "content-length": String(png.length),
        "cache-control": "public, max-age=0, must-revalidate",
        "vercel-cdn-cache-control": "public, s-maxage=86400, stale-while-revalidate=604800"
      }
    });
  }
}
