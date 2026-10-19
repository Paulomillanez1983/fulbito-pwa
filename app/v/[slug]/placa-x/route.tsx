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
 * LA PLACA HORIZONTAL (1200x675): la que se publica como post en X.
 *
 * Las otras dos placas ya cubren historia (9:16) y feed (1:1). X arma la tarjeta de enlace
 * en 16:9, asi que una placa cuadrada ahi aparece recortada o con franjas negras. Esta
 * version respeta esa proporcion: la foto se ve entera y el texto no compite con el recorte.
 *
 * Se mantiene el mismo criterio que en las otras dos: datos publicos, sin pedir sesion.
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
  const servicios = amenityLabels(cancha?.amenities).slice(0, 2);

  const [foto, escudo, anton] = await Promise.all([
    fotoComoDataUrl(cancha ? venueHeroImage(cancha) : null),
    escudoComoDataUrl(),
    fuenteDeMarca()
  ]);

  // En horizontal hay menos alto disponible: el nombre baja mas rapido que en las otras placas.
  const tamanoNombre = nombre.length > 26 ? 46 : nombre.length > 18 ? 56 : nombre.length > 12 ? 66 : 76;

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
            height={675}
            src={foto}
            style={{ position: "absolute", top: 0, left: 0, width: 1200, height: 675, objectFit: "cover" }}
            width={1200}
          />
        ) : null}

        {/* En 16:9 el texto va abajo a la izquierda, asi que el degradado baja en diagonal
            ademas de abajo hacia arriba: si solo oscureciera el pie, el nombre se perderia
            contra una foto de cesped claro. */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            display: "flex",
            background:
              "linear-gradient(180deg, rgba(5,11,24,.45) 0%, rgba(5,11,24,.05) 26%, rgba(5,11,24,.55) 68%, rgba(5,11,24,.97) 100%)"
          }}
        />

        <div
          style={{
            position: "absolute",
            left: 56,
            right: 56,
            bottom: 118,
            display: "flex",
            flexDirection: "column"
          }}
        >
          <div style={{ display: "flex", fontFamily: "Anton", fontSize: 24, letterSpacing: 3, color: "#7ce2b0" }}>
            {zona}
          </div>
          <div style={{ display: "flex", fontFamily: "Anton", fontSize: tamanoNombre, lineHeight: 1.02, marginTop: 8 }}>
            {nombre}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 18 }}>
            <div
              style={{
                display: "flex",
                background: "#ffd66d",
                color: "#08110d",
                padding: "10px 22px",
                borderRadius: 999,
                fontSize: 26,
                fontWeight: 800
              }}
            >
              {precio}
            </div>
            {formatos ? (
              <div style={{ display: "flex", fontSize: 23, color: "#d7e6df" }}>{formatos}</div>
            ) : null}
            {servicios.length ? (
              <div style={{ display: "flex", gap: 8 }}>
                {servicios.map((servicio) => (
                  <div
                    key={servicio}
                    style={{
                      display: "flex",
                      background: "rgba(255,255,255,.14)",
                      color: "#ffffff",
                      padding: "8px 14px",
                      borderRadius: 999,
                      fontSize: 20,
                      fontWeight: 700
                    }}
                  >
                    {servicio}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <div
          style={{
            position: "absolute",
            left: 56,
            right: 56,
            bottom: 44,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between"
          }}
        >
          {bloqueDeMarca(escudo, { escudo: 54, titulo: 22, subtitulo: 10 })}
          <div style={{ display: "flex", fontSize: 22, color: "#9fb4ad" }}>fulbitoarena.com.ar</div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 675,
      fonts: anton ? [{ name: "Anton", data: anton, weight: 400 as const, style: "normal" as const }] : undefined
    }
  );

  const png = Buffer.from(await placa.arrayBuffer());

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
