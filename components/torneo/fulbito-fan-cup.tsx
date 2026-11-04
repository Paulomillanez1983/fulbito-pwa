"use client";

/*
 * FulbitoFanCup, mudada de components/arena-experience.tsx para bajar el peso de esa pantalla
 * (tope de 270.000 bytes). Se movio VERBATIM, sin retocar una linea: los imports de abajo son los que
 * el bloque ya usaba adentro del archivo grande, repetidos para que compile solo.
 */

import type { CupTier } from "@/lib/cup-tier-catalog";


export function FulbitoFanCup({ tier }: { tier: CupTier }) {
  return (
    <svg className={`fulbito-fan-cup fulbito-fan-cup--${tier}`} viewBox="0 0 220 300" role="img" aria-label="Copa Fulbito">
      <defs>
        <linearGradient id="cup-silver" x1="35" x2="184" y1="15" y2="214" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset=".22" stopColor="#d8e5ee" />
          <stop offset=".48" stopColor="#8799a8" />
          <stop offset=".72" stopColor="#f8fbff" />
          <stop offset="1" stopColor="#667481" />
        </linearGradient>
        <linearGradient id="cup-gold-edge" x1="48" x2="177" y1="34" y2="247" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff3a5" />
          <stop offset=".46" stopColor="#d39c2b" />
          <stop offset="1" stopColor="#7c4c0f" />
        </linearGradient>
        <linearGradient id="cup-shadow" x1="30" x2="184" y1="12" y2="268" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#102233" stopOpacity=".08" />
          <stop offset=".72" stopColor="#06101b" stopOpacity=".42" />
          <stop offset="1" stopColor="#02050a" stopOpacity=".72" />
        </linearGradient>
        <radialGradient id="cup-glow" cx="44%" cy="20%" r="68%">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".88" />
          <stop offset=".24" stopColor="#ffffff" stopOpacity=".22" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <filter id="cup-depth" x="-30%" y="-30%" width="160%" height="170%">
          <feDropShadow dx="0" dy="18" stdDeviation="14" floodColor="#000000" floodOpacity=".46" />
          <feDropShadow dx="0" dy="0" stdDeviation="7" floodColor="#f1c75b" floodOpacity=".28" />
        </filter>
      </defs>
      <g filter="url(#cup-depth)">
        <ellipse cx="110" cy="270" rx="64" ry="14" fill="#02060c" opacity=".42" />
        <path d="M64 246h92l12 22H52l12-22Z" fill="url(#cup-gold-edge)" />
        <path d="M73 219h74l9 30H64l9-30Z" fill="url(#cup-silver)" />
        <path d="M91 174h38l9 50H82l9-50Z" fill="url(#cup-gold-edge)" />
        <path d="M45 40h130c-2 58-14 105-37 134-17 21-40 21-57 0C58 145 47 98 45 40Z" fill="url(#cup-silver)" />
        <path d="M45 40h130c-4 22-31 35-65 35S49 62 45 40Z" fill="#f5fbff" opacity=".7" />
        <path d="M52 50c8 66 26 119 58 139 32-20 50-73 58-139" fill="none" stroke="url(#cup-shadow)" strokeWidth="13" opacity=".58" />
        <path d="M52 39c-33 10-44 47-32 76 8 19 24 31 48 39l7-22c-18-5-29-13-34-26-7-18 0-36 18-44l-7-23Z" fill="url(#cup-silver)" />
        <path d="M168 39c33 10 44 47 32 76-8 19-24 31-48 39l-7-22c18-5 29-13 34-26 7-18 0-36-18-44l7-23Z" fill="url(#cup-silver)" />
        <path d="M34 59c-14 13-16 34-8 50 6 12 17 19 33 25" fill="none" stroke="#fff" strokeOpacity=".42" strokeWidth="4" />
        <path d="M186 59c14 13 16 34 8 50-6 12-17 19-33 25" fill="none" stroke="#fff" strokeOpacity=".42" strokeWidth="4" />
        <path d="M74 50c7 52 22 94 43 127" fill="none" stroke="#ffffff" strokeOpacity=".42" strokeWidth="5" strokeLinecap="round" />
        <path d="M137 50c-3 43-12 80-28 111" fill="none" stroke="#ffffff" strokeOpacity=".14" strokeWidth="18" strokeLinecap="round" />
        <ellipse cx="92" cy="58" rx="45" ry="78" fill="url(#cup-glow)" opacity=".7" />
        <circle cx="110" cy="118" r="31" fill="#07101a" opacity=".86" />
        <path d="M94 122h32M110 101v42M98 107l24 24M122 107l-24 24" stroke="#f1c75b" strokeWidth="5" strokeLinecap="round" />
        <path d="M74 220h72" stroke="#ffffff" strokeOpacity=".45" strokeWidth="3" />
        <path d="M58 248h104" stroke="#ffffff" strokeOpacity=".34" strokeWidth="3" />
      </g>
    </svg>
  );
}
