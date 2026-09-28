import "../globals.css";
import "../ui-modern.css";
import "./eliminar-cuenta.css";
import type { ReactNode } from "react";

/**
 * El layout de Eliminar cuenta: existe por la misma razon que el de Opiniones.
 *
 * En Next los estilos globales se cargan en un layout, no en la pagina, y `globals.css` vive en
 * las secciones /app y /admin. Esta pantalla es publica: si no trae las hojas ella misma, sale
 * desplegada sin un solo estilo. Ya paso con Contacto y con Opiniones.
 */
export default function DeleteAccountLayout({ children }: { children: ReactNode }) {
  return children;
}
