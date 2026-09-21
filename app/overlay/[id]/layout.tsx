import type { ReactNode } from "react";
import "./overlay.css";

/**
 * La grafica de transmision no comparte el armazon de la app: es una capa transparente que OBS pone
 * arriba del video. Por eso este layout solo carga su propia hoja de estilos (nada de globals.css: la
 * pantalla tiene que ser liviana) y devuelve el contenido tal cual, sin envoltorios visibles.
 */
export default function OverlayLayout({ children }: { children: ReactNode }) {
  return children;
}
