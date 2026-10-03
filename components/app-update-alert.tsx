"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * EL AVISO DE "HAY UNA VERSION NUEVA".
 *
 * Nacio de un problema que el usuario no puede resolver solo: la app instalada en el telefono tiene una
 * version guardada, y desde adentro no hay forma de saber que salio otra. Nosotros corregimos algo, la
 * publicacion queda al aire, y el telefono sigue con lo viejo durante dias. Pedirle a la persona que
 * desinstale y vuelva a agregar la app no es una solucion: nadie lo hace, y el que transmite no tiene por
 * que saber que existe ese problema.
 *
 * Asi que la app se avisa sola: cada tanto -y cada vez que el usuario vuelve a ella- pregunta que version
 * esta sirviendo el servidor (ver `app/api/version/route.ts`). Si cambio, aparece este cartel con un solo
 * boton: "Actualizar ahora", que baja la version nueva y recarga. Es el pop-up que pidio el canal.
 *
 * Tres decisiones:
 *
 *   1. NO SALE EN LAS PANTALLAS DE TRANSMISION. Ahi la version ya esta a la vista, y un cartel encima del
 *      vivo molesta justo en el peor momento. Esas pantallas, ademas, ya se piden siempre nuevas.
 *   2. SE PUEDE POSPONER. Si el que mira esta en medio de algo, el cartel se va y vuelve en el proximo
 *      control: no se le mete encima de lo que esta haciendo.
 *   3. LA RECARGA VA CON UNA DIRECCION NUEVA (`?v=`). Es lo que hace que la actualizacion sea de verdad:
 *      el service worker guarda las pantallas por direccion, asi que una direccion nueva va derecho a la
 *      red en vez de servir el HTML viejo. Sin eso, "Actualizar" recargaria lo mismo que ya estaba.
 *
 * Los estilos van en linea y no en una hoja aparte: es una pieza suelta que tiene que verse igual en toda
 * la app, y asi no depende de ninguna hoja de estilos de una pantalla en particular.
 */
const CADA_CUANTO_MIRAR_MS = 5 * 60 * 1000;

