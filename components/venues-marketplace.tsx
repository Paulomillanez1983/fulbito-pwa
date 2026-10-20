"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, ExternalLink, MapPinned, X } from "lucide-react";
import type { ArenaVenue } from "@/lib/types";
import { venueSurfaceSummary } from "@/lib/venue-options";
import { amenityLabels } from "@/lib/venue-amenities";
import { VenueCarousel } from "@/components/venue-carousel";
import { VenuePriceBoard } from "@/components/venue-price-board";
import { VenueAvailability } from "@/components/venue-availability";
import {
  venueAddressLine,
  venueGallery,
  venueHeroImage,
  venueIsPro,
  venueLogoImage,
  venueMapsUrl,
  venueModePriceItems,
  venuePhoneLabel,
  venuePriceSummary,
  venueBookingWhatsappUrl,
  venueWhatsappUrl
} from "@/lib/venues/public-venue";

/**
 * `distancia` llega ya formateada ("2,4 km") o en null cuando la cancha no tiene coordenadas.
 *
 * Se muestra al lado de la direccion porque es el dato que mas se usa para elegir entre dos canchas
 * parecidas: si las dos cuestan lo mismo y las dos son de futbol 5, gana la que queda mas cerca. Sin
 * distancia, "cerca" no significa nada. Y cuando no se sabe, NO se pone un guion ni un "0 km": no se
 * muestra, que es distinto de mostrar un dato falso.
 */
