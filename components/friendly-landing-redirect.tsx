"use client";

import { useEffect } from "react";

export function FriendlyLandingRedirect({ code, label }: { code: string; label: string }) {
  const href = `/app?friendly=${encodeURIComponent(code)}#friendly`;

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      window.location.replace(href);
    }, 650);
    return () => window.clearTimeout(timeout);
  }, [href]);

  return <a className="invite-landing__button" href={href}>{label}</a>;
}
