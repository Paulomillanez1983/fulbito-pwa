"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, BellOff, BellRing, LoaderCircle, Smartphone } from "lucide-react";

/**
 * Activa las notificaciones en este dispositivo.
 *
 * El permiso del navegador solo se puede pedir desde un toque real de la
 * persona: si se pide solo al entrar, mucha gente lo rechaza por reflejo y
 * despues no se puede volver a pedir desde la app. Por eso esto es un boton y
 * no un pedido automatico.
 *
 * En iPhone hay una trampa que no se puede esquivar: Apple solo permite push si
 * la app esta agregada a la pantalla de inicio. Si no lo esta, en vez del boton
 * se explica como agregarla, que es lo unico que destraba el aviso.
 */

type PushState =
  | "loading"
  | "unsupported"
  | "not-configured"
  | "needs-install"
  | "ready"
  | "subscribed"
  | "denied"
  | "error";

function isIos() {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isInstalled() {
  if (typeof window === "undefined") return false;
  const standalone = window.matchMedia?.("(display-mode: standalone)")?.matches;
  const iosStandalone = (navigator as { standalone?: boolean }).standalone === true;
  return Boolean(standalone || iosStandalone);
}

export function PushPermissionButton() {
  const [state, setState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;

    async function inspect() {
      if (typeof window === "undefined") return;

      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        // El navegador interno de Instagram, Facebook o WhatsApp no soporta push.
        if (active) setState("unsupported");
        return;
      }

      if (Notification.permission === "denied") {
        if (active) setState("denied");
        return;
      }

      const response = await fetch("/api/push/subscribe", { cache: "no-store" }).catch(() => null);
      const config = response?.ok ? ((await response.json()) as { configured?: boolean }) : null;
      if (!config?.configured) {
        if (active) setState("not-configured");
        return;
      }

      // En iPhone, sin instalar, el navegador ni siquiera expone el permiso.
      if (isIos() && !isInstalled()) {
        if (active) setState("needs-install");
        return;
      }

      const registration = await navigator.serviceWorker.getRegistration();
      const existing = await registration?.pushManager.getSubscription();
      if (active) setState(existing ? "subscribed" : "ready");
    }

    void inspect();
    return () => {
      active = false;
    };
  }, []);

  const subscribe = useCallback(async () => {
    setBusy(true);
    setNotice("");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "ready");
        setNotice(
          permission === "denied"
            ? "El navegador bloqueo los avisos. Para activarlos hay que entrar a los ajustes del navegador y permitirlos para este sitio."
            : "No se activaron los avisos."
        );
        return;
      }

      const configResponse = await fetch("/api/push/subscribe", { cache: "no-store" });
      const config = (await configResponse.json()) as { publicKey?: string };
      if (!config.publicKey) throw new Error("Falta la clave publica de las notificaciones.");

      const registration = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: config.publicKey
      });

      const save = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(subscription.toJSON())
      });

      if (!save.ok) {
        const payload = (await save.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error || "No se pudo guardar el dispositivo.");
      }

      setState("subscribed");
      setNotice("Listo: este dispositivo va a recibir los avisos.");
    } catch (error) {
      setState("error");
      setNotice(error instanceof Error ? error.message : "No se pudieron activar los avisos.");
    } finally {
      setBusy(false);
    }
  }, []);

  if (state === "loading") {
    return (
      <p className="push-permission is-muted">
        <LoaderCircle className="button-spinner" size={14} />Revisando las notificaciones...
      </p>
    );
  }

  if (state === "unsupported") {
    return (
      <p className="push-permission is-muted">
        <BellOff size={14} />
        Este navegador no permite avisos. Si abriste Fulbito desde Instagram o WhatsApp, copia el link y abrilo en Chrome.
      </p>
    );
  }

  if (state === "not-configured") {
    return (
      <p className="push-permission is-muted">
        <BellOff size={14} />Los avisos todavia no estan configurados. Avisale al equipo de Fulbito.
      </p>
    );
  }

  if (state === "needs-install") {
    return (
      <p className="push-permission is-muted">
        <Smartphone size={14} />
        Para recibir avisos en iPhone, primero agregá Fulbito a la pantalla de inicio: toca el boton Compartir y elegi
        &quot;Agregar a inicio&quot;. Despues volve acá y activalos.
      </p>
    );
  }

  if (state === "denied") {
    return (
      <p className="push-permission is-muted">
        <BellOff size={14} />
        Los avisos estan bloqueados para Fulbito en este dispositivo. Se activan desde los ajustes del navegador, no desde
        acá.
      </p>
    );
  }

  if (state === "subscribed") {
    return (
      <p className="push-permission is-on">
        <BellRing size={14} />Este dispositivo ya recibe los avisos de Fulbito.
      </p>
    );
  }

  return (
    <div className="push-permission">
      <button disabled={busy} onClick={subscribe} type="button">
        {busy ? <LoaderCircle className="button-spinner" size={14} /> : <Bell size={14} />}
        {busy ? "Activando..." : "Activar notificaciones"}
      </button>
      <small>Recibi los avisos de partidos y torneos aunque tengas la app cerrada.</small>
      {notice ? <em>{notice}</em> : null}
    </div>
  );
}
