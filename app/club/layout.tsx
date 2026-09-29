import type { Metadata } from "next";
import type { ReactNode } from "react";

/*
 * El layout del panel del club: existe por una sola razon, cargar los estilos.
 *
 * En Next los estilos globales se cargan en un LAYOUT y no en la pagina, y la hoja de la app no llega
 * sola a una ruta nueva. Ya paso dos veces en este proyecto —Contacto y Opiniones salieron
 * desplegadas sin un solo estilo por esto mismo—, asi que la pantalla trae las dos hojas que necesita
 * y la suya propia.
 *
 * `globals.css` trae las reglas y los botones de toda la app (y el `.console-panel` que usa este
 * panel); `ui-modern.css` trae las tarjetas; `club-ui.css` es lo propio de este panel y del selector
 * de categoria, y esta en `app/` porque lo comparten las dos pantallas del club y de la federacion.
 */
import "../globals.css";
import "../ui-modern.css";
import "../club-ui.css";

export const metadata: Metadata = {
  /* Un panel de gestion no se indexa: es de quien tiene la ficha, no del que busca. */
  robots: { index: false, follow: false },
  title: "Mi club"
};

export default function ClubLayout({ children }: { children: ReactNode }) {
  return children;
}
