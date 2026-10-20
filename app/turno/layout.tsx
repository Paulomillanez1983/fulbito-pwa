import type { ReactNode } from "react";
import "./entrada.css";

/* La entrada vive fuera del shell de la app: se abre desde WhatsApp, sin sesion, y tiene que
   cargar liviano. Por eso su hoja es propia y no la global. */
export default function EntradaLayout({ children }: { children: ReactNode }) {
  return children;
}
