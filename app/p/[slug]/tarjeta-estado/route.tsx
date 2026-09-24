import { ImageResponse } from "next/og";
import sharp from "sharp";
import { professorKindLabel, professorPhotoUrl } from "@/lib/professors";
import { cargarProfesorPublico, disciplinasDe } from "@/lib/professor-public";
import {
  AZUL_MARCA,
  SITIO_VISIBLE,
  escudoComoDataUrl,
  fotoComoDataUrl,
  fuenteDeMarca
} from "@/lib/og-assets";

/**
 * La placa vertical (1080x1920) que el profe se baja y postea.
 *
 * POR QUE EXISTE, ADEMAS DE LA HORIZONTAL
 * --------------------------------------
 * La placa horizontal (`opengraph-image.tsx`) la pega el sistema solo cuando alguien comparte el
 * enlace: el profe no la ve ni la elige. Funciona, pero es pasiva: aparece si alguien comparte.
 *
 * Esta es lo contrario. Es un archivo que el profe SE LLEVA Y PUBLICA donde ya tiene a su gente:
 * el estado de WhatsApp y las historias de Instagram, que es donde de verdad se ve. Y ahi no hay
 * enlace que desplegar: la placa tiene que traer todo puesto —marca, nombre, tipo, barrio y
 * direccion— porque el que la mira no va a tocar nada.
 *
 * Esa es la diferencia entre las dos: la horizontal es una vista previa, la vertical es un aviso.
 * Por eso la vertical no es la horizontal estirada, y tiene su propio encuadre: foto a sangre
 * completa, nombre enorme abajo, y el dominio en el pie para el que la vea de pasada.
 *
 * POR QUE NO HAY QUE ABRIR SESION. El que la baja tiene que ser el profe, pero no hace falta que
 * la app lo sepa: la placa sale de datos que ya son publicos (su ficha publicada). Pedir sesion
 * para bajar la propia placa solo agrega un paso que se puede romper en el peor momento, que es
 * justo cuando el profe por fin se entusiasmo.
 */

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { profesor } = await cargarProfesorPublico(slug);

  /* Sin ficha se devuelve una placa de marca igual: quien la pida puede venir de un enlace viejo o
     escribio mal la direccion, y devolverle un error de texto plano no le sirve a nadie. */
  const nombre = (profesor?.name ?? "Fulbito Arena").toUpperCase();
  const tipo = profesor ? professorKindLabel(profesor.kind).toUpperCase() : "TORNEOS BARRIALES";
  const barrio = profesor?.neighborhood ?? "";
  const disciplinas = profesor ? disciplinasDe(profesor).join(" · ") : "Futbol, futsal, arqueros y escuelita";

  const [escudo, foto, anton] = await Promise.all([
    escudoComoDataUrl(),
    fotoComoDataUrl(profesor ? professorPhotoUrl(profesor) : null),
    fuenteDeMarca()
  ]);

  // Mismo criterio que la horizontal: el nombre manda, pero baja antes que cortarse.
  const tamanoNombre = nombre.length > 26 ? 68 : nombre.length > 18 ? 84 : nombre.length > 12 ? 108 : 132;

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
        {/* La foto va a sangre completa: en un estado la placa compite con todo lo demas que hay en
            la pantalla, y una foto chica en un recuadro no frena el pulgar. */}
        {foto ? (
          <img
            alt=""
            height={1920}
            src={foto}
            style={{ position: "absolute", top: 0, left: 0, width: 1080, height: 1920, objectFit: "cover" }}
            width={1080}
          />
        ) : null}

        {/* Cuando el profe no cargo foto —el paso es opcional— la placa no puede quedar con dos
            tercios de azul vacio: en un estado, eso se ve como una placa rota al lado de las otras
            nueve historias del dia. Se llena con el escudo de marca en marca de agua, que ademas
            suma marca sin gritar. Con foto, esta capa no existe. */}
        {!foto && escudo ? (
          <img
            alt=""
            height={420}
            src={escudo}
            style={{ position: "absolute", top: 400, left: 330, width: 420, height: 420, opacity: 0.13 }}
            width={420}
          />
        ) : null}

        {/* El velo: oscurece arriba para que la marca se lea y abajo para que el nombre se lea,
            y deja la cara del medio intacta. Sin el, el texto se pierde sobre cualquier foto. */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            backgroundImage:
              "linear-gradient(180deg, rgba(5,11,24,0.9) 0%, rgba(5,11,24,0.28) 26%, rgba(5,11,24,0.34) 52%, rgba(5,11,24,0.94) 82%, #050b18 100%)"
          }}
        />

        <div
          style={{
            position: "relative",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: "100%",
            height: "100%",
            padding: "72px"
          }}
        >
          <div style={{ display: "flex", alignItems: "center" }}>
            {escudo ? (
              <img alt="" height={78} src={escudo} style={{ objectFit: "contain" }} width={78} />
            ) : null}
            <div style={{ display: "flex", flexDirection: "column", marginLeft: 18 }}>
              <span style={{ fontSize: 34, fontWeight: 900, letterSpacing: 2.6 }}>FULBITO ARENA</span>
              <span style={{ fontSize: 17, fontWeight: 700, letterSpacing: 5, color: "#8fd8ff" }}>
                TORNEOS BARRIALES
              </span>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex" }}>
              <div
                style={{
                  display: "flex",
                  padding: "12px 24px",
                  border: "1px solid rgba(143,216,255,0.55)",
                  borderRadius: 999,
                  background: "rgba(143,216,255,0.14)",
                  color: "#bfe9ff",
                  fontSize: 22,
                  fontWeight: 700,
                  letterSpacing: 4
                }}
              >
                {tipo}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                marginTop: 22,
                fontFamily: anton ? "Anton" : undefined,
                fontSize: tamanoNombre,
                lineHeight: 0.94,
                color: "#ffffff"
              }}
            >
              {nombre}
            </div>

            <div
              style={{
                display: "flex",
                width: 160,
                height: 8,
                borderRadius: 4,
                background: "#f1c75b",
                marginTop: 26
              }}
            />

            {barrio ? (
              <div style={{ display: "flex", marginTop: 22, fontSize: 36, fontWeight: 700, color: "#f4fbff" }}>
                {barrio}
              </div>
            ) : null}

            <div style={{ display: "flex", marginTop: 8, fontSize: 28, fontWeight: 700, color: "#f1c75b" }}>
              {disciplinas}
            </div>

            {/* El pie es lo unico que le pide algo al que mira: la direccion. Va ultimo y solo, sin
                competir con nada, porque es el unico dato que hay que recordar de toda la placa. */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                marginTop: 34,
                paddingTop: 26,
                borderTop: "1px solid rgba(169,217,239,0.28)"
              }}
            >
              <div style={{ display: "flex", alignItems: "center", fontSize: 26, fontWeight: 700, color: "#a9d9ef" }}>
                <span>{SITIO_VISIBLE}</span>
                <span style={{ margin: "0 12px" }}>·</span>
                <span>Escribile directo por WhatsApp</span>
              </div>

              {/* LA SEGUNDA LINEA ES EL MOTIVO DE TODO ESTO.
                  Esta placa la sube un profe a su estado, y en su estado la ven otros profes, los
                  padres del club, el coordinador de la escuelita, el delegado de la liga. O sea:
                  exactamente la gente que puede publicar su propia ficha. Sin esta linea, cada
                  placa promociona a una sola institucion; con esta linea, cada placa deja un aviso
                  de Fulbito donde ya hay publico de nuestro rubro. Es la diferencia entre tener
                  cien fichas y tener un directorio que se arma solo. */}
              <div style={{ display: "flex", marginTop: 16, fontSize: 24, fontWeight: 700, color: "#f1c75b" }}>
                ¿Dás clases o tenés club, escuela o federación? Sumate gratis
              </div>
            </div>
          </div>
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
   * SE DEVUELVE JPEG Y NO PNG, y la diferencia es de peso, no de estetica: `next/og` siempre dibuja
   * PNG, y un PNG con una foto adentro pesa 1,4 MB para 1080x1920. En JPEG baja a unos pocos
   * cientos de KB y a ojo no se nota.
   *
   * Importa porque esta placa la SUBE UNA PERSONA a mano: WhatsApp y las historias de Instagram la
   * vuelven a comprimir del otro lado, y una subida de 1,4 MB desde el celular, con datos moviles,
   * en la puerta de la cancha, se hace notar. Ademas el PNG es un formato pensado para dibujos, no
   * para fotos; para una foto es desperdicio puro.
   *
   * Si la conversion falla se devuelve el PNG: mas pesado, pero es la placa. Y el cuerpo de la
   * respuesta se lee UNA sola vez, antes del try, porque en cuanto se consume no se puede volver a
   * leer para el caso de error.
   */
  try {
    const jpeg = await sharp(png).jpeg({ quality: 88 }).toBuffer();
    // `new Uint8Array(...)` y no el Buffer pelado: el tipo de `Response` de Next no acepta un
    // Buffer como cuerpo, y sin esta copia el proyecto no compila.
    return new Response(new Uint8Array(jpeg), {
      headers: {
        "content-type": "image/jpeg",
        "content-length": String(jpeg.length),
        "cache-control": "public, max-age=600"
      }
    });
  } catch {
    return new Response(new Uint8Array(png), {
      headers: {
        "content-type": "image/png",
        "content-length": String(png.length),
        "cache-control": "public, max-age=600"
      }
    });
  }
}
