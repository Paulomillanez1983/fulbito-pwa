/**
 * Iconos de las tarjetas del inicio.
 *
 * Dos de ellos son dibujos propios porque el set generico de iconos no los
 * tiene: no existe un silbato, ni un pin de mapa con una cancha adentro, que son
 * los de la maqueta. El resto se toman del set.
 *
 * Todos comparten el mismo trazo (linea, sin relleno, puntas redondeadas) para
 * que se lean como una misma familia y no como iconos de dos origenes distintos.
 */

type IconProps = { size?: number };

const strokeProps = {
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  strokeWidth: 1.7
};

/** Canchas: pin de mapa con una cancha dibujada adentro. */
export function IconPinPitch({ size = 32 }: IconProps) {
  return (
    <svg aria-hidden="true" height={size} viewBox="0 0 24 24" width={size}>
      <path d="M12 21.4c4.3-4 6.6-7.7 6.6-10.7a6.6 6.6 0 1 0-13.2 0c0 3 2.3 6.7 6.6 10.7Z" {...strokeProps} />
      <rect height="6.2" rx="1.1" width="7" x="8.5" y="6.5" {...strokeProps} />
      <path d="M12 6.5v6.2" {...strokeProps} />
    </svg>
  );
}

/** Profes y Escuelas: silbato de entrenador. */
export function IconWhistle({ size = 32 }: IconProps) {
  return (
    <svg aria-hidden="true" height={size} viewBox="0 0 24 24" width={size}>
      <rect height="8.4" rx="4.2" width="13" x="3.5" y="9.1" {...strokeProps} />
      <circle cx="8.8" cy="13.3" r="2" {...strokeProps} />
      <path d="M13.5 9.3 16.1 5.4a1.5 1.5 0 0 1 2.5 1.7l-2.5 3.6" {...strokeProps} />
    </svg>
  );
}
