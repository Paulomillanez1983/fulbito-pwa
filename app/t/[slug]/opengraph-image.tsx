import { ImageResponse } from "next/og";
import sharp from "sharp";

import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  AZUL_MARCA,
  SITIO_VISIBLE,
  bloqueDeMarca,
  escudoComoDataUrl,
  fotoComoDataUrl,
  fuenteDeMarca
} from "@/lib/og-assets";

/**
 * La placa que se ve cuando alguien pega el enlace de un torneo en WhatsApp.
 *
 * POR QUE EXISTE. Hasta ahora, compartir el fixture o la tabla obligaba al telefono a DIBUJAR una
 * imagen grande y entregarsela a la hoja de compartir del sistema. Medido con un toque real y
 * cronometro en el telefono: 655 ms para dibujarla y 5.728 ms de la hoja para repartirla, o sea casi
 * 6,4 segundos de espera para el que comparte. Con esta placa, el que comparte manda un ENLACE (sin
 * espera) y el que recibe ve una imagen igual, porque la dibuja el servidor.
 *
 * NO ES UN ADORNO: ES LO QUE HACE POSIBLE EL ENVIO INSTANTANEO. Un enlace sin imagen no publicita
 * nada; con imagen, cada fixture compartido deja de ser un pedido y pasa a ser un aviso.
 *
 * POR QUE `next/og` Y NO UN NAVEGADOR. Igual que las otras placas del proyecto
 * (`app/p/[slug]/opengraph-image.tsx`, `app/f/[code]/og.webp`): Playwright levanta un Chromium entero
 * y en produccion eso no existe. `next/og` dibuja el mismo HTML/CSS sin navegador.
 *
 * POR QUE WEBP. La pide un robot (WhatsApp, Facebook, X), no la abre nadie con una app ni la guarda
 * nadie en el carrete. Es el mismo criterio y los mismos parametros que las otras tarjetas.
 */

export const runtime = "nodejs";
export const alt = "Torneo publicado en Fulbito Arena";
export const size = { width: 1200, height: 630 };
export const contentType = "image/webp";

type EquipoDeLaPlaca = {
  name: string | null;
  short_name: string | null;
  badge_url: string | null;
  badge_card_url: string | null;
  badge_icon_url: string | null;
};

type TorneoParaLaPlaca = {
  id: string;
  name: string | null;
  edition_label: string | null;
  category_label: string | null;
  division_label: string | null;
  model_key: string | null;
  field_mode: string | null;
  status: string | null;
  starts_on: string | null;
  ends_on: string | null;
  public_summary: string | null;
};

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/**
 * Una fecha sin hora NO es un instante: es un dia del calendario.
 *
 * `starts_on` es una columna `date` y llega como "2026-09-29". Pasarla por `new Date()` la lee como
 * MEDIANOCHE UTC y al mostrarla en Buenos Aires —tres horas atras— cae el dia anterior. Ya paso en
 * esta app: un torneo que arrancaba el 29 se anunciaba el 28. Aca se leen los numeros y se arma el
 * texto a mano: asi no hay huso horario que lo pueda correr.
 */
function fechaCorta(value?: string | null) {
  const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? "").trim());
  if (!partes) return "";
  const mes = Number(partes[2]);
  if (!Number.isFinite(mes) || mes < 1 || mes > 12) return "";
  return `${Number(partes[3])} ${MESES[mes - 1]} ${partes[1]}`;
}

function formatoDelTorneo(torneo: TorneoParaLaPlaca) {
  const etiquetas: Record<string, string> = {
    liga: "LIGA",
    copa: "COPA",
    eliminatoria: "ELIMINATORIA"
  };
  const base = etiquetas[String(torneo.model_key ?? "").toLowerCase()] ?? "TORNEO";
  const detalle = [torneo.category_label, torneo.division_label].filter(Boolean).join(" / ");
  return detalle ? `${base} · ${detalle}` : base;
}