export function VenueRow({
  venue,
  distancia,
  esDueno = false,
  onOpen
}: {
  venue: ArenaVenue;
  distancia?: string | null;
  /** El dueno ve el mismo panel de horarios, pero editable. */
  esDueno?: boolean;
  onOpen: () => void;
}) {
  const pro = venueIsPro(venue);
  const modePrices = venueModePriceItems(venue).slice(0, 3);
  /* Acceso directo desde la LISTA: el que recorre el directorio ya vio el precio y la foto;
     hacerlo entrar a la ficha para escribirle a la cancha es un paso que sobra. */
  const whatsappDirecto = venueBookingWhatsappUrl(venue);
  /* El WhatsApp de la tarjeta solo se habilita con un horario elegido: abrirlo antes es mandar
     al jugador a un chat sin saber que quiere. */
  const [turnoElegido, setTurnoElegido] = useState<{ dia: string; hora: number } | null>(null);
  /*
    LAS FOTOS DE LA CANCHA PASAN SOLAS (19/10/2026).

    Con el marco grande, una sola foto fija desaprovecha todo lo que el dueño subio: la mayoria
    carga 3 o 4. Ahora la tarjeta las recorre cada 4,2 s, con un contador "2/4" para que se sepa
    que hay mas y no parezca que la imagen "salto" sola.

    Tres frenos, porque un carrusel que no se detiene es peor que uno fijo:
      - solo avanza si la tarjeta esta al menos medio visible (IntersectionObserver);
      - no avanza con la pestana en segundo plano;
      - no avanza nunca si el sistema pide menos movimiento (prefers-reduced-motion).

    El ORDEN cambio: antes la tarjeta abria con el LOGO, que suele ser un escudo cuadrado y de baja
    resolucion estirado a 16:10. Ahora abre con la foto de portada y el logo queda de ultimo recurso.
  */
  const servicios = amenityLabels(venue.amenities);
  const [serviciosAbiertos, setServiciosAbiertos] = useState(false);
  const fotos = useMemo(() => {
    const lista = [
      venueHeroImage(venue),
      ...venueGallery(venue),
      venue.card_url ?? null,
      venue.cover_url ?? null,
      venueLogoImage(venue)
    ].filter((url): url is string => Boolean(url));
    return Array.from(new Set(lista));
  }, [venue]);

  // Depender del contenido y no del array evita que el temporizador se reinicie en cada render.
  const claveFotos = fotos.join("|");
  // Tope de 3: con 5 o 6 fotos por cancha, el ciclo se vuelve largo y el contador
  // ("1/6") intimida mas de lo que invita. Tres es lo que se alcanza a ver antes
  // de que la persona decida. El resto queda en la ficha.
  const listaFotos = useMemo(
    () => claveFotos.split("|").filter(Boolean).slice(0, 3),
    [claveFotos]
  );
  const [fotoActual, setFotoActual] = useState(0);
  // Guarda la foto que se esta yendo para poder cruzarla con la que entra.
  const [fotoAnterior, setFotoAnterior] = useState<number | null>(null);
  const [enPantalla, setEnPantalla] = useState(false);
  const fotoRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = fotoRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observador = new IntersectionObserver(
      (entradas) => setEnPantalla(entradas.some((entrada) => entrada.isIntersecting)),
      { threshold: 0.5 }
    );
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  useEffect(() => {
    if (!enPantalla || listaFotos.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const id = window.setTimeout(() => {
      if (document.hidden) return;
      const siguiente = (fotoActual + 1) % listaFotos.length;
      // Precarga: sin esto el <img> queda en blanco el tiempo que tarda en bajar.
      const precarga = new Image();
      precarga.src = listaFotos[siguiente];
      setFotoAnterior(fotoActual);
      setFotoActual(siguiente);
    }, 4200);

    return () => window.clearTimeout(id);
  }, [enPantalla, fotoActual, listaFotos]);

  // La capa que sale se desmonta cuando termina el cruce.
  useEffect(() => {
    if (fotoAnterior === null) return;
    const id = window.setTimeout(() => setFotoAnterior(null), 820);
    return () => window.clearTimeout(id);
  }, [fotoAnterior]);

  const imagenTarjeta = listaFotos[fotoActual] ?? "";

  return (
    /* La tarjeta es un div con rol de boton, no un <button>: asi el enlace de WhatsApp puede vivir
       ADENTRO de la foto. Un <a> dentro de un <button> es HTML invalido y el toque abriria la ficha
       en vez de WhatsApp. El teclado sigue funcionando por el onKeyDown. */
    <div
      className={`venue-row venue-row--button ${pro ? "venue-row--pro" : "venue-row--free"}`}
      onClick={(event) => {
        /* Si el toque nacio en un enlace (WhatsApp), la tarjeta no se abre. */
        if ((event.target as HTMLElement).closest("a")) return;
        onOpen();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      role="button"
      tabIndex={0}
    >
      {/*
        ACA HABIA UN `venue-row__ghost`: la foto de la cancha otra vez, estirada sobre TODA la tarjeta, al
        10% de opacidad y con un degradado que la dejaba aparecer desde el medio hacia la derecha.
        Se midio en el telefono: 367x132 px sobre una tarjeta de 368x133, o sea la tarjeta entera, por
        detras de los chips de formato. El efecto no era "textura": era la foto encimada al "7 vs 7", y
        era lo primero que se veia mal. La foto ya esta en su bloque, a la izquierda, entera y nítida.
        Repetirla detras del texto no agrega informacion: agrega ruido sobre el dato que se viene a leer.
      */}
      {/*
        LA FOTO VA ENTERA, Y EL FONDO TAMBIEN.

        Antes habia un solo <img> con `object-fit: cover` en un cuadrado de 92px. Con una foto
        apaisada eso recorta los costados, y si la imagen trae texto propio (una placa, un cartel,
        el nombre del complejo) el recorte le come justo lo que dice.

        Ahora son dos capas de la MISMA imagen, asi que el navegador la pide una sola vez:
          1. el fondo, estirado y desenfocado, que rellena el marco sin dejar barras vacias;
          2. la foto, con `object-fit: contain`, que entra completa y sin perder nada.
        Es el mismo recurso que usa un reproductor de video cuando la relacion de aspecto no
        coincide: no se recorta el contenido, se lo acompaña con su propio color.
      */}
      <span className="venue-row__photo" ref={fotoRef}>
        {imagenTarjeta ? (
          <>
            <img alt="" aria-hidden="true" className="venue-row__photo-fondo" src={imagenTarjeta} />

            {/*
              Cruce de dos capas. La que sale queda debajo y se desvanece mientras la que entra
              aparece con un zoom apenas perceptible (de 1,04 a 1). Un solo <img> que cambia de
              `src` da un corte seco; dos capas dan la sensacion de que la foto "respira".
            */}
            {fotoAnterior !== null && listaFotos[fotoAnterior] ? (
              <img
                alt=""
                aria-hidden="true"
                className="venue-row__photo-foto venue-row__photo-foto--sale"
                src={listaFotos[fotoAnterior]}
              />
            ) : null}

            <img
              alt=""
              className="venue-row__photo-foto venue-row__photo-foto--entra"
              decoding="async"
              key={imagenTarjeta}
              loading="lazy"
              src={imagenTarjeta}
            />
            {listaFotos.length > 1 ? (
              <span className="venue-row__fotos">
                {fotoActual + 1}/{listaFotos.length}
              </span>
            ) : null}

            {/*
              El sello del tercer tiempo va SOBRE LA FOTO, no en los chips de abajo.
              Es el dato que decide la eleccion despues del precio: si hay parrilla y hay quien
              la prenda, el grupo cierra ahi. Abajo competia con WhatsApp y el contador de fotos;
              arriba, sobre la cancha, se lee antes que todo lo demas.
            */}
            {venue.amenities?.some((clave) => clave === "tercer_tiempo" || clave === "asador") ? (
              <span className="venue-row__tercer-tiempo">
                <span aria-hidden="true" className="venue-row__tercer-tiempo__icono">🍖</span>
                Tercer tiempo
              </span>
            ) : null}
          </>
        ) : <MapPinned size={18} />}

      </span>
      <div className="venue-row__main">
        {/*
          "CANCHA PARTNER" SE FUE (19/10/2026).

          Era un sello dorado arriba del nombre que no decia nada util para quien busca: no es un
          formato, no es un precio, no es una ubicacion. Es una etiqueta interna del negocio puesta
          en el lugar mas visible de la tarjeta.

          En su lugar va el barrio, que es el dato que la persona usa para decidir si le queda cerca,
          y en verde deportivo en vez de dorado. El estado de la cancha (verificada) ya lo dice la
          ficha; repetirlo aca era otra etiqueta de sistema.
        */}
        {venue.neighborhood ? <span className="venue-row__zona">{venue.neighborhood}</span> : null}
        <strong>{venue.name}</strong>
        <span>
          {venueAddressLine(venue)}
          {distancia ? <em className="venue-row__distancia">{distancia}</em> : null}
        </span>
        <div className="venue-row__chips">
          {/* SOLO EL FORMATO. El precio ya esta, grande, en la linea de abajo.
              Antes las fichas repetian "7 vs 7 $ 50.000" y abajo volvia a decir lo mismo: el mismo dato
              dos veces en la misma tarjeta, que es la forma mas rapida de que la tarjeta se vea
              desordenada sin que se sepa por que. Aca los chips dicen QUE formatos hay; el numero, una
              sola vez. */}
          {modePrices.map((item) => <i key={item.mode}>{item.label}</i>)}
          {/* Los servicios van en chico: son el motivo por el que alguien elige una cancha
              y no la de al lado. Maximo dos, porque tres o cuatro convierten la fila en ruido. */}
          {(serviciosAbiertos ? servicios : servicios.slice(0, 2)).map((servicio) => (
            <i className="is-servicio" key={servicio}>{servicio}</i>
          ))}
          {/* Mas de dos servicios no entran sin romper la fila: se muestra "+N" y se despliegan.
              Tocar el "+" no abre la ficha porque cortamos la propagacion del click. */}
          {servicios.length > 2 && !serviciosAbiertos ? (
            <span
              className="venue-row__mas"
              onClick={(event) => {
                event.stopPropagation();
                setServiciosAbiertos(true);
              }}
            >
              +{servicios.length - 2}
            </span>
          ) : null}

          {/* El contador tiene que decir lo mismo que el carrusel: antes decia "2 fotos"
              (solo galeria) mientras arriba se veian 5. Un numero que no coincide con lo
              que se cuenta al lado es peor que no ponerlo. */}
          {listaFotos.length > 1 ? (
            <i>{listaFotos.length} fotos</i>
          ) : null}
        </div>
      </div>
      {/* La linea corrida de precios se reemplazo por la pizarra: una fila por formato, importe
          alineado a la derecha y la duracion real del turno. Ver components/venue-price-board.tsx. */}
      <VenuePriceBoard venue={venue} compacto />
      {/* Fuera de la foto y con nombre: un circulo sobre la imagen se toca mal y abre la ficha
          en vez de WhatsApp. Aca el area es de 46 px de alto y dice para que sirve. */}
      {whatsappDirecto && turnoElegido ? (
        <a
          aria-label={`Escribir por WhatsApp a ${venue.name} por el turno de las ${turnoElegido.hora}:00`}
          className="venue-row__wa"
          href={`https://wa.me/${(venue.phone ?? "").replace(/\D/g, "")}?text=${encodeURIComponent(
            `Hola, quiero reservar el turno del ${new Date(`${turnoElegido.dia}T12:00:00`).toLocaleDateString("es-AR", {
              weekday: "long",
              day: "numeric",
              month: "long"
            })} a las ${String(turnoElegido.hora).padStart(2, "0")}:00 en ${venue.name} (Fulbito Arena).`
          )}`}
          onClick={(event) => event.stopPropagation()}
          rel="noreferrer"
          target="_blank"
        >
          <WhatsAppGlifo />
          WhatsApp · {String(turnoElegido.hora).padStart(2, "0")}:00
        </a>
      ) : (
        <span className="venue-row__wa is-disabled">
          <WhatsAppGlifo />
          Elegí un horario para escribir
        </span>
      )}
      <VenueAvailability
        isOwner={esDueno}
        onSeleccion={setTurnoElegido}
        phone={venue.phone}
        venueId={venue.id}
        venueName={venue.name}
      />
      <ChevronRight size={17} />
    </div>
  );
}

/* El glifo de WhatsApp va dibujado y no como emoji: en Android el emoji cambia de forma segun
   la version del sistema y el boton dejaria de parecer un boton. */
function WhatsAppGlifo() {
  return (
    <svg aria-hidden="true" fill="currentColor" height="22" viewBox="0 0 24 24" width="22">
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.46 1.32 4.96L2 22l5.25-1.38a9.87 9.87 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.13h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.11.82.83-3.04-.2-.31a8.19 8.19 0 0 1-1.26-4.36c0-4.54 3.7-8.23 8.24-8.23 2.2 0 4.26.86 5.82 2.41a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.21-8.23 8.21Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.8-.23-.08-.39-.12-.56.12-.16.25-.64.8-.79.97-.14.16-.29.18-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.14.16-.25.25-.41.08-.16.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.83-.2-.48-.4-.42-.56-.42h-.48c-.16 0-.43.06-.66.31-.23.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.56.12.16 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.47-.07 1.47-.6 1.68-1.18.21-.58.21-1.08.14-1.18-.06-.11-.22-.17-.47-.29Z" />
    </svg>
  );
}

export function VenueSpotlight({ venue }: { venue?: ArenaVenue }) {
  if (!venue) return null;
  /* En la tarjeta el boton ya dice Reservar, asi que el mensaje tambien lo dice: la cancha
     recibe "quiero reservar" y no una consulta generica. */
  const whatsappUrl = venueBookingWhatsappUrl(venue);
  const gallery = venueGallery(venue);
  const heroImage = venueHeroImage(venue);
  const mapsUrl = venueMapsUrl(venue);
  const pro = venueIsPro(venue);
  const modePrices = venueModePriceItems(venue);
  const servicios = amenityLabels(venue.amenities);
  return (
    <section className={`venue-spotlight ${gallery.length ? "venue-spotlight--with-gallery" : ""} ${pro ? "venue-spotlight--pro" : "venue-spotlight--free"}`} id="venue-spotlight">
      {heroImage ? <img alt="" className="venue-spotlight__backdrop" src={heroImage} /> : null}
      {/* La foto ya no es un cartel: se arrastra, se tocan las miniaturas y el contador dice
          cuantas hay. Antes la galeria estaba ahi pero no respondia a nada. */}
      {gallery.length ? (
        <VenueCarousel
          action={
            whatsappUrl ? (
              <a
                aria-label={`Escribir por WhatsApp a ${venue.name}`}
                className="venue-whatsapp-fab"
                href={whatsappUrl}
                rel="noreferrer"
                target="_blank"
              >
                <WhatsAppGlifo />
              </a>
            ) : null
          }
          alt={`Fotos de ${venue.name}`}
          className="venue-spotlight__carrusel"
          overlay={<span className="venue-spotlight__sello">{pro ? "Cancha destacada" : "Sede registrada"}</span>}
          photos={gallery}
          showArrows
          showDots={false}
          showThumbs
        />
      ) : (
        <div className="venue-spotlight__hero">
          <MapPinned size={34} />
          <span className="venue-spotlight__sello">{pro ? "Cancha destacada" : "Sede registrada"}</span>
        </div>
      )}
      <div className="venue-spotlight__body">
        <span>{venue.status === "verified" ? "Cancha verificada" : pro ? "Cancha PRO" : "Cancha gratis"}</span>
        <h2>{venue.name}</h2>
        <p>{venueAddressLine(venue)}</p>
        <div className="venue-spotlight__details">
          <small>{venueSurfaceSummary(venue.field_modes, venue.surface)}</small>
          <small>{venue.open_hours ?? "Horario a cargar"}</small>
          <small>{venuePhoneLabel(venue)}</small>
        </div>
        {/* Los servicios explican la eleccion tanto como el precio: en el spotlight van
            siempre completos, porque aca el usuario ya decidio mirar esta cancha. */}
        {servicios.length ? (
          <div className="venue-spotlight__servicios">
            {servicios.map((servicio) => (
              <span key={servicio}>{servicio}</span>
            ))}
          </div>
        ) : null}
        <div className="venue-spotlight__prices">
          {modePrices.map((item) => (
            <span key={item.mode}>
              <b>{item.label}</b>
              <small>{item.price}</small>
            </span>
          ))}
        </div>
      </div>
      <div className="venue-spotlight__cta">
        <strong>{venuePriceSummary(venue)}<small>{venue.price_per_hour ? "por hora" : "precio"}</small></strong>
        <div>
          {whatsappUrl ? <a className="venue-contact-link" href={whatsappUrl} rel="noreferrer" target="_blank">Reservar turno</a> : null}
          {mapsUrl ? <a className="venue-map-link" href={mapsUrl} rel="noreferrer" target="_blank">Abrir en Maps <ExternalLink size={14} /></a> : null}
          {/* La ficha publica es la herramienta de trabajo del dueño: es el enlace que comparte con
              sus clientes, y es lo que hace que la cancha traiga equipos sola. Va con el nombre del
              resultado, no con el de la accion interna, para que se entienda que eso se comparte. */}
          {venue.slug ? <Link className="venue-map-link" href={`/v/${venue.slug}`}>Ficha pública</Link> : null}
        </div>
      </div>
    </section>
  );
}

export function VenueMapPreview({
  onClose,
  onOpen,
  venue
}: {
  onClose: () => void;
  onOpen: () => void;
  venue: ArenaVenue;
}) {
  const gallery = venueGallery(venue);
  const heroImage = venueHeroImage(venue);
  const logoImage = venueLogoImage(venue);
  const whatsappUrl = venueWhatsappUrl(venue.phone);
  const mapsUrl = venueMapsUrl(venue);
  const modePrices = venueModePriceItems(venue).slice(0, 3);
  const heroPhotos = gallery.length ? gallery.slice(0, 3) : heroImage ? [heroImage] : [];

  return (
    <section className="venue-map-popover" aria-live="polite">
      {heroImage ? <img alt="" className="venue-map-popover__backdrop" src={heroImage} /> : null}
      <button className="venue-map-popover__close" onClick={onClose} type="button" aria-label="Cerrar vista previa">
        <X size={16} />
      </button>
      <div className="venue-map-popover__media" aria-label={`Vista previa de ${venue.name}`}>
        {heroPhotos.length ? (
          <div className="venue-map-popover__photos">
            {heroPhotos.map((photo, index) => <img alt="" key={`${photo}-${index}`} src={photo} />)}
          </div>
        ) : (
          <div className="venue-map-popover__field">
            <MapPinned size={34} />
          </div>
        )}
        <span className="venue-map-popover__crest">
          {logoImage ? <img alt="" src={logoImage} /> : venue.name.slice(0, 2).toUpperCase()}
        </span>
      </div>
      <div className="venue-map-popover__body">
        <span>{venueIsPro(venue) ? "Cancha PRO cercana" : "Sede cercana"}</span>
        <strong>{venue.name}</strong>
        <small>{venueAddressLine(venue)}</small>
        <div className="venue-map-popover__chips">
          {modePrices.map((item) => <b key={item.mode}>{item.label} <i>{item.price}</i></b>)}
        </div>
      </div>
      <div className="venue-map-popover__actions">
        {whatsappUrl ? <a href={whatsappUrl} rel="noreferrer" target="_blank">Consultar</a> : null}
        {mapsUrl ? <a href={mapsUrl} rel="noreferrer" target="_blank">Maps <ExternalLink size={13} /></a> : null}
        {/* "Ver ficha" y "Ficha pública" son cosas distintas y las dos hacen falta: la primera abre
            la vista dentro de la app, y la segunda es la PAGINA PUBLICA, la que se puede pegar en un
            grupo de WhatsApp y la abre alguien que no tiene cuenta. Sin este enlace la ficha publica
            existiria y nadie podria alcanzarla. */}
        {venue.slug ? <Link href={`/v/${venue.slug}`}>Ficha pública</Link> : null}
        <button onClick={onOpen} type="button">Ver ficha</button>
      </div>
    </section>
  );
}
