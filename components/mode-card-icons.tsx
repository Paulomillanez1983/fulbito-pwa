/**
 * Iconos de las tarjetas del inicio.
 *
 * Los cinco se dibujan aca, en un solo lugar, con el mismo trazo.
 *
 * Ojo con dos trampas que ya costaron una iteracion, detectadas ampliando la
 * captura real en el navegador:
 * - Amistoso: la pelota chica con un pentagono diminuto se leia como la CABEZA
 *   de una persona sobre las manos. Ahora la pelota es mas grande y el pentagono
 *   se ve como pentagono.
 * - Canchas y Profes: un rectangulo con un circulo centrado se lee como CAMARA,
 *   no como cancha ni como silbato. La cancha ahora es apaisada y con areas, y
 *   el silbato va inclinado y con el agujero descentrado, que es lo que lo
 *   separa de una camara.
 *
 * Reglas del set: 24x24, solo linea, sin relleno, puntas redondeadas, trazo 1.8.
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
export function IconHandshakeBall({ size = 48 }: IconProps) {
  return (
    <svg aria-hidden="true" height={size} viewBox="0 0 24 24" width={size}>
      {/* Dos cosas que costaron una iteracion: el pentagono tiene que verse (si es
          diminuto la pelota parece una cabeza con cara) y la pelota tiene que
          quedar SEPARADA de las manos. Pegada al apaisado de abajo, el conjunto se
          lee como una persona de cuerpo entero. */}
      <circle cx="12" cy="3.3" r="3" {...line} strokeWidth={1.5} />
      <path d="M12 1.95 13.28 2.88 12.79 4.39 11.21 4.39 10.72 2.88Z" {...line} strokeWidth={1.1} />
      <g transform="translate(3.2 6) scale(0.76)">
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
export function IconTrophyCup({ size = 48 }: IconProps) {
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

/** Canchas: pin de mapa con una cancha apaisada adentro. */
export function IconPinPitch({ size = 48 }: IconProps) {
  return (
    <svg aria-hidden="true" height={size} viewBox="0 0 24 24" width={size}>
      <path d="M12 22c4.5-4.2 6.9-8.1 6.9-11.2a6.9 6.9 0 1 0-13.8 0C5.1 13.9 7.5 17.8 12 22Z" {...line} />
      {/* Apaisada y con la linea de mitad: un cuadrado con un circulo centrado es
          una camara. Se dejaron solo la linea y el circulo: las areas sumaban
          ruido a este tamaño y no agregaban legibilidad. */}
      <rect height="5.8" rx="0.7" width="11.4" x="6.3" y="7.4" {...line} strokeWidth={1.5} />
      <path d="M12 7.4v5.8" {...line} strokeWidth={1.5} />
      <circle cx="12" cy="10.3" r="1.45" {...line} strokeWidth={1.4} />
    </svg>
  );
}

/**
 * Profes y Escuelas: silbato de entrenador.
 *
 * Es el icono mas dificil del set y lleva dos intentos. Cualquier forma con un
 * circulo y un mango se lee como LUPA; cualquier rectangulo con un circulo
 * centrado se lee como CAMARA; y un contorno que se afina hacia un lado se lee
 * como ZAPATILLA. Lo que lo hace silbato es la combinacion: cuerpo redondo,
 * agujero DESCENTRADO (centrado seria la lente de una lupa), boquilla plana
 * hacia un costado y el anillo para colgarlo arriba.
 */
export function IconWhistle({ size = 48 }: IconProps) {
  return (
    <svg aria-hidden="true" height={size} viewBox="0 0 24 24" width={size}>
      <g transform="rotate(-8 12 12)">
        <circle cx="9.4" cy="13.8" r="4.7" {...line} />
        <circle cx="8.1" cy="12.9" r="1.55" {...line} strokeWidth={1.5} />
        <path d="M13.4 11.4h5.6a1.6 1.6 0 0 1 1.6 1.6v.6a1.6 1.6 0 0 1-1.6 1.6h-5.6" {...line} strokeWidth={1.7} />
        <circle cx="11.3" cy="6.7" r="1.5" {...line} strokeWidth={1.6} />
        <path d="M10.5 8.2 9.8 9.4" {...line} strokeWidth={1.5} />
      </g>
    </svg>
  );
}

/** Tiendas: local con toldo. */
export function IconStorefront({ size = 48 }: IconProps) {
  return (
    <svg aria-hidden="true" height={size} viewBox="0 0 24 24" width={size}>
      <path d="M3.7 9.1 5.2 4.4a1.4 1.4 0 0 1 1.3-1h11a1.4 1.4 0 0 1 1.3 1l1.5 4.7" {...line} />
      <path d="M4.9 9.1h14.2" {...line} />
      <path d="M5.6 9.1v9.5a1.2 1.2 0 0 0 1.2 1.2h10.4a1.2 1.2 0 0 0 1.2-1.2V9.1" {...line} />
      <path d="M9.7 19.8v-4.6a1 1 0 0 1 1-1h2.6a1 1 0 0 1 1 1v4.6" {...line} />
    </svg>
  );
}