export default async function TarjetaTorneo({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  let torneo: TorneoParaLaPlaca | null = null;
  let equipos: EquipoDeLaPlaca[] = [];
  let cuantosEquipos = 0;

  try {
    const env = getSupabaseEnv();
    const supabase = await createSupabaseServerClient();
    if (env.configured && supabase) {
      /* Las mismas condiciones que la pagina publica: si la placa mostrara un torneo que la pagina
         no muestra, el enlace llevaria a "Torneo no publicado" despues de haber prometido lo contrario. */
      const { data } = await supabase
        .from("tournaments")
        .select("id,name,edition_label,category_label,division_label,model_key,field_mode,status,starts_on,ends_on,public_summary")
        .eq("slug", slug)
        .eq("commercial_status", "active")
        .in("public_visibility", ["public", "unlisted"])
        .maybeSingle();
      torneo = (data as TorneoParaLaPlaca | null) ?? null;

      if (torneo) {
        const { data: filas } = await supabase
          .from("tournament_teams")
          .select("team_id, teams(name,short_name,badge_url,badge_card_url,badge_icon_url)")
          .eq("tournament_id", torneo.id)
          .limit(60);
        const lista = Array.isArray(filas) ? filas : [];
        cuantosEquipos = lista.length;
        /*
          La consulta anidada puede volver como objeto o como lista de uno segun como la resuelva la
          base, y los tipos generados dicen "lista". Se aceptan las dos formas y se pasa por `unknown`
          a proposito: asumir una sola es lo que hace que hoy compile y manana la placa salga sin
          escudos, en silencio.
        */
        equipos = lista
          .map((fila) => {
            const anidado = (fila as unknown as { teams?: EquipoDeLaPlaca | EquipoDeLaPlaca[] | null }).teams;
            if (!anidado) return null;
            return Array.isArray(anidado) ? anidado[0] ?? null : anidado;
          })
          .filter((equipo): equipo is EquipoDeLaPlaca => Boolean(equipo))
          .slice(0, 4);
      }
    }
  } catch {
    // Sin datos igual hay placa: el robot que la pide no entiende de errores y mostraria el enlace pelado.
  }

  /* Sin torneo se devuelve una placa de marca. Este endpoint lo pide un robot (WhatsApp, Facebook, X)
     que no entiende de 404: si recibe HTML roto muestra el enlace pelado. Una placa de marca sin datos
     es mejor que nada, y ademas deja la marca en el grupo. */
  const nombre = (torneo?.name ?? "Fulbito Arena").toUpperCase();
  const formato = torneo ? formatoDelTorneo(torneo) : "TORNEOS BARRIALES";
  const inicio = fechaCorta(torneo?.starts_on);
  const fin = fechaCorta(torneo?.ends_on);
  const cuando = inicio ? (fin && fin !== inicio ? `${inicio} al ${fin}` : `Desde el ${inicio}`) : "";
  const conteo = cuantosEquipos > 0 ? `${cuantosEquipos} equipos` : "";

  const [escudo, anton, ...escudos] = await Promise.all([
    escudoComoDataUrl(),
    fuenteDeMarca(),
    /* Los escudos se bajan con el mismo ayudante que la foto del profe, que normaliza a JPEG: el
       dibujante de `next/og` (satori) no sabe leer webp, y los escudos generados son SVG. Si alguno
       falla, el ayudante devuelve null y esa placa sale con menos escudos: nunca se rompe por uno. */
    ...equipos.map((equipo) =>
      fotoComoDataUrl(equipo.badge_card_url || equipo.badge_icon_url || equipo.badge_url)
    )
  ]);

  const tamanoNombre = nombre.length > 34 ? 54 : nombre.length > 22 ? 66 : 82;
  const hayEscudos = escudos.some(Boolean);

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
        {/* El fondo de la marca: una cancha sugerida, no una foto. Un torneo no tiene "foto del
            torneo", y una foto de un partido cualquiera mentiria sobre lo que hay del otro lado. */}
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
            top: -180,
            right: -140,
            width: 640,
            height: 640,
            display: "flex",
            borderRadius: 999,
            background:
              "radial-gradient(circle at 50% 50%, rgba(143,216,255,.20), rgba(143,216,255,0) 62%)"
          }}
        />

        <div
          style={{
            position: "relative",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: 760,
            height: "100%",
            padding: "46px 30px 40px 54px"
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            {bloqueDeMarca(escudo)}

            <div style={{ display: "flex", marginTop: 28 }}>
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
                {formato.toUpperCase()}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                marginTop: 20,
                fontFamily: anton ? "Anton" : undefined,
                fontSize: tamanoNombre,
                lineHeight: 0.96,
                color: "#ffffff"
              }}
            >
              {nombre}
            </div>

            <div
              style={{
                display: "flex",
                width: 120,
                height: 6,
                borderRadius: 3,
                background: "#f1c75b",
                marginTop: 20
              }}
            />

            {(conteo || cuando) ? (
              <div style={{ display: "flex", marginTop: 18, fontSize: 25, fontWeight: 700, color: "#f4fbff" }}>
                {[conteo, cuando].filter(Boolean).join(" · ")}
              </div>
            ) : null}
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", alignItems: "center", fontSize: 19, fontWeight: 700, color: "#a9d9ef" }}>
              <span>{SITIO_VISIBLE}</span>
              <span style={{ margin: "0 10px" }}>·</span>
              <span>Fixture, tabla y resultados en vivo</span>
            </div>
            {/* Es la unica linea que le habla a OTRO organizador en vez de al que ya esta mirando el
                torneo: la placa circula en el grupo del club, entre gente del mismo rubro. */}
            <div style={{ display: "flex", marginTop: 8, fontSize: 17, fontWeight: 700, color: "#f1c75b" }}>
              Organizá tu torneo gratis en Fulbito Arena
            </div>
          </div>
        </div>

        {hayEscudos ? (
          <div
            style={{
              position: "absolute",
              right: 54,
              top: 96,
              width: 336,
              height: 336,
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "center",
              gap: 18,
              padding: 22,
              background: "rgba(5,10,16,.62)",
              border: "1px solid rgba(255,255,255,.16)",
              borderRadius: 38
            }}
          >
            {escudos.map((dataUrl, indice) =>
              dataUrl ? (
                <img
                  key={`escudo-${indice}`}
                  alt=""
                  height={136}
                  src={dataUrl}
                  style={{ objectFit: "contain", borderRadius: 26 }}
                  width={136}
                />
              ) : null
            )}
          </div>
        ) : (
          <div
            style={{
              position: "absolute",
              right: 54,
              top: 96,
              width: 336,
              height: 336,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "rgba(5,10,16,.62)",
              border: "3px solid rgba(241,199,91,.86)",
              borderRadius: 38,
              fontFamily: anton ? "Anton" : undefined,
              fontSize: 132,
              color: "#f1c75b"
            }}
          >
            FA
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
