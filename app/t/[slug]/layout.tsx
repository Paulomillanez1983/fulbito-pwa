import "../../globals.css";
import "../../ui-modern.css";
import "./torneo-vivo.css";
import type { ReactNode } from "react";

/**
 * El layout del portal del torneo: existe por la misma razon que los de Opiniones y Eliminar cuenta.
 *
 * En Next los estilos globales se cargan en un layout, no en la pagina. `globals.css` trae lo que
 * comparte todo el sitio; `torneo-vivo.css` trae la capa nueva del portal y se importa DESPUES, que
 * es lo que hace que sus reglas ganen cuando las dos hojas tocan lo mismo.
 */
export default function TournamentPortalLayout({ children }: { children: ReactNode }) {
  return children;
}
