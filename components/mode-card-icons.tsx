/**
 * Iconos de las tarjetas del inicio.
 *
 * Los cinco se dibujan aca, en un solo lugar, con el mismo trazo. Antes eran dos
 * iconos propios y tres del set generico, y se notaba: el silbato parecia una
 * lupa, la copa salia finita y el de descuentos parecia un cartel de prohibido.
 * Al dibujarlos juntos se controla el grosor de linea, el tamaño y el nivel de
 * detalle, que es lo que hace que se lean como la maqueta.
 *
 * Reglas del set:
 * - 24x24, solo linea, sin relleno, puntas redondeadas.
 * - Trazo grueso (1.8): a este tamaño un trazo fino se desarma.
 * - El dibujo ocupa casi todo el cuadro, porque en la tarjeta el icono es el
 *   protagonista y no un adorno al lado del texto.
 */

type IconProps = { size?: number };

const line = {
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  strokeWidth: 1.8
};

/** Amistoso: dos manos que se estrechan y una pelota. */
export function IconHandshakeBall({ size = 40 }: IconProps) {
  return (
    <svg aria-hidden="true" height={size} viewBox="0 0 24 24" width={size}>
      {/* La pelota arriba, para que se lea "partido" y no solo "acuerdo". */}
      <circle cx="12" cy="3.4" r="2.3" {...line} />
      <path d="M12 1.9l.95.7-.36 1.12h-1.18L11.05 2.6Z" {...line} strokeWidth={1.1} />
      <g transform="translate(1.1 3.6) scale(0.9)">
        <path d="m11 17 2 2a1 1 0 1 0 3-3" {...line} />
        <path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4" {...line} />
        <path d="m21 3 1 11h-2" {...line} />
        <path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3" {...line} />
        <path d="M3 4h8" {...line} />
      </g>
    </svg>
  );
}

/** Torneos: copa con asas, cuello y base. */
export function IconTrophyCup({ size = 40 }: IconProps) {
  return (
    <svg aria-hidden="true" height={size} viewBox="0 0 24 24" width={size}>
      <path d="M7.2 2.7h9.6v5.5a4.8 4.8 0 0 1-9.6 0V2.7Z" {...line} />
      <path d="M7.2 4.5H5.4a2.3 2.3 0 0 0 0 4.6h1.8" {...line} />
      <path d="M16.8 4.5h1.8a2.3 2.3 0 0 1 0 4.6h-1.8" {...line} />
      <path d="M12 13v3.1" {...line} />
      <path d="M9.3 16.1h5.4" {...line} />
      <path d="M7.7 21.3h8.6a1.2 1.2 0 0 0 0-2.4H7.7a1.2 1.2 0 0 0 0 2.4Z" {...line} />
    </svg>
  );
}

/** Canchas: pin de mapa con una cancha completa adentro. */
export function IconPinPitch({ size = 40 }: IconProps) {
  return (
    <svg aria-hidden="true" height={size} viewBox="0 0 24 24" width={size}>
      <path d="M12 22c4.5-4.2 6.9-8.1 6.9-11.2a6.9 6.9 0 1 0-13.8 0C5.1 13.9 7.5 17.8 12 22Z" {...line} />
      {/* La cancha con su linea de mitad y su circulo central: sin eso es solo un pin. */}
      <rect height="6.8" rx="0.9" width="9.5" x="7.25" y="7" {...line} strokeWidth={1.5} />
      <path d="M12 7v6.8" {...line} strokeWidth={1.5} />
      <circle cx="12" cy="10.4" r="1.7" {...line} strokeWidth={1.5} />
    </svg>
  );
}

/** Profes y Escuelas: silbato de entrenador, de costado. */
export function IconWhistle({ size = 40 }: IconProps) {
  return (
    <svg aria-hidden="true" height={size} viewBox="0 0 24 24" width={size}>
      {/* La camara de aire redonda y el pito hacia la derecha: es lo que lo
          distingue de una lupa, que era como se leia antes. */}
      <circle cx="9.3" cy="14.1" r="4.9" {...line} />
      <circle cx="8.1" cy="13.7" r="1.5" {...line} />
      <path d="M13.4 10.7h5.2a1.6 1.6 0 0 1 0 6.8h-3.4" {...line} />
      <path d="M9.3 9.2V7.7a2.1 2.1 0 0 1 2.1-2.1h1.9" {...line} />
    </svg>
  );
}

/** Tiendas: local con toldo. */
export function IconStorefront({ size = 40 }: IconProps) {
  return (
    <svg aria-hidden="true" height={size} viewBox="0 0 24 24" width={size}>
      <path d="M3.7 9.1 5.2 4.4a1.4 1.4 0 0 1 1.3-1h11a1.4 1.4 0 0 1 1.3 1l1.5 4.7" {...line} />
      <path d="M4.9 9.1h14.2" {...line} />
      <path d="M5.6 9.1v9.5a1.2 1.2 0 0 0 1.2 1.2h10.4a1.2 1.2 0 0 0 1.2-1.2V9.1" {...line} />
      <path d="M9.7 19.8v-4.6a1 1 0 0 1 1-1h2.6a1 1 0 0 1 1 1v4.6" {...line} />
    </svg>
  );
}
