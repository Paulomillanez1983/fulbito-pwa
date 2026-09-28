"use client";

import { ChevronRight, LocateFixed, MapPinned, Store } from "lucide-react";

type VenuesMenuHubProps = {
  nearbyCount: number;
  ownedVenueCount: number;
  totalVenueCount: number;
  onFindVenue: () => void;
  onManageVenues: () => void;
  onRegisterVenue: () => void;
};

/**
 * LAS TRES COSAS QUE SE PUEDEN HACER CON CANCHAS, EN TRES FILAS.
 *
 * QUE ESTABA MAL
 *
 * Esto era un menu dentro de otro menu. Tenia su propio encabezado ("Que queres hacer?"), tres tarjetas
 * grandes con borde, una lista de pasos ("1 Datos / 2 Ubicacion / 3 Contacto") que repetia los pasos que
 * el panel de alta ya muestra completos, y una fila de metricas ("3 sedes cargadas", "3 Canchas PRO",
 * "Zona activa") que repetia las que la consola de abajo ya dice.
 *
 * O sea: la misma informacion tres veces, cada vez dentro de su propia caja, y todo eso ocupaba mas alto
 * que las tres canchas juntas. El que entraba a buscar donde jugar tenia que atravesarlo; el dueño, que
 * es el unico a quien le sirve, lo encontraba igual despues de tres pantallas de scroll.
 *
 * QUE HACE AHORA
 *
 * Tres filas: icono, que se puede hacer, una linea que lo explica, y a la derecha el dato que hace falta
 * para decidir. Sin encabezado propio —la seccion ya tiene uno—, sin pasos duplicados y sin metricas
 * duplicadas. Cada fila se separa con una linea fina en vez de con un marco.
 *
 * LOS PASOS DEL ALTA Y LAS METRICAS NO SE PERDIERON: los pasos estan en el panel de alta, que es donde
 * se usan, y las metricas estan en la consola, que es donde se leen. Estar una sola vez es la
 * diferencia entre informar y repetir.
 */
export function VenuesMenuHub({
  nearbyCount,
  ownedVenueCount,
  totalVenueCount,
  onFindVenue,
  onManageVenues,
  onRegisterVenue
}: VenuesMenuHubProps) {
  const searchable = nearbyCount || totalVenueCount;
  const rows = [
    {
      key: "find",
      icon: <LocateFixed size={18} />,
      title: "Buscar canchas",
      detail: "Mapa, precios y WhatsApp de cada sede.",
      badge: searchable ? `${searchable} sedes` : "Mapa",
      onSelect: onFindVenue
    },
    {
      key: "register",
      icon: <MapPinned size={18} />,
      title: "Registrar sede",
      detail: "Alta guiada, desde tu propia cuenta.",
      badge: "Gratis",
      onSelect: onRegisterVenue
    },
    {
      key: "manage",
      icon: <Store size={18} />,
      title: "Gestionar",
      detail: ownedVenueCount ? "Editar perfil, precios y Maps." : "Para dueños de cancha.",
      badge: ownedVenueCount ? `${ownedVenueCount} cargadas` : "Requiere login",
      onSelect: onManageVenues
    }
  ];

  return (
    <section className="venues-menu-hub" aria-label="Acciones sobre canchas">
      {rows.map((row) => (
        <button className={`venues-menu-row venues-menu-row--${row.key}`} key={row.key} onClick={row.onSelect} type="button">
          <span className="venues-menu-row__icon">{row.icon}</span>
          <span className="venues-menu-row__text">
            <strong>{row.title}</strong>
            <small>{row.detail}</small>
          </span>
          <b>{row.badge}</b>
          <ChevronRight size={17} />
        </button>
      ))}
    </section>
  );
}
