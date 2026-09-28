import "../globals.css";
import "../ui-modern.css";
/* Despues de globals.css, a proposito: la interfaz de canchas gana por ORDEN de cascada. Ver el
   comentario de arriba de `venue-ui.css` para por que no se usa `@layer` en este proyecto. */
import "../venue-ui.css";
import type { ReactNode } from "react";

/**
 * La hoja de estilos completa para la ficha publica de la cancha.
 *
 * ESTE ARCHIVO DE TRES LINEAS ES LA DIFERENCIA ENTRE UNA FICHA Y UN TEXTO ROTO.
 *
 * El proyecto usa DOS hojas a proposito: el layout raiz (`app/layout.tsx`) carga solo `critical.css`,
 * que es el minimo para que la portada no parpadee; el diseno completo vive en `globals.css`, y cada
 * rama que lo necesita lo importa en su propio layout. Asi lo hacen `/app`, `/p/[slug]`,
 * `/t/[slug]`, `/f/[code]` y `/i/[code]`.
 *
 * La ficha de cancha nacio SIN este archivo, y el resultado se vio en el telefono: la barra de arriba
 * y el boton de compartir salian bien —son elementos simples— y TODO LO DEMAS quedaba en blanco. No
 * era "un poco menos linda": era una pantalla vacia con un encabezado.
 *
 * Y es un error que ya habia pasado: la ficha del profe tambien nacio sin este archivo, y su comentario
 * lo cuenta con estas palabras: *"se veia rota, en el preview y en el telefono. Costo verlo porque el
 * HTML traia todo el contenido correcto: faltaba el estilo, no los datos"*. La leccion estaba escrita
 * en el archivo vecino y no se aplico al crear la ficha nueva. Por eso este comentario nombra el
 * sintoma ademas de la causa: el que agregue la proxima ficha va a buscar "por que se ve vacia", no
 * "por que falta una hoja de estilos".
 *
 * Se importa aca y no en el layout raiz porque ese layout lo carga TODA la app: meterle globals.css es
 * tocar todas las pantallas para arreglar una. Este archivo solo afecta a /v/*.
 */
export default function VenuePublicLayout({ children }: { children: ReactNode }) {
  return children;
}
