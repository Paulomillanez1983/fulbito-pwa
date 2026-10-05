"use client";

import { useEffect, useState } from "react";
import { Check, Link2, Share2 } from "lucide-react";
import { siteUrl } from "@/lib/site";

/**
 * Compartir mi ficha.
 *
 * Es el boton mas importante de la pantalla, aunque no lo parezca: el mapa se llena cuando cada
 * profe comparte su ficha, no cuando nosotros cargamos datos. Cada ficha compartida es una ficha
 * nueva potencial, y el que la recibe entiende en dos segundos de que se trata porque el mensaje
 * ya viene escrito.
 *
 * Por eso intenta primero `navigator.share` (en el celular abre la hoja del sistema, con WhatsApp
 * entre las primeras opciones, que es donde estan todos) y solo cae al portapapeles si el sistema
 * no lo soporta o el navegador de escritorio no tiene esa API. El texto que se comparte no es la
 * URL pelada: es el nombre, para que el que lo recibe sepa a quien esta mirando antes de abrir.
 *
 * ---------------------------------------------------------------------------
 * SE COMPARTE LA DIRECCION DE LA FICHA, NO LA DE LA PANTALLA DONDE ESTA EL BOTON.
 *
 * Esto ya salio mal una vez y hay que entenderlo: el boton vivia solo en la pagina publica, asi que
 * "lo que se comparte es `window.location.href`" era cierto por casualidad. Cuando el boton tambien
 * aparecio adentro de la app, ese mismo `window.location.href` paso a ser `/app?...` — y la vista
 * previa que le llegaba al otro lado no era la ficha con la foto del profe, sino la imagen generica
 * de Fulbito Arena sin cara, sin nombre y sin barrio. El que la recibia no sabia a quien estaban
 * recomendando, y el profe no entendia por que "desaparecio su foto".
 *
 * Por eso la direccion se arma de forma explicita con el slug, y no se lee del navegador. Con `slug`
 * el enlace es el mismo desde cualquier pantalla, y ademas queda sin parametros de sobra (un `?cb=`
 * o un `?tak=` no tienen por que viajar a un grupo de WhatsApp).
 *
 * Se pasa el SLUG y no la URL entera a proposito: el dominio publico ya vive en `lib/site.ts`, y
 * repetirlo en cada llamada es la forma mas facil de que algun dia dos pantallas digan cosas
 * distintas del mismo sitio.
 */
export function ShareProfileButton({
  nombre,
  rol,
  texto = "Compartir",
  slug = null,
  basePath = "/p"
}: {
  nombre: string;
  rol: string;
  texto?: string;
  /** El slug de la ficha publica (`/p/{slug}`). Sin slug se cae a la direccion actual. */
  slug?: string | null;
  /**
   * Donde vive la ficha: `/p` para profes, clubes, escuelas y federaciones, `/v` para canchas.
   *
   * Se pasa explicito y no se adivina por el rol: el dia que exista una tercera ficha, el enlace no
   * puede salir apuntando a la carpeta equivocada sin que nadie lo note. Un enlace compartido que
   * lleva a un 404 es la peor clase de error: no se ve en las pruebas y lo sufre el que lo recibe.
   */
  basePath?: string;
}) {
  const [copiado, setCopiado] = useState(false);
  /*
    EL ICONO NO SE DECIDE DURANTE EL DIBUJADO. No es una cuestion de estilo: era un error pasando en
    produccion.

    Antes el icono se elegia en el mismo dibujado, con `typeof navigator !== "undefined" && typeof
    navigator.share === "function" ? <Share2/> : <Link2/>`. En el SERVIDOR no existe `navigator`, asi
    que salia el icono de enlace; en el CELULAR existe y `navigator.share` es una funcion, asi que el
    primer dibujado del navegador ponia el de compartir. Los dos no coinciden, y React lo trata como
    el peor de los errores de hidratacion: TIRA TODO el HTML que vino del servidor y lo vuelve a
    dibujar en el cliente.

    MEDIDO con Lighthouse contra produccion el 2026-10-05: `Minified React error #418` en la ficha de
    equipo y en la de profe —las dos que usan este boton— y en NINGUNA otra pagina. Se veia en la
    categoria "buenas practicas" como "Browser errors were logged to the console".

    Se averigua DESPUES de montar, entonces: el primer dibujado queda igual en el servidor y en el
    navegador, y el icono se corrige enseguida. El costo es que en el celular el icono cambia una vez,
    apenas hidrata; el beneficio es que React deja de tirar el HTML del servidor.
  */
  const [comparteNativo, setComparteNativo] = useState(false);
  useEffect(() => {
    setComparteNativo(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  async function compartir() {
    const url = slug ? `${siteUrl}${basePath}/${slug}` : typeof window === "undefined" ? "" : window.location.href;
    if (!url) return;
    const texto = `${nombre} · ${rol} en Fulbito Arena`;

    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: texto, text: texto, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2200);
    } catch {
      /*
       * Si el usuario cancela la hoja del sistema, `navigator.share` lanza. Eso NO es un error que
       * haya que contarle: cancelar es una respuesta legitima. Solo se intenta el portapapeles
       * cuando la hoja no existe, que es el caso en el que el usuario igual esperaba algo.
       */
      try {
        await navigator.clipboard.writeText(url);
        setCopiado(true);
        window.setTimeout(() => setCopiado(false), 2200);
      } catch {
        // Sin portapapeles y sin hoja de compartir, el enlace esta en la barra del navegador.
      }
    }
  }

  return (
    <button className="professor-public__compartir" onClick={compartir} type="button">
      {copiado ? <Check size={17} /> : comparteNativo ? <Share2 size={17} /> : <Link2 size={17} />}
      {copiado ? "Enlace copiado" : texto}
    </button>
  );
}
