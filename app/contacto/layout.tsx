import type { Metadata } from "next";

// Las dos hojas que necesita esta pantalla, y por las que antes se veia rota:
//   - `globals.css`: los estilos y los botones de toda la app (viven en las secciones /app y
//     /admin, y esta pantalla es publica, asi que los tiene que traer ella).
//   - `contacto.css`: lo propio de esta pantalla.
import "../globals.css";
import "../ui-modern.css";
import "./contacto.css";

export const metadata: Metadata = {
  robots: { index: true, follow: true }
};

/**
 * El layout de Contacto.
 *
 * Existe por una sola razon: cargar los estilos. La pagina se veia sin forma porque la hoja
 * de la app no llegaba a esta ruta, y en Next los estilos globales se cargan en un layout,
 * no en la pagina.
 */
export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return children;
}
