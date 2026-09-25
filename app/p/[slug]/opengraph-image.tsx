import { ImageResponse } from "next/og";
import sharp from "sharp";
import { professorKindLabel, professorPhotoUrl } from "@/lib/professors";
import { cargarProfesorPublico, disciplinasDe } from "@/lib/professor-public";
import { AZUL_MARCA, SITIO_VISIBLE, bloqueDeMarca, escudoComoDataUrl, fotoComoDataUrl, fuenteDeMarca } from "@/lib/og-assets";

/**
 * La tarjeta que se ve cuando alguien pega el enlace de un profe en WhatsApp.
 *
 * ESTA ES LA PIEZA DE MARKETING MAS IMPORTANTE DE TODO EL DIRECTORIO, y conviene entender por que.
 * El profe comparte su ficha en el grupo del club, en un estado, en la bio de Instagram. Ahora
 * mismo lo que viajaria con ese enlace es una linea de texto gris. Con esta tarjeta viaja una placa
 * con la marca, el tipo (profe, club, escuela, federacion), el nombre grande, el barrio y las
 * disciplinas. El que la ve no abre el enlace para saber de que se trata: ya lo sabe, y por eso lo
 * abre. Cada ficha compartida deja de ser un pedido y pasa a ser un aviso.
 *
 * Es la placa PASIVA: aparece cuando alguien comparte, y el profe no la elige ni la ve. Su par
 * activa es la vertical (`/p/{slug}/tarjeta-estado`), que el profe se baja y publica el mismo en su
 * estado. Las dos comparten los materiales de `lib/og-assets.ts` para que no se parezcan cada vez
 * menos con el tiempo.
 *
 * POR QUE ES DINAMICA Y NO UN ARCHIVO. El resto de las tarjetas del proyecto (`public/og/*.jpg`)
 * se generan con un script y Playwright, y son fijas: sirven para un aviso que dice siempre lo
 * mismo. Aca hay una por cada profe del pais, y cambia cuando el profe cambia su foto o su barrio.
 * No se pueden pre-renderizar, asi que se dibuja al pedirla.
 *
 * POR QUE `next/og` Y NO PLAYWRIGHT. Playwright levanta un Chromium entero: en el servidor de
 * produccion eso no existe. `next/og` dibuja el mismo HTML/CSS (flexbox) sin navegador, con las
 * mismas tipografias de la app.
 */

export const runtime = "nodejs";
export const alt = "Ficha publicada en Fulbito Arena";
export const size = { width: 1200, height: 630 };
export const contentType = "image/webp";

