import { ImageResponse } from "next/og";
import sharp from "sharp";

import { cargarEquipoPublico, etiquetaDeRol } from "@/lib/team-public";
import {
  AZUL_MARCA,
  SITIO_VISIBLE,
  bloqueDeMarca,
  escudoComoDataUrl,
  fotoComoDataUrl,
  fuenteDeMarca
} from "@/lib/og-assets";

/**
 * La placa que se ve cuando alguien pega en WhatsApp el enlace de un EQUIPO.
 *
 * POR QUE EXISTE. Compartir la plantilla obligaba al telefono a dibujar una imagen grande
 * (escudo + un retrato por titular y hasta ocho suplentes) y entregarsela a la hoja de compartir del
 * sistema. Medido con un toque real y cronometro: 655 ms de dibujo mas 5.728 ms de hoja. Con esta placa,
 * el que comparte manda un ENLACE —sin espera— y el que recibe ve una imagen igual, porque la dibuja el
 * servidor. Es la misma jugada que ya se hizo con el torneo y con el amistoso.
 *
 * POR QUE ACÁ LA SIGLA IMPORTA TANTO. El plan gratis no lleva imagenes: el almacenamiento es el costo
 * real de la app, asi que su valor esta en OTRA cosa — en que al equipo lo encuentren. Muchos equipos no
 * tienen escudo, y un hueco gris no publicita nada. Cuando no hay escudo, la identidad es **la sigla
 * pintada con el color del club**, que es el lenguaje que la app ya usa en todos lados.
 *
 * POR QUE NO PROMETE PLANTEL SI NO HAY. Un equipo vacio no se indexa (cualquiera puede crear uno con
 * cualquier nombre). La placa no puede decir "11 jugadores" si no hay ninguno: seria la misma clase de
 * mentira que el precio que no se pudo leer.
 *
 * Mismos materiales de marca que las otras placas (`lib/og-assets.tsx`) y mismas condiciones de
 * visibilidad que la pagina publica, para no prometer algo que despues no existe.
 */

export const runtime = "nodejs";
export const alt = "Equipo de Fulbito Arena";
export const size = { width: 1200, height: 630 };
export const contentType = "image/webp";

/** El color del club solo se usa si es un color de verdad: un texto suelto en una placa se ve roto. */
function colorDelClub(valor: string | null | undefined) {
  const color = String(valor ?? "").trim();
  return /^#[0-9a-f]{3}$|^#[0-9a-f]{6}$/i.test(color) ? color : null;
}

