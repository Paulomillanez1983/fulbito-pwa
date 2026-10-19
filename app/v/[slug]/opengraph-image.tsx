import { ImageResponse } from "next/og";
import sharp from "sharp";
import { AZUL_MARCA, bloqueDeMarca, escudoComoDataUrl, fotoComoDataUrl, fuenteDeMarca } from "@/lib/og-assets";
import { cargarCanchaPublica } from "@/lib/venue-public";
import { venueHeroImage } from "@/lib/venues/public-venue";

/**
 * LA VISTA PREVIA DEL ENLACE.
 *
 * Antes, cuando el dueno pegaba el link de su cancha en WhatsApp o Facebook, la tarjeta mostraba
 * el logo generico de Fulbito: parecia que compartia la app, no SU cancha. Ahora la vista previa
 * lleva la foto real, el nombre y el precio de esa cancha.
 *
 * Es el mismo criterio que la placa, pero 1200x630 (la proporcion que usan WhatsApp, Facebook y X
 * para las tarjetas de enlace) y sin depender de que la persona descargue nada: se ve sola.
 */

export const alt = "Cancha en Fulbito Arena";
export const size = { width: 1200, height: 630 };
export const contentType = "image/jpeg";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { cancha } = await cargarCanchaPublica(slug);

  const nombre = (cancha?.name ?? "Fulbito Arena").toUpperCase();
  const zona = (cancha?.neighborhood || cancha?.address || "").toUpperCase();
  const precio = cancha?.price_per_hour
    ? `$${Number(cancha.price_per_hour).toLocaleString("es-AR")} la hora`
    : "Reservá tu turno";

  const [foto, escudo, anton] = await Promise.all([
    fotoComoDataUrl(cancha ? venueHeroImage(cancha) : null),
    escudoComoDataUrl(),
    fuenteDeMarca()
  ]);

  const tamanoNombre = nombre.length > 26 ? 52 : nombre.length > 18 ? 62 : 74;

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

        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            display: "flex",
            background:
              "linear-gradient(90deg, rgba(5,11,24,.94) 0%, rgba(5,11,24,.78) 38%, rgba(5,11,24,.15) 68%, rgba(5,11,24,.05) 100%)"
          }}
        />

        <div
          style={{
            position: "absolute",
            left: 56,
            top: 0,
            bottom: 0,
            width: 640,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center"
          }}
        >
          <div style={{ display: "flex", fontFamily: "Anton", fontSize: 22, letterSpacing: 3, color: "#7ce2b0" }}>
            {zona}
          </div>
          <div style={{ display: "flex", fontFamily: "Anton", fontSize: tamanoNombre, lineHeight: 1.04, marginTop: 12 }}>
            {nombre}
          </div>
          <div
            style={{
              display: "flex",
              alignSelf: "flex-start",
              background: "#ffd66d",
              color: "#08110d",
              padding: "12px 22px",
              borderRadius: 999,
              fontSize: 26,
              fontWeight: 800,
              marginTop: 26
            }}
          >
            {precio}
          </div>
        </div>

        <div
          style={{
            position: "absolute",
            left: 56,
            right: 56,
            bottom: 40,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between"
          }}
        >
          {bloqueDeMarca(escudo, { escudo: 48, titulo: 20, subtitulo: 9 })}
          <div style={{ display: "flex", fontSize: 20, color: "#9fb4ad" }}>fulbitoarena.com.ar</div>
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
    const jpeg = await sharp(png).jpeg({ quality: 86 }).toBuffer();
    return new Response(new Uint8Array(jpeg), {
      headers: {
        "content-type": "image/jpeg",
        "content-length": String(jpeg.length),
        "cache-control": "public, max-age=600"
      }
    });
  } catch {
    return new Response(new Uint8Array(png), {
      headers: { "content-type": "image/png", "content-length": String(png.length) }
    });
  }
}