export default async function TarjetaProfesor({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { profesor } = await cargarProfesorPublico(slug);

  /* Sin profe igual hay que devolver una imagen: este endpoint lo pide un robot (WhatsApp,
     Facebook, X) que no entiende de 404, y si recibe HTML roto muestra el enlace pelado. Una placa
     de marca sin datos es mejor que nada, y ademas deja la marca en el grupo. */
  const nombre = (profesor?.name ?? "Fulbito Arena").toUpperCase();
  const tipo = profesor ? professorKindLabel(profesor.kind).toUpperCase() : "TORNEOS BARRIALES";
  const barrio = profesor?.neighborhood ?? "";
  /* Sin acentos: este texto se hornea en la tarjeta, y la fuente que lo pinta no es la del
     navegador. Ver el comentario largo de `disciplineLabels` en lib/professors.ts. */
  const disciplinas = profesor ? disciplinasDe(profesor).join(" · ") : "Futbol, futsal, arqueros e infantil";

  const [escudo, foto, anton] = await Promise.all([
    escudoComoDataUrl(),
    /* El panel de la derecha mide 560x630. Pasarle la geometria hace que la foto llegue ya recortada
       con el acercamiento de la marca, en vez de que la placa herede el encuadre que traiga la foto:
       asi una foto sacada en un cuarto se ve tan de retrato como una de estudio. */
    fotoComoDataUrl(profesor ? professorPhotoUrl(profesor) : null, { ancho: 560, alto: 630 }),
    fuenteDeMarca()
  ]);

  // El nombre manda, pero no puede comerse el lugar del barrio: a partir de cierto largo baja.
  const tamanoNombre = nombre.length > 26 ? 58 : nombre.length > 16 ? 72 : 88;

  const placa = new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          display: "flex",
          width: "100%",
          height: "100%",
          background: AZUL_MARCA,
          color: "#eafbff"
        }}
      >
        {/* La figura vive a la derecha y el velo la funde hacia la izquierda, que es donde va el
            texto: asi el mismo azul de la marca se come la costura entre la foto y el fondo. */}
        {foto ? (
          <img
            alt=""
            height={630}
            src={foto}
            style={{ position: "absolute", top: 0, right: 0, width: 560, height: 630, objectFit: "cover" }}
            width={560}
          />
        ) : null}

        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            backgroundImage:
              "linear-gradient(90deg, #050b18 0%, #050b18 44%, rgba(5,11,24,0.9) 60%, rgba(5,11,24,0.24) 100%)"
          }}
        />

        <div
          style={{
            position: "relative",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: 740,
            height: "100%",
            padding: "46px 54px 40px"
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            {/* La marca, dibujada en un solo lugar para las dos placas. El escudo sube de 58 a 76:
                en la miniatura de WhatsApp —que es donde se ve el 99% de las veces— 58 px quedaba
                como un puntito al lado del nombre, y la marca tiene que leerse sin acercar. */}
            {bloqueDeMarca(escudo)}

            {/* El tipo arriba del nombre: lo primero que hay que entender de una ficha no es como se
                llama la persona, es QUE es. */}
            <div style={{ display: "flex", marginTop: 30 }}>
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
                {tipo}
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

            <div style={{ display: "flex", width: 120, height: 6, borderRadius: 3, background: "#f1c75b", marginTop: 20 }} />

            {barrio ? (
              <div style={{ display: "flex", marginTop: 16, fontSize: 26, fontWeight: 700, color: "#f4fbff" }}>
                {barrio}
              </div>
            ) : null}

            <div style={{ display: "flex", marginTop: 6, fontSize: 21, fontWeight: 700, color: "#f1c75b" }}>
              {disciplinas}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", alignItems: "center", fontSize: 19, fontWeight: 700, color: "#a9d9ef" }}>
              <span>{SITIO_VISIBLE}</span>
              <span style={{ margin: "0 10px" }}>·</span>
              <span>Escribile directo por WhatsApp</span>
            </div>
            {/* Mismo motivo que en la placa vertical: esta imagen circula entre gente de nuestro
                rubro (el grupo del club, el de la escuelita), y es la unica linea que le habla a
                OTRO posible club o profe en vez de al que ya esta mirando la ficha. */}
            <div style={{ display: "flex", marginTop: 8, fontSize: 17, fontWeight: 700, color: "#f1c75b" }}>
              ¿Dás clases o tenés club, escuela o federación? Sumate gratis
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: anton ? [{ name: "Anton", data: anton, weight: 400 as const, style: "normal" as const }] : undefined
    }
  );

  const png = Buffer.from(await placa.arrayBuffer());

  /*
   * ACA VA WEBP, Y EN LA PLACA VERTICAL NO — y la diferencia no es capricho, es quien la usa.
   *
   * Esta imagen no la sube nadie: la pide un robot (WhatsApp, Facebook, X) para armar la vista
   * previa del enlace. Nadie la abre "con" una app, nadie la guarda en el carrete, y todos los
   * clientes que la muestran entienden webp. Para SERVIR, webp pesa menos que JPEG con la misma
   * calidad: es el mismo criterio, y los mismos parametros, que las otras tarjetas del proyecto
   * (`app/f/[code]/og.webp`).
   *
   * La vertical (`/p/{slug}/tarjeta-estado`) es lo contrario: la descarga una persona y la SUBE a
   * Instagram o al estado de WhatsApp. Ahi el formato si importa, porque los formatos de imagen que
   * Instagram acepta son JPEG y PNG — webp no esta en su lista. Entregar un archivo que la app del
   * otro lado no acepta rompe justo el paso que esa placa venia a resolver, y ahorraria unos KB que
   * Instagram re-comprime igual.
   *
   * Si la conversion falla, se devuelve el PNG: mas pesado, pero es la vista previa.
   */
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
    return new Response(new Uint8Array(png), {
      headers: { "content-type": "image/png", "cache-control": "public, max-age=3600" }
    });
  }
}
