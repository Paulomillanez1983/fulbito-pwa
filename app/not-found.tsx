import Link from "next/link";
import estilos from "./estado.module.css";

/**
 * 404 CON SALIDA (20/10/2026).
 *
 * Antes no existia `not-found.tsx`: una direccion que no existe devolvia la pantalla por defecto,
 * en ingles ("This page could not be found"), sin la marca y —lo que importa— sin ninguna salida.
 * El que llegaba ahi por un link viejo de WhatsApp se quedaba mirando un cartel y cerraba.
 *
 * Las dos salidas son las dos cosas que alguien puede querer hacer despues de un link roto:
 * buscar una cancha o volver al inicio.
 */
export default function NoEncontrada() {
  return (
    <main className={estilos.pantalla}>
      <div className={estilos.tarjeta}>
        <span aria-hidden="true" className={estilos.icono}>
          ⚽
        </span>
        <p className={estilos.etiqueta}>Error 404</p>
        <h1 className={estilos.titulo}>Esta página no existe</h1>
        <p className={estilos.texto}>
          Puede que el enlace esté viejo o que la cancha ya no esté publicada. Probá desde el inicio.
        </p>
        <div className={estilos.acciones}>
          <Link className={estilos.primario} href="/">
            Ir al inicio
          </Link>
          <Link className={estilos.secundario} href="/app?start=venues">
            Buscar una cancha
          </Link>
        </div>
      </div>
    </main>
  );
}
