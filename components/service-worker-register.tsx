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
 *     version nueva se vea sin que la persona tenga que hacer nada. PERO no recarga en medio de un
 *     flujo critico (un pago o la creacion de un equipo) ni mientras hay una transmision al aire:
 *     ahi la version nueva se ofrece con el cartel de "hay una version nueva", no con una recarga
 *     forzada, porque recargar un pago a la mitad es peor que el problema que resuelve (10/10/2026).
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

    /**
     * HAY UN FLUJO EN CURSO QUE UNA RECARGA CORTARIA (10/10/2026).
     *
     * La adopcion del service worker nuevo recarga la pantalla UNA vez, para que la version nueva se vea
     * sin que la persona haga nada (ver arriba). Eso esta bien en general, pero NO en medio de un flujo:
     * si alguien esta por pagar (la entrada a la invitacion, el plan de Equipo Pro, el checkout de
     * Mercado Pago) o creando un equipo, recargarle la pantalla a mitad de camino es peor que el problema
     * que resuelve -podria perder el paso donde iba-. Y si esta transmitiendo en vivo, recargar corta el
     * vivo: el camarografo no tiene ninguna senal de que dejo de estar al aire (ver la prueba del aviso
     * que no corta la transmision).
     *
     * Los indicadores son los que YA existen en la app, no inventados: el vivo se reconoce por
     * `.enviar.is-vivo` (el mismo que usa el cartel de "hay una version nueva", ver
     * `components/app-update-alert.tsx` y `components/phone-broadcast.tsx`), el asistente de la
     * invitacion por `.invitacion-wizard` (su contenedor real, ver
     * `components/invitacion/wizard-de-aceptacion.tsx`) y la consola de pago —donde viven el plan de
     * Equipo Pro, el de torneo, el de cancha y el de profesor— por `.payment-console`
     * (`components/payment-console.tsx`). La consola faltaba: sin ella, recargar la pantalla arriba de un
     * plan a medio elegir era exactamente el caso que este comentario decia evitar.
     *
     * Cuando hay un flujo en curso NO se recarga. Igual la persona se entera de la version nueva: el
     * cartel del layout ya la esta avisando y le ofrece aplicarla con un toque cuando pueda. Y la version
     * nueva ya quedo lista, asi que la proxima navegacion tambien la trae.
     */
    const hayUnFlujoEnCurso = () => {
      try {
        return Boolean(
          document.querySelector(".enviar.is-vivo") ||
            document.querySelector(".invitacion-wizard") ||
            document.querySelector(".payment-console")
        );
      } catch {
        return false;
      }
    };

    const alCambiarElControlador = () => {
      if (!yaHabiaControlador || recargando) return;
      // No se corta un pago ni un equipo a medio crear: eso lo resuelve el cartel, no una recarga forzada.
      if (hayUnFlujoEnCurso()) return;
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
