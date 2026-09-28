import type { Metadata } from "next";

// Las dos hojas que necesita esta pantalla, y por las que ya se veia rota:
//   - `globals.css`: los estilos y los botones de toda la app. Viven en las secciones /app y
//     /admin, y esta pantalla es publica, asi que los tiene que traer ella.
//   - `opiniones.css`: lo propio de esta pantalla.
//
// Es el mismo error que tuvo Contacto: la hoja de la app no llega sola a una ruta nueva, porque en
// Next los estilos globales se cargan en un layout y no en la pagina. La pantalla salio desplegada
// sin un solo estilo hasta que se agrego esto.
import "../globals.css";
import "../ui-modern.css";
import "./opiniones.css";

export const metadata: Metadata = {
  robots: { index: true, follow: true }
};

/** El layout de Opiniones: existe por una sola razon, cargar los estilos. */
export default function OpinionesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
