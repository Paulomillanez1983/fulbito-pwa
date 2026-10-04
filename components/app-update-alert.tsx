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
 * boton: "Actualizar ahora", que baja la version nueva y recarga.
 *
 * Tres decisiones:
 *
 *   1. NO SALE EN LAS PANTALLAS DE TRANSMISION. Ahi la version ya esta a la vista, y un cartel encima del
 *      vivo molesta justo en el peor momento. Esas pantallas, ademas, ya se piden siempre nuevas.
 *   2. SE PUEDE POSPONER. Si el que mira esta en medio de algo, el cartel se va y vuelve en el proximo
 *      control: no se le mete encima de lo que esta haciendo.
 *   3. MIENTRAS HAY UN VIVO, NO SE OFRECE ACTUALIZAR. Recargar corta la transmision (ver mas abajo).
 *
 * ---------------------------------------------------------------------------------------------
 * "ACTUALIZAR AHORA" NO ESTABA ACTUALIZANDO DE VERDAD. LO QUE PASABA, MEDIDO EN EL TELEFONO:
 *
 *   /app guardado en el telefono  ->  version 88303c2   (al dia)
 *   /    guardado en el telefono  ->  version 93fb6fd   (VIEJA)
 *
 * La app instalada abre por `/`. El service worker guarda las pantallas por direccion y las sirve sin ir a
 * la red (a proposito: asi abre al instante), asi que la portada seguia siendo la vieja. El cartel compara
 * la version que dice ESE HTML contra la del servidor, ve que no coinciden, y sale. Para siempre:
 *
 *   1. la persona tocaba "Actualizar ahora";
 *   2. la recarga iba a una direccion nueva (`?v=<version>`), que al no estar guardada bajaba el HTML
 *      nuevo... y lo guardaba con ESA direccion;
 *   3. la direccion LIMPIA (`/`) seguia con el HTML viejo, intacta;
 *   4. la proxima vez que abria la app, volvia a entrar por `/`, volvia a recibir el HTML viejo, y el
 *      cartel reaparecia.
 *
 * Y quedaba peor: cada intento dejaba su propia copia con `?v=`. En el telefono habia 17 pantallas
 * guardadas, con restos de `?v=93fb6fd`, `?v=5d09195`, `?v=ac52c2c`... una por cada vez que alguien toco el
 * boton desde que existe.
 *
 * LO QUE SE HACE AHORA, Y POR QUE ESTA VEZ SI FUNCIONA
 *
 * Antes de recargar se BORRAN las pantallas guardadas (el HTML), que es lo unico que hace falta borrar: los
 * archivos (estilos, codigo, imagenes) no se tocan, asi que la app no pierde nada de lo que ya tenia. Cuando
 * la recarga sale, la direccion limpia ya no tiene nada guardado y va derecho a la red: el HTML que queda
 * guardado es el nuevo, con la direccion correcta. A partir de ahi el cartel no puede volver a salir, porque
 * lo que se compara ya es la version nueva.
 *
 * Se borra por tipo de contenido -`text/html`- y no por tipo de pedido: medido en el telefono, el pedido
 * guardado pierde su "destino" (`destination` viene vacio, `mode` viene `no-cors`), asi que filtrar por ahi
 * no borraria nada. El tipo de contenido si sobrevive.
 *
 * Y SI AUN ASI NO ALCANZA: hay un segundo intento, mas de fondo, que se dispara solo. Ver `prepararLa
 * Actualizacion`. Lo que no se hace nunca es recargar en bucle: si las dos vias fallaron, el cartel lo dice
 * y se queda quieto.
 */
const CADA_CUANTO_MIRAR_MS = 5 * 60 * 1000;

/**
 * Lo que se anota en el telefono para saber que ya se intento actualizar y no alcanzo.
 *
 * Va en `sessionStorage` y no en `localStorage` a proposito: es un dato de este rato, no algo que tenga que
 * sobrevivir para siempre. Si la persona cierra la app del todo, la cuenta se limpia sola, que es
 * exactamente lo que corresponde: un intento nuevo, desde cero.
 */
const CLAVE_DEL_INTENTO = "fulbito-actualizando";

type Intento = { version: string; paso: number };

function leerIntento(): Intento | null {
  try {
    const crudo = window.sessionStorage.getItem(CLAVE_DEL_INTENTO);
    if (!crudo) return null;
    const datos = JSON.parse(crudo) as Partial<Intento>;
    if (!datos || typeof datos.version !== "string" || typeof datos.paso !== "number") return null;
    return { version: datos.version, paso: datos.paso };
  } catch {
    return null;
  }
}

function anotarIntento(intento: Intento) {
  try {
    window.sessionStorage.setItem(CLAVE_DEL_INTENTO, JSON.stringify(intento));
  } catch {
    // Si el telefono no deja guardar, el camino suave se intenta igual: solo se pierde la red de seguridad
    // del segundo intento.
  }
}

function olvidarIntento() {
  try {
    window.sessionStorage.removeItem(CLAVE_DEL_INTENTO);
  } catch {
    // nada
  }
}

/**
 * LA DIRECCION LIMPIA, SIN `v=`.
 *
 * Es la direccion con la que la persona abre la app siempre, y la unica que importa: si se recarga con
 * `v=` -como se hacia antes-, lo que queda guardado queda con esa direccion y la limpia sigue vieja. Esa
 * era, exactamente, la mitad del defecto.
 */
function direccionLimpia() {
  const destino = new URL(window.location.href);
  destino.searchParams.delete("v");
  return destino.toString();
}

