import { ImageResponse } from "next/og";
import sharp from "sharp";
import {
  AZUL_MARCA,
  bloqueDeMarca,
  escudoComoDataUrl,
  fotoComoDataUrl,
  fuenteDeMarca
} from "@/lib/og-assets";
import { cargarCanchaPublica, formatosDe } from "@/lib/venue-public";
import { amenityLabels } from "@/lib/venue-amenities";
import { venueHeroImage } from "@/lib/venues/public-venue";

/**
 * LA PLACA QUE EL DUENO SE LLEVA Y PUBLICA (1080x1920).
 *
 * Misma idea que la placa del profe: la cancha comparte su propia foto con la marca de Fulbito
 * puesta. El dueno gana una pieza lista para el estado de WhatsApp o una historia de Instagram;
 * nosotros ganamos que esa pieza diga "fulbitoarena.com.ar" en el pie, sin pagar publicidad.
 *
 * Por que vertical y no un cuadrado: el estado de WhatsApp y las historias son 9:16. Una placa
 * cuadrada obliga a recortar o a dejar franjas, y en una historia eso se ve descuidado.
 *
 * Por que no pide sesion: sale de datos que ya son publicos (la ficha verificada). Pedir login
 * para bajar la propia placa agrega un paso que se puede romper justo cuando el dueno se entusiasmo.
 */

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { cancha } = await cargarCanchaPublica(slug);

  const nombre = (cancha?.name ?? "Fulbito Arena").toUpperCase();
  const zona = (cancha?.neighborhood || cancha?.address || "").toUpperCase();
  const precio = cancha?.price_per_hour
    ? `$${Number(cancha.price_per_hour).toLocaleString("es-AR")} la hora`
    : "Reservá tu turno";
  const formatos = cancha ? formatosDe(cancha).slice(0, 2).join("  ·  ") : "";
  const servicios = amenityLabels(cancha?.amenities).slice(0, 3);

  const [foto, escudo, anton] = await Promise.all([
    fotoComoDataUrl(cancha ? venueHeroImage(cancha) : null),
    escudoComoDataUrl(),
    fuenteDeMarca()
  ]);

  // El nombre manda, pero baja antes que cortarse.
  const tamanoNombre = nombre.length > 26 ? 64 : nombre.length > 18 ? 80 : nombre.length > 12 ? 104 : 124;

  const placa = new ImageResponse(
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
            height={1920}
            src={foto}
            style={{ position: "absolute", top: 0, left: 0, width: 1080, height: 1920, objectFit: "cover" }}
            width={1080}
          />
        ) : null}

        {/* El degradado no es decorativo: sin el, el texto blanco sobre una foto clara de dia es ilegible. */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            display: "flex",
            background:
              "linear-gradient(180deg, rgba(5,11,24,.12) 0%, rgba(5,11,24,0) 30%, rgba(5,11,24,.80) 72%, rgba(5,11,24,.98) 100%)"
          }}
        />

        <div
          style={{
            position: "absolute",
            left: 64,
            right: 64,
            bottom: 160,
            display: "flex",
            flexDirection: "column"
          }}
        >
          <div style={{ display: "flex", fontFamily: "Anton", fontSize: 30, letterSpacing: 3, color: "#7ce2b0" }}>
            {zona}
          </div>
          <div style={{ display: "flex", fontFamily: "Anton", fontSize: tamanoNombre, lineHeight: 1.02, marginTop: 12 }}>
            {nombre}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 20, marginTop: 28 }}>
            <div
              style={{
                display: "flex",
                background: "#ffd66d",
                color: "#08110d",
                padding: "14px 26px",
                borderRadius: 999,
                fontSize: 30,
                fontWeight: 800
              }}
            >
              {precio}
            </div>
            {formatos ? (
              <div style={{ display: "flex", fontSize: 26, color: "#d7e6df" }}>{formatos}</div>
            ) : null}
          </div>
          {servicios.length ? (
            <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
              {servicios.map((servicio) => (
                <div
                  key={servicio}
                  style={{
                    display: "flex",
                    background: "rgba(255,255,255,.14)",
                    color: "#ffffff",
                    padding: "8px 16px",
                    borderRadius: 999,
                    fontSize: 22,
                    fontWeight: 700
                  }}
                >
                  {servicio}
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div
          style={{
            position: "absolute",
            left: 64,
            right: 64,
            bottom: 54,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between"
          }}
        >
          {bloqueDeMarca(escudo, { escudo: 64, titulo: 26, subtitulo: 12 })}
          <div style={{ display: "flex", fontSize: 24, color: "#9fb4ad" }}>fulbitoarena.com.ar</div>
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 1920,
      fonts: anton ? [{ name: "Anton", data: anton, weight: 400 as const, style: "normal" as const }] : undefined
    }
  );

  const png = Buffer.from(await placa.arrayBuffer());

  /*
   * JPEG y no PNG, por peso: `next/og` siempre dibuja PNG y con una foto adentro pesa ~1,4 MB.
   * Esta placa la sube una persona desde el celular, con datos moviles, en la puerta de la cancha.
   * En JPEG baja a unos cientos de KB y a ojo no se nota. Si la conversion falla, se devuelve el PNG.
   */
  try {
    const jpeg = await sharp(png).jpeg({ quality: 88 }).toBuffer();
    return new Response(new Uint8Array(jpeg), {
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