export function AppUpdateAlert() {
  // La version que hay publicada y todavia no tenemos, o null si no hay nada nuevo.
  const [hayNueva, setHayNueva] = useState<string | null>(null);
  const [actualizando, setActualizando] = useState(false);
  /*
   * Si la app esta TRANSMITIENDO en este momento, la actualizacion NO se ofrece: recargar corta el vivo
   * (ver el comentario del control de version). Se ofrece de nuevo cuando el partido termina.
   */
  const [enVivo, setEnVivo] = useState(false);
  // El cartel pospuesto: no vuelve a aparecer en esta sesion hasta que la persona lo pida de nuevo.
  const [pospuesto, setPospuesto] = useState(false);

  useEffect(() => {
    // En la pantalla que transmite no se avisa: ahi la version se ve abajo y un cartel encima del vivo
    // molesta justo cuando el partido esta saliendo.
    if (/^\/(transmitir|obs|overlay)/.test(window.location.pathname)) return;

    /*
     * CONTRA QUE SE COMPARA.
     *
     * Contra la version que trajo ESTE HTML (la etiqueta del layout), no contra la primera respuesta del
     * servidor. Es la diferencia entre que el aviso sirva o no: la app instalada abre con el HTML guardado,
     * asi que su etiqueta dice la version vieja; el servidor contesta la nueva, y esa diferencia es el
     * aviso. Si se comparara contra la primera respuesta -que ya es la nueva-, la app vieja se creeria al
     * dia y el cartel no saldria nunca.
     *
     * Si la etiqueta no esta (una version anterior del HTML), se usa la primera respuesta: en ese caso el
     * aviso sale igual la proxima vez que se publique algo.
     */
    const etiqueta = document.querySelector('meta[name="fulbito-version"]');
    let versionDeEstaCarga: string | null = etiqueta?.getAttribute("content")?.trim() || null;
    let sigueVivo = true;

    const mirar = async () => {
      try {
        const respuesta = await fetch("/api/version", { cache: "no-store" });
        if (!respuesta.ok) return;
        const datos = (await respuesta.json()) as { version?: string };
        const version = String(datos.version ?? "");
        // "dev" es la version local (sin publicar): ahi no hay nada que avisar.
        if (!version || version === "dev") return;
        if (!versionDeEstaCarga) {
          versionDeEstaCarga = version;
          return;
        }
        if (sigueVivo && version !== versionDeEstaCarga) {
          /*
           * SI LA APP ESTA TRANSMITIENDO, NO SE OFRECE ACTUALIZAR AHORA.
           *
           * Recargar la pagina CORTA EL VIVO: se cae la camara y la publicacion. Se descubrio en el peor
           * momento -el canal estaba filmando un partido, la app se recargo y volvio sola a la pantalla de
           * "Empezar a transmitir"-, y desde adentro no habia ninguna senal de que ya no estaba al aire: el
           * camarografo siguio filmando creyendo que transmitia.
           *
           * Ahora, si hay un vivo en curso, el cartel solo avisa y espera: la actualizacion se ofrece de
           * nuevo cuando el partido termina.
           */
          setEnVivo(Boolean(document.querySelector(".enviar.is-vivo")));
          setHayNueva(version);
        }
      } catch {
        // Sin red no hay nada que avisar: se vuelve a intentar en el proximo control.
      }
    };

    void mirar();
    const reloj = window.setInterval(() => void mirar(), CADA_CUANTO_MIRAR_MS);
    // Y cuando la persona vuelve a la app: es el momento en que mas importa, porque es cuando la abre.
    const alVolver = () => {
      if (document.visibilityState === "visible") void mirar();
    };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    return () => {
      sigueVivo = false;
      window.clearInterval(reloj);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
    };
  }, []);

  /**
   * Baja la version nueva y recarga.
   *
   * Se le pide al service worker que se actualice y que no espere turno (`SALTAR_ESPERA`), y la recarga va
   * con una direccion distinta para que no la conteste lo guardado. Si el navegador no deja tocar el service
   * worker, igual se recarga: en el peor caso queda la version de antes y el cartel vuelve a salir.
   */
  const actualizar = useCallback(async () => {
    setActualizando(true);
    try {
      const registro = await navigator.serviceWorker?.getRegistration();
      await registro?.update();
      registro?.waiting?.postMessage({ type: "SALTAR_ESPERA" });
    } catch {
      // Si no lo deja, se recarga igual.
    }
    const destino = new URL(window.location.href);
    destino.searchParams.set("v", hayNueva ?? "nueva");
    window.location.replace(destino.toString());
  }, [hayNueva]);

  if (!hayNueva || pospuesto) return null;

  return (
    <div
      role="status"
      style={{
        position: "fixed",
        left: 12,
        right: 12,
        bottom: "max(12px, env(safe-area-inset-bottom))",
        zIndex: 90,
        display: "flex",
        alignItems: "center",
        gap: 12,
        flexWrap: "wrap",
        margin: "0 auto",
        maxWidth: 560,
        padding: "12px 14px",
        border: "1px solid rgba(241, 199, 91, .5)",
        borderRadius: 16,
        background: "rgba(10, 14, 22, .96)",
        boxShadow: "0 14px 34px rgba(0, 0, 0, .5)",
        color: "#fff8e6"
      }}
    >
      <div style={{ display: "grid", gap: 2, flex: "1 1 210px" }}>
        <strong style={{ fontSize: ".92rem" }}>Hay una versión nueva de Fulbito</strong>
        <span style={{ color: "#b9c6d6", fontSize: ".78rem", lineHeight: 1.35 }}>
          {enVivo
            ? "Estás transmitiendo: no la aplicamos ahora para no cortar el vivo. Te la ofrecemos cuando termines."
            : "Se actualiza sola en unos segundos. Tocá el botón y listo."}
        </span>
      </div>
      {enVivo ? null : (
        <button
          disabled={actualizando}
          onClick={() => void actualizar()}
          type="button"
        style={{
          minHeight: 44,
          padding: "0 16px",
          border: "1px solid rgba(241, 199, 91, .6)",
          borderRadius: 999,
          background: "#f1c75b",
          color: "#06080d",
          fontSize: ".84rem",
          fontWeight: 800,
          cursor: actualizando ? "wait" : "pointer"
        }}
      >
        {actualizando ? "Actualizando…" : "Actualizar ahora"}
        </button>
      )}
      <button
        onClick={() => setPospuesto(true)}
        type="button"
        style={{
          minHeight: 40,
          padding: "0 12px",
          border: "1px solid rgba(255, 255, 255, .22)",
          borderRadius: 999,
          background: "transparent",
          color: "#cfd8e3",
          fontSize: ".78rem",
          fontWeight: 700,
          cursor: "pointer"
        }}
      >
        {enVivo ? "Entendido" : "Después"}
      </button>
    </div>
  );
}
