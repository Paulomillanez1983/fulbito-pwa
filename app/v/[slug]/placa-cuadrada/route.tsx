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
import { venueHeroImage } from "@/lib/venues/public-venue";
import { amenityLabels } from "@/lib/venue-amenities";
import { chipsDeServicios } from "@/lib/og-servicios";

/**
 * PLACA CUADRADA 1080x1080 PARA EL FEED.
 *
 * La vertical (9:16) sirve para el estado y las historias: vive 24 horas. Esta es la que queda
 * publicada en el perfil de Instagram o en el muro de Facebook, y por eso se lee distinto:
 * en el feed la foto compite con todo lo demas, asi que el nombre va mas grande y el precio
 * queda como sello abajo. El dominio va siempre: es lo unico que convierte la publicacion del
 * dueno en un canal nuestro.
 */

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { cancha } = await cargarCanchaPublica(slug);

  const nombre = (cancha?.name ?? "Fulbito Arena").toUpperCase();
  const zona = (cancha?.neighborhood || cancha?.address || "").toUpperCase();
  const precio = cancha?.price_per_hour
    ? `$${Number(cancha.price_per_hour).toLocaleString("es-AR")} el turno`
    : "Reservá tu turno";
  const formatos = cancha ? formatosDe(cancha).slice(0, 2).join("  ·  ") : "";
  const servicios = amenityLabels(cancha?.amenities);

  const [foto, escudo, anton] = await Promise.all([
    fotoComoDataUrl(cancha ? venueHeroImage(cancha) : null),
    escudoComoDataUrl(),
    fuenteDeMarca()
  ]);

  const tamanoNombre = nombre.length > 24 ? 62 : nombre.length > 16 ? 78 : 96;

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
            height={1080}
            src={foto}
            style={{ position: "absolute", top: 0, left: 0, width: 1080, height: 1080, objectFit: "cover" }}
            width={1080}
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
              "linear-gradient(180deg, rgba(5,11,24,.55) 0%, rgba(5,11,24,.10) 22%, rgba(5,11,24,0) 40%, rgba(5,11,24,.82) 76%, rgba(5,11,24,.99) 100%)"
          }}
        />

        {/* Marca arriba a la izquierda: en el feed, el primer cuadro ya tiene que decir de donde es. */}
        <div style={{ position: "absolute", top: 48, left: 56, display: "flex" }}>
          {bloqueDeMarca(escudo, { escudo: 56, titulo: 22, subtitulo: 10 })}
        </div>

        {/* Los servicios van entre el nombre y el pie: en el feed son el motivo para elegir
            esta cancha y no la del barrio de al lado. Se muestran todos. */}
        <div style={{ position: "absolute", left: 56, right: 56, bottom: 150, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontFamily: "Anton", fontSize: 26, letterSpacing: 3, color: "#7ce2b0" }}>
            {zona}
          </div>
          <div style={{ display: "flex", fontFamily: "Anton", fontSize: tamanoNombre, lineHeight: 1.02, marginTop: 10 }}>
            {nombre}
          </div>
          {servicios.length ? (
            <div style={{ display: "flex", marginTop: 18 }}>{chipsDeServicios(servicios)}</div>
          ) : null}
        </div>

        <div
          style={{
            position: "absolute",
            left: 56,
            right: 56,
            bottom: 48,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div
              style={{
                display: "flex",
                background: "#ffd66d",
                color: "#08110d",
                padding: "12px 22px",
                borderRadius: 999,
                fontSize: 26,
                fontWeight: 800
              }}
            >
              {precio}
            </div>
            {formatos ? <div style={{ display: "flex", fontSize: 22, color: "#d7e6df" }}>{formatos}</div> : null}
          </div>
          <div style={{ display: "flex", fontSize: 22, color: "#9fb4ad" }}>fulbitoarena.com.ar</div>
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 1080,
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
