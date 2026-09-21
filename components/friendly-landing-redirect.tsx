"use client";

import { useEffect } from "react";

export function FriendlyLandingRedirect({
  code,
  label,
  autoRedirect = true
}: {
  code: string;
  label: string;
  /**
   * Con el partido al aire no se redirige solo: el que acaba de abrir el enlace tiene que poder
   * tocar "Ver en vivo ahora" sin que la pantalla lo mande a otro lado.
   */
  autoRedirect?: boolean;
}) {
  const href = `/app?friendly=${encodeURIComponent(code)}#friendly`;

  useEffect(() => {
    if (!autoRedirect) return;
    const timeout = window.setTimeout(() => {
      window.location.replace(href);
    }, 650);
    return () => window.clearTimeout(timeout);
  }, [autoRedirect, href]);

  return <a className="invite-landing__button" href={href}>{label}</a>;
}
