import type { Metadata } from "next";
import type { ReactNode } from "react";

/*
 * El layout de las invitaciones de club (`/c/<codigo>`), por el mismo motivo que el del panel del
 * club: cargar los estilos. En Next los estilos globales se cargan en un LAYOUT, y la hoja de la app
 * no llega sola a una ruta nueva —ya paso dos veces en este proyecto, y la pantalla sale sin un solo
 * estilo—.
 *
 * `club-ui.css` esta en `app/` justamente para que las tres pantallas del club y la federacion
 * compartan una sola hoja en vez de tres casi iguales.
 */
import "../globals.css";
import "../ui-modern.css";
import "../club-ui.css";

export const metadata: Metadata = {
  /* El titulo real lo arma cada codigo en su `generateMetadata`, con el nombre del club. */
  title: "Invitacion",
  robots: { index: false, follow: false }
};

export default function ClubInviteLayout({ children }: { children: ReactNode }) {
  return children;
}
