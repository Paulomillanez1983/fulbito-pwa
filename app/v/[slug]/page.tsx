import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BadgeCheck, Clock3, MapPin, MessageCircle, Ruler, Users } from "lucide-react";
import { ShareProfileButton } from "@/components/share-profile-button";
import { VenueOwnMap } from "@/components/venue-own-map";
import { VenueCarousel } from "@/components/venue-carousel";
import { VenueAvailability } from "@/components/venue-availability";
import { siteUrl } from "@/lib/site";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { venueSurfaceSummary } from "@/lib/venue-options";
import { venueBookingWhatsappUrl } from "@/lib/venues/public-venue";
import { cargarCanchaPublica, formatosDe } from "@/lib/venue-public";
import { amenityLabels } from "@/lib/venue-amenities";
import {
  hasVenueCoordinates,
  venueAddressLine,
  venueGallery,
  venueHeroImage,
  venueMapsUrl,
  venueMinutesLabel,
  venueModePriceItems,
  venueMoney,
  venuePricePerPlayer,
  venuePriceRows,
  venuePriceSummary,
  venueReservationWhatsappUrl
} from "@/lib/venues/public-venue";

/**
 * La ficha publica de una cancha.
 *
 * POR QUE EXISTE
 *
 * Un profe, un club, una escuela o una federacion ya tienen la suya en `/p/[slug]`: pegan el enlace en
 * su estado de WhatsApp y el que lo abre ve quien es, donde queda y como escribirle. Una cancha no
 * tenia nada: fuera de la app era invisible. Y la cancha es el actor que mas gente mueve —cada
 * amistoso, cada liga y cada torneo pasa por una— asi que era la que mas perdia por no tener ficha.
 *
 * Ademas es la boca del embudo del negocio: esta ficha la comparte el DUEÑO con sus clientes, y esos
 * clientes son equipos. Sin equipos no hay Equipo Pro, y sin Equipo Pro no hay ingreso.
 *
 * COMO SE ABRE EN WHATSAPP
 *
 * El enlace no puede depender de JavaScript: cuando alguien pega la URL en WhatsApp, WhatsApp no
 * ejecuta la app, lee el HTML. Por eso el titulo es el nombre de la cancha y no "Fulbito Arena": lo
 * que tiene que leer el que recibe el mensaje es QUE le estan pasando.
 *
 * LAS CLASES DE ESTILO SON LAS MISMAS QUE LAS DE LA FICHA DE UN PROFE, a proposito. La barra, la
 * tarjeta, la foto, los chips y el pie son el mismo layout, y duplicar ese CSS es la forma mas rapida
 * de que las dos fichas se vean distintas con el tiempo. Lo propio de una cancha —precio, formatos,
 * galeria— tiene su clase aparte.
 *
 * LOS DATOS SALEN DE `lib/venues/public-venue.ts`, que es lo que ya usa el directorio. La ficha no
 * calcula precios ni arma enlaces por su cuenta: si lo hiciera, el dia que cambie una regla el
 * directorio y la ficha dirian cosas distintas de la misma cancha.
 */

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const { cancha } = await cargarCanchaPublica(slug);
  if (!cancha) {
    return { title: "Cancha no encontrada | Fulbito Arena", robots: { index: false } };
  }

  /*
    EL TITULO NO REPITE LO QUE YA DICE LA TARJETA.

    WhatsApp arma la vista previa en tres lineas: titulo, descripcion y dominio. Si el titulo es
    "Cancha Villa Allende" y la descripcion arranca con "Cancha en Villa Allende", la misma ciudad
    aparece en la imagen, en el titulo y en el texto. El nombre va una sola vez; el resto informa
    lo que el jugador necesita para decidir: formatos, precio y como reservar.
  */
  const formatos = formatosDe(cancha).join(" · ");
  const precio = cancha.price_per_hour
    ? `$${Number(cancha.price_per_hour).toLocaleString("es-AR")} el turno`
    : "";
  const titulo = cancha.name;
  const servicios = amenityLabels(cancha.amenities).slice(0, 3);
  const descripcion = [formatos, precio, ...servicios, "Reservá por WhatsApp"].filter(Boolean).join(" · ");

  /* Sin `images`: si la ficha de cancha todavia no tiene una placa propia, que la tarjeta la aporte
     la imagen por defecto del sitio. Cuando se agregue `opengraph-image.tsx` a esta carpeta, Next la
     va a tomar sola sin tocar nada de aca. Tampoco se declara la foto de la cancha: el enlace
     compartido mostraria una foto suelta sin nombre ni barrio, que es justo lo que hay que evitar. */
  return {
    title: `${titulo} | Fulbito Arena`,
    description: descripcion,
    openGraph: { title: titulo, description: descripcion, type: "website" },
    twitter: { card: "summary_large_image", title: titulo, description: descripcion }
  };
}

