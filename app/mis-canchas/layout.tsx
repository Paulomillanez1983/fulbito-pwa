import "../globals.css";
import "../ui-modern.css";
/* La hoja de canchas, DESPUES de globals. Este panel es la cara del dueño de la cancha: tiene que
   hablar el mismo idioma visual que el directorio y la ficha, y no parecer otro producto. Ademas es
   donde vive el estilo del pin, que es parte de ese idioma. */
import "../venue-ui.css";
import type { ReactNode } from "react";

export default function MyVenuesLayout({ children }: { children: ReactNode }) {
  return children;
}
