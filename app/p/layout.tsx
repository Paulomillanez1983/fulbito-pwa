import "../globals.css";
import "../ui-modern.css";
import type { ReactNode } from "react";

/**
 * La hoja de estilos completa para la ficha publica del profe.
 *
 * POR QUE EXISTE ESTE ARCHIVO, que parece de mas. El proyecto usa DOS hojas a proposito: el layout
 * raiz (`app/layout.tsx`) carga solo `critical.css`, que es el minimo para que la portada no
 * parpadee; el diseno completo vive en `globals.css`, y cada rama que lo necesita lo importa en su
 * propio layout. Asi lo hacen `/app`, `/t/[slug]`, `/f/[code]` y `/i/[code]`.
 *
 * La ficha del profe nacio sin este archivo, y el resultado no fue "un poco menos linda": sin
 * globals.css la foto se dibujaba en su tamano real —una pared de imagen—, las disciplinas salian
 * con vineta de lista y los botones eran texto azul subrayado. Se veia rota, en el preview y en el
 * telefono. Costó verlo porque el HTML traia todo el contenido correcto: faltaba el estilo, no los
 * datos.
 *
 * Se arregla aca y no metiendo globals.css en el layout raiz porque ese layout lo carga TODA la
 * app: cambiarlo es tocar todas las pantallas para arreglar una. Este archivo solo afecta a /p/*.
 */
export default function ProfessorPublicLayout({ children }: { children: ReactNode }) {
  return children;
}
