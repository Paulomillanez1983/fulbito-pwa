"use client";

/*
 * KickLogo, mudada de components/arena-experience.tsx para bajar el peso de esa pantalla
 * (tope de 270.000 bytes). Se movio VERBATIM, sin retocar una linea: los imports de abajo son los que
 * el bloque ya usaba adentro del archivo grande, repetidos para que compile solo.
 */

import type { CSSProperties, FormEvent, ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export function KickLogo({ size = 22 }: { size?: number }) {
  return (
    <span aria-hidden="true" className="kick-logo" style={{ "--kick-logo-size": `${size}px` } as CSSProperties}>
      K
    </span>
  );
}


export function YouTubeLogo({ size = 22 }: { size?: number }) {
  return (
    <svg aria-hidden="true" className="youtube-logo" height={size} viewBox="0 0 28 20" width={Math.round(size * 1.4)}>
      <path d="M27.4 3.1A3.5 3.5 0 0 0 25 .6C22.8 0 14 0 14 0S5.2 0 3 .6A3.5 3.5 0 0 0 .6 3.1 36.5 36.5 0 0 0 0 10a36.5 36.5 0 0 0 .6 6.9A3.5 3.5 0 0 0 3 19.4c2.2.6 11 .6 11 .6s8.8 0 11-.6a3.5 3.5 0 0 0 2.4-2.5A36.5 36.5 0 0 0 28 10a36.5 36.5 0 0 0-.6-6.9Z" fill="#ff0033" />
      <path d="M11.2 14.3V5.7L18.5 10l-7.3 4.3Z" fill="#fff" />
    </svg>
  );
}


export const youtubeFollowStorageKey = "fulbito-youtube-followed";


export function useYouTubeFollowState() {
  const [followed, setFollowed] = useState(false);

  useEffect(() => {
    setFollowed(window.localStorage.getItem(youtubeFollowStorageKey) === "1");

    function syncFollowState() {
      setFollowed(window.localStorage.getItem(youtubeFollowStorageKey) === "1");
    }

    window.addEventListener("fulbito:youtube-followed", syncFollowState);
    return () => window.removeEventListener("fulbito:youtube-followed", syncFollowState);
  }, []);

  function markFollowed() {
    window.localStorage.setItem(youtubeFollowStorageKey, "1");
    setFollowed(true);
    window.dispatchEvent(new Event("fulbito:youtube-followed"));
  }

  return { followed, markFollowed };
}