export default async function CanchaPublicaPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { cancha, configurado } = await cargarCanchaPublica(slug);
  const servicios = cancha ? amenityLabels(cancha.amenities) : [];

  if (!configurado) {
    return (
      <main className="professor-public venue-public">
        <div className="professor-public__aviso">
          <strong>Todavia no se pueden mostrar las fichas</strong>
          <p>Falta configurar la conexion con la base. Avisale a quien administra Fulbito Arena.</p>
        </div>
      </main>
    );
  }

  if (!cancha) notFound();

  /*
   * UNA FOTO DE PORTADA ES UNA FOTO. UN ESCUDO ES UN ESCUDO.
   *
   * `venueHeroImage` cae al escudo cuando la cancha no cargo fotos, y esta bien para una miniatura: es
   * mejor mostrar el escudo que un hueco. Pero como PORTADA a sangre —una caja de 16/10— un escudo
   * queda recortado y nadando en negro, y se ve como un error de la app en vez de como la cancha.
   *
   * Se probo en el telefono: con el escudo de Potrero San Martin de fondo, la portada se veia mal. Asi
   * que la portada grande solo se usa si hay FOTO; si no, va la ficha de texto con el escudo de avatar,
   * que es donde el escudo se ve como lo que es.
   */
  const esFoto = (valor: unknown): valor is string =>
    typeof valor === "string" && valor.trim().startsWith("http");
  const fotoDePortada = [cancha.hero_url, cancha.cover_url].find(esFoto) ?? null;
  const escudo = [cancha.logo_url, cancha.marker_url].find(esFoto) ?? null;
  const portada = fotoDePortada ?? venueHeroImage(cancha);
  /*
    LA GALERIA NO REPITE LA PORTADA (18/10/2026).

    Medido en la ficha real: la foto de arriba y la primera de la galeria eran la misma imagen, a
    pantalla completa las dos. Para quien entra, no se lee como "hay dos fotos": se lee como que la
    galeria esta rota o que la cancha tiene una sola foto repetida.
  */
  const galeria = venueGallery(cancha).filter((foto) => foto !== fotoDePortada);
  const whatsapp = venueReservationWhatsappUrl(cancha);
  const reservar = venueBookingWhatsappUrl(cancha);
  const maps = venueMapsUrl(cancha);
  const formatos = formatosDe(cancha);
  const precios = venueModePriceItems(cancha);
  const filasPrecio = venuePriceRows(cancha);
  const resumenPrecio = venuePriceSummary(cancha);
  const porJugador = venuePricePerPlayer(cancha);
  /*
    LA BARRA FIJA NO PUEDE MOSTRAR TODOS LOS PRECIOS (18/10/2026).

    Con dos formatos, `resumenPrecio` arma "5 vs 5 $ 11.000 / 7 vs 7 $ 11.000", que en 412px se
    parte en dos lineas dentro de la barra y empuja el boton. En una barra de accion hay lugar para
    una cifra: se muestra la mas baja, con "desde", que es la que hace que alguien siga leyendo.
  */
  const preciosNumericos = precios
    .map((item) => ({ item, valor: Number(String(item.price).replace(/[^\d]/g, "")) }))
    .filter((par) => par.valor > 0);
  const precioMasBajo = preciosNumericos.length
    ? preciosNumericos.reduce((menor, par) => (par.valor < menor.valor ? par : menor)).item
    : null;
  const tieneUbicacion = hasVenueCoordinates(cancha);

  /* El dueño ve su ficha distinto: es la unica persona a la que le sirve saber que le falta cargar. */
  const supabase = await createSupabaseServerClient();
  const sesion = supabase ? (await supabase.auth.getUser()).data : null;
  const esDueno = Boolean(sesion?.user && cancha.owner_id && sesion.user.id === cancha.owner_id);

  return (
    <main className="professor-public venue-public">
      <header className="professor-public__barra">
        <Link className="professor-public__volver" href="/app?start=venues">
          <ArrowLeft size={16} />
          Fulbito Arena
        </Link>
        <ShareProfileButton basePath="/v" nombre={cancha.name} rol="Cancha" slug={cancha.slug} />
      </header>

      {/*
        LA PORTADA VA A SANGRE Y ES EL ELEMENTO MAS GRANDE DE LA FICHA.

        Con la foto chica al costado, la ficha se leia como una ficha de contacto. Con la foto grande y
        el nombre encima sobre un velo degradado, se lee como una CANCHA — que es lo que la persona vino
        a ver antes de decidir si reserva.

        `fetchPriority="high"` no es un detalle: esta imagen es el elemento mas grande de la pantalla, o
        sea el LCP. Marcarla alta hace que el navegador la baje antes que todo lo demas, y el titulo
        aparece pegado a la foto en vez de despues de ella.

        El `sello` va con vidrio (`backdrop-filter`) para no tapar la foto con un bloque opaco y seguir
        siendo legible sobre cualquier imagen, clara u oscura.
      */}
      {fotoDePortada ? (
        /* Portada y galeria eran dos bloques: una foto grande arriba y, mas abajo, la misma foto
           otra vez en una grilla. Ahora es un solo carrusel con todas las fotos, que se arrastra.
           El titulo queda fijo encima para que no se vaya con el movimiento. */
        <VenueCarousel
          alt={`${cancha.name} en ${cancha.neighborhood}`}
          className="venue-public__portada"
          overlay={
            <div className="venue-public__portada-datos">
              <span className="venue-public__sello">
                <BadgeCheck size={13} />
                Cancha verificada
              </span>
              <h1 className="venue-public__titulo">{cancha.name}</h1>
            </div>
          }
          photos={[fotoDePortada, ...galeria]}
          priority
          showArrows
          showDots
        />
      ) : (
        /* Sin foto no se inventa un degradado "de marca": se usa la ficha de texto, con las iniciales
           como respaldo. Una portada vacia se ve como un error; un texto, no. */
        <section className="professor-public__ficha">
          {/* Si hay escudo, se muestra como avatar: ahi se ve como lo que es. Si no, las iniciales. */}
          <span
            className={`professor-public__foto${escudo ? "" : " is-initials"}`}
            style={escudo ? { backgroundImage: `url("${escudo}")` } : undefined}
          >
            {escudo ? <img alt="" src={escudo} /> : cancha.name.slice(0, 2).toUpperCase()}
          </span>
          <div className="professor-public__datos">
            <span className="professor-public__tipo">
              <BadgeCheck size={14} />
              Cancha verificada
            </span>
            <h1>{cancha.name}</h1>
          </div>
        </section>
      )}

      {/* El domicilio es un enlace y no texto: quien busca una cancha lo primero que quiere saber,
          despues de leer donde queda, es donde queda EN UN MAPA. Mandarlo a buscarlo a mano es
          perderlo ahi. Abre en Google Maps, sin sacarlo de la ficha. */}
      {maps ? (
        <a className="professor-public__barrio" href={maps} rel="noopener noreferrer" target="_blank">
          <MapPin size={14} />
          {venueAddressLine(cancha)}
          <span className="professor-public__barrio-cta">Ver en Maps</span>
        </a>
      ) : null}

      {/*
        LOS CHIPS DE FORMATO SE FUERON (18/10/2026).

        Decian "5 vs 5" y "7 vs 7", y tres lineas mas abajo las tarjetas de precio decian
        exactamente lo mismo, con el precio al lado. Repetir el formato dos veces seguidas no agrega
        informacion: ocupa la primera pantalla, que es donde el que entra decide si sigue leyendo.
        `formatos` se sigue usando para los datos estructurados, que es donde si sirve.
      */}

      {/* EL PRECIO VA ARRIBA Y DESGLOSADO POR FORMATO.
          Es LA pregunta de quien busca cancha, y esconderla solo consigue que pregunte por WhatsApp
          para averiguarla: exactamente el paso que esta ficha existe para ahorrar. Se muestra por
          formato porque una cancha de futbol 5 y la misma de futbol 11 no salen lo mismo, y un
          promedio no le sirve a nadie para decidir. */}
      {filasPrecio.length ? (
        <ul className="venue-public__precios">
          {filasPrecio.map((fila) => (
            <li key={fila.mode}>
              <span>{fila.label}</span>
              <strong>{fila.hasPrice ? venueMoney(fila.precio) : "Consultar"}</strong>
              {/* EL PRECIO SIN UNIDAD NO ES UN PRECIO. "$ 11.000" puede ser la hora, el turno o la
                  seña. Y desde que el turno se arma por formato, "por hora" era directamente falso
                  en futbol 7 y 11: la duracion que se muestra es la misma que usa el turnero. */}
              <em>turno de {venueMinutesLabel(fila.minutos)}</em>
            </li>
          ))}
        </ul>
      ) : (
        <p className="venue-public__precio-unico">
          <strong>{resumenPrecio}</strong>
          <span>{cancha.price_per_hour ? "por hora" : "a consultar"}</span>
        </p>
      )}

      {/*
        EL PRECIO, EN EL TAMAÑO EN QUE LA GENTE LO PIENSA.

        "38.000 la hora" es un numero grande y abstracto; "≈ 3.800 por jugador" es el mismo numero del
        tamaño de una gaseosa, y es como se reparte de verdad: el que junta la cancha divide entre los
        que van. El mismo dato enmarcado en la decision real ("cuanto me sale a MI") se percibe distinto,
        y no se inventa nada: es el precio dividido por los que juegan.
      */}
      {porJugador ? (
        <p className="venue-public__por-jugador">
          <Users size={15} />
          <span>
            ≈ <strong>{porJugador.monto}</strong> por jugador
            <em>{porJugador.jugadores} en cancha · el mismo precio repartido</em>
          </span>
        </p>
      ) : null}

      {/*
        EL BOTON DE RESERVAR VA ACA, NO AL FINAL (19/10/2026).

        Antes la unica accion vivia en la barra pegada al pie. Funciona, pero llega tarde: el que
        entra por un link ya sabe el precio y quiere el turno; obligarlo a recorrer servicios,
        horarios, fotos y mapa para encontrar el boton es pedirle que se convenza dos veces.

        Va debajo del precio porque ahi termina la pregunta "cuanto sale" y empieza la de "lo
        tomo". La barra del pie se queda: una es para decidir, la otra para no perder el hilo.
      */}
      {reservar ? (
        <div className="venue-public__reserva">
          <a className="venue-public__reserva-btn" href={reservar} rel="noopener noreferrer" target="_blank">
            <MessageCircle size={18} />
            Reservar turno
          </a>
          <span className="venue-public__reserva-nota">Te contesta la cancha por WhatsApp</span>
        </div>
      ) : null}

      {/* El mismo panel sirve para el jugador y para el dueno: si es el dueno, toca una hora y
          la marca ocupada. Asi no hay que aprender otra pantalla para mantener los horarios. */}
      <VenueAvailability
        isOwner={esDueno}
        phone={cancha.phone}
        tono="ficha"
        venueId={cancha.id}
        venueName={cancha.name}
      />

      {servicios.length ? (
        <section className="venue-public__servicios">
          <span className="venue-public__servicios-titulo">Servicios</span>
          <div className="venue-public__servicios-lista">
            {servicios.map((servicio) => (
              <span key={servicio}>{servicio}</span>
            ))}
          </div>
        </section>
      ) : null}

      <ul className="venue-public__datos">
        {cancha.open_hours ? (
          <li>
            <Clock3 size={15} />
            <strong>{cancha.open_hours}</strong>
            <span>Horarios</span>
          </li>
        ) : null}
        {/*
          LA TARJETA DE "SUPERFICIE" SE QUITO, Y NO POR UN CAPRICHO ESTETICO.

          En `lib/venue-options.ts`, `venueSurfaceOptions` tiene valores `"5v5" | "7v7" | "11v11"`, y
          `VenueSurfaceValue` ES `FieldMode`. O sea: la app llama "superficie" a lo que en realidad es el
          FORMATO DE JUEGO, y el alta guarda los formatos en la columna `surface`.

          Por eso esta ficha mostraba "SUPERFICIE: 5v5" — que no dice nada: "5v5" no es una superficie
          (una superficie es cesped o sintetico), y ademas el formato ya esta dicho arriba, en los chips.

          Aca se quita la tarjeta: repetir el formato bajo un rotulo equivocado es peor que no mostrarlo.
          La confusion de fondo (el modelo llama superficie al formato) queda anotada para corregirla en
          el alta y en los rotulos, que es donde se origina.
        */}
      </ul>

      <div className="professor-public__acciones">
        {whatsapp ? (
          <a className="professor-public__whatsapp" href={whatsapp} rel="noopener noreferrer" target="_blank">
            <MessageCircle size={18} />
            Consultar disponibilidad
          </a>
        ) : null}
      </div>



      {/* El mapa va despues del contacto: quien entra por un enlace ya sabe que cancha vino a ver, y
          la primera pregunta es "como reservo", no "donde queda". El mapa responde la segunda. */}
      <VenueOwnMap cancha={cancha} />

      {/* Si es el dueño y le falta la ubicacion, se le dice. Sin esto se entera recien cuando ve que su
          cancha no aparece en el mapa del directorio, y no tiene como saber por que. */}
      {esDueno && !tieneUbicacion ? (
        <p className="professor-public__zona">
          Tu cancha todavia no aparece en el mapa porque le falta la ubicacion. Cargala desde tu panel y
          aparece sola, sin que tengas que hacer nada mas.
        </p>
      ) : null}

      {/*
        LA BARRA DE RESERVA, SIEMPRE A MANO (18/10/2026).

        Es el patron de las fichas que venden -Airbnb, Booking-: el precio y la accion no se van con
        el scroll. Aca el boton de WhatsApp estaba a media pantalla; si alguien mira las fotos, el
        mapa o los horarios, lo pierde y tiene que volver a buscarlo.

        Queda pegada abajo, con el precio a la izquierda y una sola accion a la derecha. En pantalla
        grande no aparece: ahi el boton del cuerpo se ve sin scrollear.
      */}
      {reservar || precioMasBajo || resumenPrecio ? (
        <div className="venue-public__barra-fija">
          <div className="venue-public__barra-fija-precio">
            <strong>{precioMasBajo ? `Desde ${precioMasBajo.price}` : resumenPrecio || "Consultar"}</strong>
            <span>por turno</span>
          </div>
          {reservar ? (
            <a href={reservar} rel="noopener noreferrer" target="_blank">
              <MessageCircle size={17} />
              Reservar
            </a>
          ) : null}
        </div>
      ) : null}

      <section className="professor-public__invitacion professor-public__invitacion--full">
        <strong>¿Tenés una cancha?</strong>
        <p>
          Publicala gratis, aparecé en el mapa de tu zona y recibí consultas por WhatsApp. Los torneos y
          las ligas te salen gratis.
        </p>
        <Link href="/app?start=venues">Sumar mi cancha</Link>
      </section>

      {/*
        DATOS ESTRUCTURADOS. ES MARKETING QUE NO SE VE EN LA APP.

        Esto es lo que hace que Google entienda que esta pagina es un LUGAR —una cancha, con direccion,
        horarios y precios— y no "una pagina mas". Es la diferencia entre aparecer como un renglon azul
        y aparecer como una ficha con direccion, telefono y rango de precios, que es la que la gente
        toca.

        Es, ademas, la razon de fondo por la que existe esta ficha publica: el dueño comparte el enlace
        y el que lo busca despues lo encuentra. Sin datos estructurados, ese segundo camino se pierde.

        Las claves se arman condicionalmente para no declarar campos vacios: decir `image: ""` o
        `latitude: null` es peor que no decirlo, porque le enseña a Google que la ficha dice cosas que
        no son ciertas.
      */}
      <script
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "SportsActivityLocation",
            name: cancha.name,
            url: `${siteUrl}/v/${cancha.slug}`,
            ...(portada ? { image: portada } : {}),
            address: {
              "@type": "PostalAddress",
              ...(cancha.address ? { streetAddress: cancha.address } : {}),
              addressLocality: cancha.neighborhood,
              addressCountry: "AR"
            },
            ...(tieneUbicacion
              ? {
                  geo: {
                    "@type": "GeoCoordinates",
                    latitude: cancha.latitude,
                    longitude: cancha.longitude
                  }
                }
              : {}),
            ...(resumenPrecio ? { priceRange: resumenPrecio } : {}),
            ...(cancha.open_hours ? { openingHours: cancha.open_hours } : {}),
            ...(formatos.length
              ? {
                  amenityFeature: formatos.map((formato) => ({
                    "@type": "LocationFeatureSpecification",
                    name: formato,
                    value: true
                  }))
                }
              : {})
          })
        }}
        type="application/ld+json"
      />
    </main>
  );
}
