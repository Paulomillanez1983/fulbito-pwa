"use client";

import { useEffect } from "react";

/**
 * CALIENTA LA PLACA DE VISTA PREVIA DE ESTA MISMA PAGINA.
 *
 * POR QUE EXISTE, CON LAS MEDICIONES DEL 2026-10-05. Pedir la placa como la pide WhatsApp, contra
 * produccion y con cronometro:
 *
 *   copia ya en el CDN .............. 0,21 s   <- esto es instantaneo
 *   funcion despierta, sin copia .... 0,80 s
 *   funcion dormida ................. 2,10 a 3,48 s
 *
 * Y de donde sale ese ultimo numero: el PRIMER dibujo de cada proceso tarda 1.550 ms y el segundo
 * 192 ms —no es el dibujo, que es el mismo: es la preparacion de la tipografia de marca, que se paga
 * una vez por proceso—. Con poco trafico, casi todo pedido de WhatsApp es el primer pedido de su
 * proceso. Encima, CADA PUBLICACION VACIA LA COPIA DEL CDN (medido: una placa pedida a las 16:42
 * volvio a dar MISS a las 16:56, despues de dos publicaciones).
 *
 * LA SALIDA NO ES ADIVINAR CUANDO ALGUIEN VA A COMPARTIR: ES QUE LA COPIA YA ESTE.
 *
 * Y aca esta lo que vuelve esto simple: **la ficha ya dice su propia direccion de placa en su propio
 * HTML** (la etiqueta `og:image`, con el sufijo que le pone Next). Asi que la pagina no necesita
 * saber de que equipo es, ni armar ninguna direccion, ni que nadie le pase la lista: LEE LA SUYA y
 * la pide. Funciona igual para cualquier equipo nuevo, sin deploy y sin tocar codigo — que es
 * justamente lo que hace falta cuando cada equipo tiene su propia ficha.
 *
 * POR QUE NO SE DECLARA LA DIRECCION A MANO NI SE LE PONE UN NUMERO DE VERSION: porque eso seria
 * reemplazar la direccion que genera Next por una nuestra, y la de Next cambia sola cuando cambia el
 * dibujo de la placa. Una direccion fija obligaria a acordarse de subir un numero a mano en cada
 * cambio de diseno, y el dia que alguien se olvide las vistas previas ya compartidas seguirian
 * mostrando el dibujo viejo sin que nada falle. Leer la direccion publicada no tiene ese problema.
 *
 * POR QUE EN LAS FICHAS PUBLICAS Y NO EN TODA LA APP: porque las pantallas de la app no tienen
 * `og:image` propio (comparten el de la portada), asi que ahi no habria nada que calentar. Y porque
 * meterlo en el layout raiz lo meteria TAMBIEN en la pantalla de transmision en vivo, que es el area
 * protegida del proyecto: ahi no se agrega nada.
 *
 * POR QUE EL BOTON DE COMPARTIR NO ALCANZA. Estaba la idea de calentar al tocar "Compartir", y no
 * sirve: la vista previa de WhatsApp se arma cuando el enlace entra en WhatsApp, o sea inmediatamente
 * despues del toque. Para entonces ya es tarde. La pagina se visita SIEMPRE unos segundos antes de
 * compartirla —se entra a mirarla, o se entra desde la app— y esos segundos son toda la ventaja.
 */

/**
 * Lo que se espera antes de pedirla.
 *
 * No es para "no molestar" en abstracto: en un celular con mala conexion, pedir 23 KB en el mismo
 * instante en que la pagina esta bajando lo suyo le pelea el ancho de banda a lo que el usuario esta
 * mirando. Medio segundo despues la pagina ya termino, y el que va a compartir todavia tarda varios
 * segundos mas en tocar el boton.
 */
const ESPERA_ANTES_DE_CALENTAR_MS = 500;

export function CalentarVistaPrevia() {
  useEffect(() => {
    /*
      Se leen las dos etiquetas y se descartan las repetidas: en esta app las dos placas son
      direcciones distintas (una para WhatsApp y otra para X, cada una con su propia copia), pero en
      las fichas que no tienen placa propia de X las dos etiquetas apuntan al mismo lado, y pedir dos
      veces lo mismo no calienta nada de mas.
    */
    const direcciones = new Set<string>();
    for (const etiqueta of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) {
      const contenido = document.querySelector(etiqueta)?.getAttribute("content")?.trim();
      if (contenido) direcciones.add(contenido);
    }
    if (!direcciones.size) return;

    let cancelado = false;
    const reloj = window.setTimeout(() => {
      if (cancelado) return;
      for (const direccion of direcciones) {
        /*
          Se pide y se TIRA el resultado: lo unico que importa es que del otro lado quede la copia
          hecha. Si falla, no pasa nada y no se avisa: es una mejora de velocidad, no una funcion que
          el usuario haya pedido. Un cartel de error por esto seria peor que la demora.
        */
        void fetch(direccion, { cache: "no-store" })
          .then((respuesta) => respuesta.arrayBuffer())
          .catch(() => null);
      }
    }, ESPERA_ANTES_DE_CALENTAR_MS);

    return () => {
      cancelado = true;
      window.clearTimeout(reloj);
    };
  }, []);

  return null;
}
