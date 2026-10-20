import Link from "next/link";
import type { ArenaVenue } from "@/lib/types";
import { venueAddressLine, venueHeroImage, venueImageSet, venueModePriceItems } from "@/lib/venues/public-venue";
import { VenuePriceBoard } from "@/components/venue-price-board";
import estilos from "@/app/canchas/canchas.module.css";

/**
 * LA TARJETA DEL DIRECTORIO PUBLICO (20/10/2026).
 *
 * Es la version que ve alguien que llega desde un buscador, sin sesion y sin app instalada. Por eso
 * no tiene botones de la aplicacion: es un enlace entero a la ficha, con lo que hace falta para
 * decidir —donde queda, que formatos tiene y cuanto sale cada turno—.
 *
 * Se dibuja en el servidor: no manda JavaScript al navegador.
 */
export function CanchaCardPublica({ cancha }: { cancha: ArenaVenue }) {
  /* `cover_url` puede estar vacio aunque la cancha tenga fotos: `venueHeroImage` resuelve la cadena
  completa (portada, hero, galeria, logo), que es la misma que usa la ficha. */
  const foto = venueImageSet(venueHeroImage(cancha), 800);
  const formatos = venueModePriceItems(cancha);

  return (
    <li>
      <Link className={estilos.tarjeta} href={`/v/${cancha.slug}`}>
        <div className={estilos.foto}>
          {foto ? (
            <img
              alt={`${cancha.name}, cancha de fútbol en ${cancha.neighborhood}`}
              decoding="async"
              height={800}
              loading="lazy"
              sizes="(max-width: 760px) 100vw, 460px"
              src={foto.src}
              srcSet={foto.srcSet}
              width={1280}
            />
          ) : (
            <span aria-hidden="true" className={estilos.foto__sin}>
              ⚽
            </span>
          )}
        </div>
        <div className={estilos.cuerpo}>
          <span className={estilos.zona}>{cancha.neighborhood}</span>
          <h3 className={estilos.nombre}>{cancha.name}</h3>
          <p className={estilos.direccion}>{venueAddressLine(cancha)}</p>
          {formatos.length ? (
            <div className={estilos.formatos}>
              {formatos.map((formato) => (
                <span key={formato.mode}>{formato.label}</span>
              ))}
            </div>
          ) : null}
          <div className={estilos.precios}>
            <VenuePriceBoard venue={cancha} compacto />
          </div>
        </div>
      </Link>
    </li>
  );
}