/**
 * BORRA LAS PANTALLAS GUARDADAS (lo unico que hay que borrar).
 *
 * Los archivos no se tocan: los nombres del codigo y de los estilos llevan la version adentro, asi que el
 * HTML nuevo pide los suyos y los viejos quedan ahi sin molestar. Borrar todo obligaria a bajar la app
 * entera otra vez al pedo.
 */
async function borrarLasPantallasGuardadas() {
  let borradas = 0;
  try {
    for (const clave of await caches.keys()) {
      const cache = await caches.open(clave);
      const pedidos = await cache.keys();
      await Promise.all(
        pedidos.map(async (pedido) => {
          const respuesta = await cache.match(pedido);
          const tipo = respuesta?.headers.get("content-type") ?? "";
          if (!tipo.includes("text/html")) return;
          if (await cache.delete(pedido)) borradas += 1;
        })
      );
    }
  } catch {
    // Sin acceso a lo guardado se recarga igual: el camino de fondo lo cubre.
  }
  return borradas;
}

/** Borra TODO, sin distinguir. Es la ultima carta. */
async function borrarTodoLoGuardado() {
  try {
    const claves = await caches.keys();
    await Promise.all(claves.map((clave) => caches.delete(clave).catch(() => false)));
  } catch {
    // nada
  }
}

/**
 * Le pide al service worker que busque una version nueva y que no espere turno.
 *
 * Sin esto, un service worker nuevo se queda "esperando" hasta que se cierren TODAS las ventanas de la app,
 * cosa que en un telefono puede no pasar nunca: el icono vive abierto de fondo.
 */
async function pedirleAlServiceWorkerQueSeActualice() {
  try {
    const registro = await navigator.serviceWorker?.getRegistration();
    if (!registro) return;
    await registro.update().catch(() => undefined);
    registro.waiting?.postMessage({ type: "SALTAR_ESPERA" });
  } catch {
    // Si el navegador no deja tocar el service worker, la recarga limpia igual arregla el HTML.
  }
}

/**
 * LA ACTUALIZACION, EN DOS PASOS.
 *
 *   paso 1 - el camino suave: se pide el service worker nuevo y se borran las pantallas guardadas.
 *   paso 2 - el camino de fondo: se borra TODO lo guardado y se suelta el service worker. La proxima carga
 *            viene entera de la red, sin nada que pueda contestar viejo. La app vuelve a registrar su
 *            service worker sola al abrir (ver `components/service-worker-register.tsx`).
 *
 * El paso 2 no lo elige nadie a mano: se dispara solo cuando el paso 1 ya se probo y la version seguia
 * vieja. Eso es lo que hace que "Actualizar" sea de verdad y no algo que "parece" andar.
 */
async function prepararLaActualizacion(version: string, paso: number) {
  anotarIntento({ version, paso });
  if (paso >= 2) {
    await borrarTodoLoGuardado();
    try {
      const registro = await navigator.serviceWorker?.getRegistration();
      await registro?.unregister();
    } catch {
      // nada
    }
  } else {
    await pedirleAlServiceWorkerQueSeActualice();
    await borrarLasPantallasGuardadas();
  }
  window.location.replace(direccionLimpia());
}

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
  // Se probaron las dos vias y la version sigue vieja. En vez de recargar en bucle, se dice.
  const [noPudimos, setNoPudimos] = useState(false);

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

        // Estamos al dia: se olvida cualquier intento anterior, para no arrastrarlo a la proxima version.
        if (version === versionDeEstaCarga) {
          olvidarIntento();
          return;
        }

        const intento = leerIntento();
        if (intento?.version === version && intento.paso >= 2) {
          /*
           * YA SE PROBARON LAS DOS VIAS Y EL HTML SIGUE VIEJO.
           *
           * No se recarga mas: recargar de nuevo seria un bucle, y un bucle es peor que no actualizar
           * -la app se queda inusable-. Se dice lo que pasa y se deja el boton, por si la persona quiere
           * intentar una vez mas despues de cerrar la app del todo.
           */
          if (!sigueVivo) return;
          setActualizando(false);
          setNoPudimos(true);
          setHayNueva(version);
          return;
        }

        if (intento?.version === version && intento.paso === 1) {
          /*
           * EL CAMINO SUAVE YA SE PROBO Y NO ALCANZO. SE VA AL DE FONDO, SOLO.
           *
           * Esto es lo que hace que la actualizacion sea de verdad: la persona toco el boton una vez, y la
           * app insiste hasta lograrlo en vez de mostrarle el mismo cartel de nuevo.
           */
          if (!sigueVivo) return;
          setActualizando(true);
          void prepararLaActualizacion(version, 2);
          return;
        }

        if (sigueVivo) {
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
   * El boton: baja la version nueva y recarga.
   *
   * El paso lo decide el intento anterior, no la persona: si todavia no se intento, va el camino suave; si
   * ya se intento y no alcanzo, va el de fondo. Tocando el boton de nuevo nunca se repite el mismo camino
   * que ya fallo.
   */
  const actualizar = useCallback(async () => {
    if (!hayNueva) return;
    setActualizando(true);
    setNoPudimos(false);
    const intento = leerIntento();
    const paso = intento?.version === hayNueva ? intento.paso + 1 : 1;
    await prepararLaActualizacion(hayNueva, paso);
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
            : noPudimos
              ? "No pudimos aplicarla sola. Cerrá la app del todo (deslizala hacia arriba en el selector de apps) y volvé a abrirla."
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
        {actualizando ? "Actualizando…" : noPudimos ? "Reintentar" : "Actualizar ahora"}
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
