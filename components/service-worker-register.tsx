"use client";

import { useEffect } from "react";

/**
 * El registro del service worker, y —lo que de verdad importa— su actualizacion.
 *
 * EL PROBLEMA QUE ARREGLA. Antes esto solo hacia `register("/sw.js")` y nada mas. Y registrar no
 * es actualizar: el navegador decide por su cuenta cuando ir a mirar si el archivo cambio, y lo
 * hace cada tantas horas, o cuando se cierran todas las pestañas. En una app INSTALADA en el
 * celular eso casi nunca pasa: el icono vive abierto de fondo y nadie la cierra del todo. Resultado:
 * se publicaba una version nueva y la persona seguia viendo la vieja durante dias, sin ninguna
 * forma de saber que estaba desactualizada. Eso pasó exactamente acá, y llevó a dudar de deploys
 * que estaban perfectos.
 *
 * QUE HACE AHORA, EN CUATRO MOVIMIENTOS:
 *
 *  1. Pide una actualizacion en cada apertura (`reg.update()`), sin esperar al navegador.
 *  2. La vuelve a pedir cuando la app vuelve al frente, que es como se usa en el celular.
 *  3. Cuando el service worker nuevo toma el control, recarga la pantalla UNA vez, para que la
 *     version nueva se vea sin que la persona tenga que hacer nada.
 *  4. Si no hay nada nuevo, no pasa nada: no hay recargas ni parpadeos de mas.
 *
 * La recarga se hace una sola vez y solo si YA habia un service worker controlando. Sin esa
 * condicion, la primera visita de cualquiera dispararia una recarga al instalar, y eso se siente
 * como que la app se rompio.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    /** Si al entrar ya habia alguien controlando, lo que venga despues es una actualizacion. */
    const yaHabiaControlador = Boolean(navigator.serviceWorker.controller);
    let recargando = false;

    const alCambiarElControlador = () => {
      if (!yaHabiaControlador || recargando) return;
      recargando = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener("controllerchange", alCambiarElControlador);

    let registro: ServiceWorkerRegistration | null = null;

    const registrar = () => {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => {
          registro = reg;
          void reg.update().catch(() => undefined);
        })
        .catch((error) => {
          console.warn("Fulbito Arena service worker failed", error);
        });
    };

    if (document.readyState === "complete") {
      registrar();
    } else {
      window.addEventListener("load", registrar, { once: true });
    }

    const alVolverAlFrente = () => {
      if (document.visibilityState !== "visible") return;
      void registro?.update().catch(() => undefined);
    };
    document.addEventListener("visibilitychange", alVolverAlFrente);

    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", alCambiarElControlador);
      document.removeEventListener("visibilitychange", alVolverAlFrente);
    };
  }, []);

  return null;
}