export default async function TarjetaEquipo({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  let equipo: Awaited<ReturnType<typeof cargarEquipoPublico>>["equipo"] = null;
  let plantel: Awaited<ReturnType<typeof cargarEquipoPublico>>["plantel"] = [];
  try {
    const carga = await cargarEquipoPublico(slug);
    equipo = carga.equipo;
    plantel = carga.plantel;
  } catch {
    // Sin datos igual hay placa: el robot que la pide (WhatsApp, Facebook, X) no entiende de errores.
  }

  const nombre = (equipo?.name ?? "Fulbito Arena").toUpperCase();
  const sigla = (equipo?.short_name ?? "FA").toUpperCase().slice(0, 4);
  const color = colorDelClub(equipo?.primary_color);
  const barrio = equipo?.neighborhood?.trim() || "";
  const desde = equipo?.founded_year ? `Desde ${equipo.founded_year}` : "";
  const cuantos = plantel.length > 0 ? `${plantel.length} ${plantel.length === 1 ? "jugador" : "jugadores"}` : "";
  const linea = [barrio, desde, cuantos].filter(Boolean).join(" · ");
  /*
    Los primeros del plantel: es lo que hace que un jugador quiera compartir la placa de su equipo.

    El rol va TRADUCIDO, con la misma funcion que usa la ficha. Antes iba crudo y en la placa publicada
    se leia "Millanez Maximo · player" —en ingles— mientras la ficha del mismo jugador decia "Jugador".
    Se vio mirando la imagen en produccion, no el codigo: las dos partes eran correctas por separado.
  */
  const nombres = plantel
    .slice(0, 5)
    .map((jugador) =>
      jugador.role ? `${jugador.display_name} · ${etiquetaDeRol(jugador.role)}` : jugador.display_name
    );

  const [escudoMarca, anton, escudoEquipo] = await Promise.all([
    escudoComoDataUrl(),
    fuenteDeMarca(),
    equipo
      ? fotoComoDataUrl(equipo.badge_card_url || equipo.badge_icon_url || equipo.badge_url)
      : Promise.resolve(null)
  ]);

  const tamanoNombre = nombre.length > 26 ? 54 : nombre.length > 16 ? 68 : 84;

  const placa = new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          display: "flex",
          width: "100%",
          height: "100%",
          background: AZUL_MARCA,
          color: "#eafbff",
          overflow: "hidden"
        }}
      >
        <div
          style={{
            position: "absolute",
            left: -120,
            right: -120,
            bottom: -220,
            height: 520,
            display: "flex",
            borderRadius: 999,
            background:
              "repeating-linear-gradient(90deg, rgba(20,146,88,.30) 0 7%, rgba(11,106,63,.30) 7% 14%)",
            borderTop: "4px solid rgba(255,255,255,.12)"
          }}
        />
        <div
          style={{
            position: "absolute",
            top: -200,
            right: -120,
            width: 620,
            height: 620,
            display: "flex",
            borderRadius: 999,
            background: "radial-gradient(circle at 50% 50%, rgba(143,216,255,.20), rgba(143,216,255,0) 62%)"
          }}
        />

        <div
          style={{
            position: "relative",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: 790,
            height: "100%",
            padding: "46px 30px 40px 54px"
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            {bloqueDeMarca(escudoMarca)}

            <div style={{ display: "flex", marginTop: 26 }}>
              <div
                style={{
                  display: "flex",
                  padding: "9px 18px",
                  border: "1px solid rgba(143,216,255,0.5)",
                  borderRadius: 999,
                  background: "rgba(143,216,255,0.12)",
                  color: "#bfe9ff",
                  fontSize: 17,
                  fontWeight: 700,
                  letterSpacing: 3
                }}
              >
                EQUIPO
              </div>
            </div>

            <div
              style={{
                display: "flex",
                marginTop: 18,
                fontFamily: anton ? "Anton" : undefined,
                fontSize: tamanoNombre,
                lineHeight: 0.96,
                color: "#ffffff"
              }}
            >
              {nombre}
            </div>

            <div
              style={{ display: "flex", width: 120, height: 6, borderRadius: 3, background: "#f1c75b", marginTop: 18 }}
            />

            {linea ? (
              <div style={{ display: "flex", marginTop: 16, fontSize: 25, fontWeight: 700, color: "#f4fbff" }}>
                {linea}
              </div>
            ) : null}

            {nombres.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", marginTop: 14, gap: 4 }}>
                {nombres.map((texto) => (
                  <div key={texto} style={{ display: "flex", fontSize: 21, color: "#cfe9f8" }}>
                    {texto}
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", alignItems: "center", fontSize: 19, fontWeight: 700, color: "#a9d9ef" }}>
              <span>{SITIO_VISIBLE}</span>
              <span style={{ margin: "0 10px" }}>·</span>
              <span>Plantel, resultados y amistosos</span>
            </div>
            {/* Le habla al rival, no al que ya es del club: la placa circula entre equipos del mismo barrio. */}
            <div style={{ display: "flex", marginTop: 8, fontSize: 17, fontWeight: 700, color: "#f1c75b" }}>
              Armá tu equipo y coordiná amistosos gratis
            </div>
          </div>
        </div>

        {escudoEquipo ? (
          <div
            style={{
              position: "absolute",
              right: 62,
              top: 132,
              width: 300,
              height: 300,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "rgba(5,10,16,.62)",
              border: "1px solid rgba(255,255,255,.16)",
              borderRadius: 40,
              padding: 18
            }}
          >
            <img alt="" src={escudoEquipo} style={{ objectFit: "contain", borderRadius: 28 }} height={240} width={240} />
          </div>
        ) : (
          /* Sin escudo NO va un hueco gris: va la sigla con el color del club, que es la identidad que la
             app ya usa cuando todavia no hay imagen. */
          <div
            style={{
              position: "absolute",
              right: 62,
              top: 132,
              width: 300,
              height: 300,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: color ?? "rgba(5,10,16,.62)",
              border: "3px solid rgba(241,199,91,.86)",
              borderRadius: 40,
              fontFamily: anton ? "Anton" : undefined,
              fontSize: 104,
              color: "#ffffff"
            }}
          >
            {sigla}
          </div>
        )}
      </div>
    ),
    {
      ...size,
      fonts: anton ? [{ name: "Anton", data: anton, weight: 400 as const, style: "normal" as const }] : undefined
    }
  );

  const png = Buffer.from(await placa.arrayBuffer());

  try {
    const webp = await sharp(png).webp({ quality: 78, effort: 4 }).toBuffer();
    return new Response(new Uint8Array(webp), {
      headers: {
        "content-type": "image/webp",
        "content-length": String(webp.length),
        "cache-control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
      }
    });
  } catch {
    // Si la conversion falla, se devuelve el PNG: pesa mas, pero es la vista previa.
    return new Response(new Uint8Array(png), {
      headers: { "content-type": "image/png", "cache-control": "public, max-age=3600" }
    });
  }
}
