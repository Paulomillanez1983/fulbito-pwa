"use client";

import Link from "next/link";
import { useEffect } from "react";
import estilos from "./estado.module.css";

/**
 * CUANDO ALGO SE ROMPE, SE VE LA MARCA Y HAY SALIDA (20/10/2026).
 *
 * No existia ningun `error.tsx`. Consecuencia real en produccion: si un componente lanzaba durante
 * el render, el usuario veia la pantalla cruda de Next —fondo blanco, "Application error: a
 * client-side exception has occurred"— y en el telefono eso se lee como "la app se rompio", no como
 * "esta pantalla fallo". Sin boton, la unica salida era cerrar la app.
 *
 * `reset()` vuelve a montar el segmento: sirve para el caso mas comun, que es un fallo de datos
 * momentaneo (una respuesta a medio llegar, una sesion que se refresca). Si vuelve a fallar, queda
 * el link al inicio, que siempre funciona.
 *
 * El `digest` es el identificador que Next le pone al error del lado del servidor. No muestra el
 * mensaje —eso filtraria detalles internos— pero sirve para buscarlo en los logs cuando alguien
 * reporta el problema.
 */
export default function ErrorDePantalla({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Queda en la consola del navegador y en los logs de Vercel: es la unica traza hasta que haya
    // monitoreo. No se muestra al usuario.
    console.error("[fulbito] error de render", error);
  }, [error]);

  return (
    <main className={estilos.pantalla}>
      <div className={estilos.tarjeta}>
        <span aria-hidden="true" className={estilos.icono}>
          🛠️
        </span>
        <p className={estilos.etiqueta}>Algo salió mal</p>
        <h1 className={estilos.titulo}>No pudimos abrir esta pantalla</h1>
        <p className={estilos.texto}>
          No se perdió nada de lo que cargaste. Probá de nuevo; si sigue igual, volvé al inicio.
        </p>
        <div className={estilos.acciones}>
          <button className={estilos.primario} onClick={reset} type="button">
            Reintentar
          </button>
          <Link className={estilos.secundario} href="/">
            Ir al inicio
          </Link>
        </div>
        {error.digest ? <p className={estilos.detalle}>Referencia: {error.digest}</p> : null}
      </div>
    </main>
  );
}
