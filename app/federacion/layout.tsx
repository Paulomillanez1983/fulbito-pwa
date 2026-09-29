import type { Metadata } from "next";
import type { ReactNode } from "react";

/*
 * El layout de la federacion, por el mismo motivo que el del club: cargar los estilos.
 * Las tres hojas son las mismas porque la pantalla habla el mismo idioma visual —los clubes afiliados
 * se leen con las mismas tarjetas que las categorias del club— y `club-ui.css` esta en `app/` para
 * que las dos pantallas compartan una sola hoja en vez de dos casi iguales.
 */
import "../globals.css";
import "../ui-modern.css";
import "../club-ui.css";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  title: "Mi federacion"
};

export default function FederacionLayout({ children }: { children: ReactNode }) {
  return children;
}
