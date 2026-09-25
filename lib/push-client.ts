"use client";

/**
 * Activar los avisos en ESTE dispositivo, y asegurarse de que el servidor se entere.
 *
 * POR QUE ES UN MODULO APARTE Y NO VIVE EN EL BOTON
 *
 * Esto estaba adentro del boton de la campanita, y ahi tenia un agujero medido en el
 * telefono del dueno del producto: si el permiso ya estaba dado y la suscripcion ya existia
 * en el dispositivo, el boton se mostraba como "activado" y NO volvia a avisar al servidor.
 *
 * Si el guardado habia fallado UNA vez (por el fallo de politica de fila que devolvia
 * `new row violates row-level security policy`), la persona quedaba para siempre con el
 * cartel de "ya recibis los avisos" y del lado del servidor no habia ninguna direccion a
 * donde mandarle nada. Silencio total, con la interfaz diciendo que estaba todo bien. Le
 * paso dos veces, en dos telefonos distintos.
 *
 * Aca el orden es al reves: SIEMPRE se manda al servidor la suscripcion que el dispositivo
 * ya tiene. Del lado del servidor eso es idempotente (borra esa direccion y la inserta de
 * nuevo), asi que repetirlo no rompe nada y arregla el caso roto.
 */

export type EstadoDeAvisos =
  | "activado"
  | "sin-permiso"
  | "bloqueado"
  | "no-soportado"
  | "sin-configurar"
  /** El permiso quedo dado en el dispositivo, pero la persona todavia no entro con Google. */
  | "sin-sesion"
  | "error";

export type ResultadoDeAvisos = {
  estado: EstadoDeAvisos;
  /** Que paso, en palabras que se le pueden mostrar a la persona. */
  mensaje: string;
  /** Verdadero solo cuando el servidor confirmo que guardo este dispositivo. */
  guardado: boolean;
  detalle?: string;
};

/** El navegador interno de Instagram, Facebook o WhatsApp no soporta avisos. */
export function avisosSoportados() {
  if (typeof window === "undefined") return false;
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** En iPhone, sin instalar, el navegador ni siquiera expone el permiso. */
export function esIos() {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function estaInstalada() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(display-mode: standalone)").matches
    || window.matchMedia("(display-mode: fullscreen)").matches;
}

async function leerConfiguracion() {
  const respuesta = await fetch("/api/push/subscribe", { cache: "no-store" }).catch(() => null);
  if (!respuesta?.ok) return null;
  return (await respuesta.json().catch(() => null)) as { configured?: boolean; publicKey?: string } | null;
}

async function guardarEnElServidor(suscripcion: PushSubscription) {
  const guardado = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(suscripcion.toJSON())
  }).catch(() => null);

  if (!guardado) return { ok: false, detalle: "No hubo respuesta del servidor.", status: 0 };
  if (guardado.ok) return { ok: true, detalle: null, status: guardado.status };

  const cuerpo = (await guardado.json().catch(() => ({}))) as { error?: string };
  return { ok: false, detalle: cuerpo.error || `El servidor respondio ${guardado.status}.`, status: guardado.status };
}

/**
 * Deja este dispositivo listo para recibir avisos.
 *
 * `pedirPermiso` es falso cuando se llama solo para reparar el guardado (por ejemplo al
 * abrir la app): en ese caso NO se le vuelve a mostrar el dialogo del navegador a nadie.
 */
export async function activarAvisos({ pedirPermiso = true }: { pedirPermiso?: boolean } = {}): Promise<ResultadoDeAvisos> {
  if (!avisosSoportados()) {
    return { estado: "no-soportado", guardado: false, mensaje: "Este navegador no puede mostrar avisos. Proba desde Chrome o desde la app instalada." };
  }

  const configuracion = await leerConfiguracion();
  if (!configuracion?.configured) {
    return { estado: "sin-configurar", guardado: false, mensaje: "Los avisos todavia no estan configurados de este lado." };
  }

  if (Notification.permission === "denied") {
    return { estado: "bloqueado", guardado: false, mensaje: "Los avisos estan bloqueados. Se activan desde los ajustes del navegador, para este sitio." };
  }

  if (Notification.permission !== "granted") {
    if (!pedirPermiso) {
      return { estado: "sin-permiso", guardado: false, mensaje: "Todavia no diste el permiso para los avisos." };
    }
    const permiso = await Notification.requestPermission();
    if (permiso !== "granted") {
      return permiso === "denied"
        ? { estado: "bloqueado", guardado: false, mensaje: "El navegador bloqueo los avisos para este sitio." }
        : { estado: "sin-permiso", guardado: false, mensaje: "No se activaron los avisos." };
    }
  }

  try {
    const registro = (await navigator.serviceWorker.getRegistration())
      ?? (await navigator.serviceWorker.register("/sw.js"));

    let suscripcion = await registro.pushManager.getSubscription();
    if (!suscripcion) {
      if (!configuracion.publicKey) {
        return { estado: "error", guardado: false, mensaje: "Falta la clave publica de los avisos." };
      }
      suscripcion = await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: configuracion.publicKey
      });
    }

    // Aunque la suscripcion ya existiera: el servidor tiene que enterarse igual.
    const guardado = await guardarEnElServidor(suscripcion);
    if (!guardado.ok) {
      // Un 401 no es una falla del sistema: es que la persona todavia no entro con
      // Google. El permiso ya quedo dado en el telefono y el alta se completa sola al
      // entrar (ver `repararAvisos`). Mostrarle un error amarillo aca era asustar por
      // algo que se resuelve solo, y encima dejaba el dispositivo sin registrar.
      if (guardado.status === 401) {
        return {
          estado: "sin-sesion",
          guardado: false,
          mensaje: "Guardamos el permiso en este telefono. Se activa cuando entres con Google.",
          detalle: guardado.detalle ?? undefined
        };
      }
      return { estado: "error", guardado: false, mensaje: "El telefono quedo listo pero el servidor no lo pudo anotar.", detalle: guardado.detalle ?? undefined };
    }

    return { estado: "activado", guardado: true, mensaje: "Listo: este dispositivo ya recibe los avisos de Fulbito." };
  } catch (error) {
    return { estado: "error", guardado: false, mensaje: "No se pudieron activar los avisos.", detalle: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * El alta que habia quedado a medias.
 *
 * POR QUE EXISTE
 * El panel de permisos aparece en la app instalada antes de entrar con Google. Si la
 * persona tocaba "Activar" en ese momento, el navegador daba el permiso pero el alta
 * en el servidor rebotaba: no habia sesion. Y como el panel se muestra una sola vez,
 * ese dispositivo quedaba con el permiso dado y sin ninguna direccion del lado del
 * servidor: nunca le llegaba un aviso, para siempre.
 *
 * Aca se cierra el circulo: si el permiso ya esta dado en este telefono, se manda la
 * suscripcion que el dispositivo ya tiene. Del lado del servidor es idempotente, asi
 * que repetirlo al abrir la app no rompe nada. No pide permiso ni muestra nada: es
 * una reparacion silenciosa.
 */
export async function repararAvisos(): Promise<ResultadoDeAvisos | null> {
  if (!avisosSoportados()) return null;
  if (Notification.permission !== "granted") return null;
  return activarAvisos({ pedirPermiso: false });
}
