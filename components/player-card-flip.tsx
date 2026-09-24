"use client";

import { useEffect, useRef, useState } from "react";

/**
 * La carta del jugador, con vuelta.
 *
 * Por que vive en su propio archivo: `arena-experience.tsx` esta contra su tope de tamano (270.000
 * bytes) y ya no admite marcado nuevo. Sacar esta pieza aca ademas la deja aislada para poder
 * animarla sin arrastrar todo el panel del club.
 *
 * Por que gira: la carta de adelante es "la ficha" -- sirve para presumir. El dorso es lo que se
 * comparte entre companeros: la cara y el numero, nada mas. Son dos usos distintos y por eso son
 * dos caras distintas, no adornos.
 *
 * Detalles que parecen chicos y no lo son:
 *  - El giro se dispara con clic, con Enter y con espacio. Si solo respondiera al clic, quien navega
 *    con teclado no podria ver el dorso.
 *  - Con `prefers-reduced-motion` el giro es instantaneo: hay gente a la que el movimiento 3D le
 *    marea de verdad, y la animacion no es el punto.
 *  - El dorso es HTML y no una imagen: pesa nada, se ajusta a cualquier pantalla y no hay que
 *    generar un segundo archivo cada vez que se abre la carta.
 */
export function PlayerCardFlip({
  cardUrl,
  dorsal,
  foto,
  nombre,
  ovr,
  rasgo
}: {
  cardUrl: string;
  dorsal: number | string;
  foto: string;
  nombre: string;
  ovr: number;
  rasgo: string;
}) {
  const [girada, setGirada] = useState(false);

  /*
    El PRIMER giro es automatico, para que se vea que la carta tiene dorso: sin eso, casi nadie
    descubre que se puede dar vuelta. Despues vuelve sola a la cara principal.

    Si el jugador la toca antes de que le toque, el automatico se APAGA: nadie quiere que la carta
    se mueva sola mientras la esta mirando. Por eso se cancelan los dos relojes y no solo el que
    falta: si quedara vivo el de vuelta, la carta volveria sola despues de un giro manual.

    Con menos movimiento pedido en el sistema, el cambio de cara igual ocurre: el CSS le saca la
    animacion, nada mas. El giro automatico aca informa, no adorna.
  */
  const mandoElUsuario = useRef(false);
  const relojes = useRef<number[]>([]);

  useEffect(() => {
    const mostrarDorso = window.setTimeout(() => {
      if (!mandoElUsuario.current) setGirada(true);
    }, 2400);

    const volverAlFrente = window.setTimeout(() => {
      if (!mandoElUsuario.current) setGirada(false);
    }, 5200);

    relojes.current = [mostrarDorso, volverAlFrente];
    return () => {
      window.clearTimeout(mostrarDorso);
      window.clearTimeout(volverAlFrente);
    };
  }, []);

  const iniciales = (nombre || "?").trim().slice(0, 2).toUpperCase();

  const girar = () => {
    mandoElUsuario.current = true;
    relojes.current.forEach((reloj) => window.clearTimeout(reloj));
    setGirada((valor) => !valor);
  };

  return (
    <div className="carta-voltea">
      <div
        aria-label={girada ? "Ver la carta de adelante" : "Ver el dorso de la carta"}
        aria-pressed={girada}
        className={`carta-voltea__cuerpo${girada ? " is-girada" : ""}`}
        onClick={girar}
        onKeyDown={(evento) => {
          if (evento.key === "Enter" || evento.key === " ") {
            evento.preventDefault();
            girar();
          }
        }}
        role="button"
        tabIndex={0}
      >
        {/* Cara de adelante: la misma imagen que se comparte. */}
        <div className="carta-voltea__cara">
          {cardUrl ? (
            <img alt={`Carta de ${nombre}`} className="carta-voltea__imagen" src={cardUrl} />
          ) : (
            <p className="carta-voltea__cargando">Armando la carta...</p>
          )}
          <span aria-hidden="true" className="carta-voltea__brillo" />
        </div>

        {/* Dorso: para compartir entre companeros. La cara y el numero. */}
        <div className="carta-voltea__cara carta-voltea__cara--atras carta-dorso">
          <span aria-hidden="true" className="carta-dorso__numero">
            {dorsal}
          </span>
          <div className="carta-dorso__cara">
            {foto ? <img alt="" src={foto} /> : <b>{iniciales}</b>}
          </div>
          <div className="carta-dorso__pie">
            <b>{nombre}</b>
            <em>
              {ovr} OVR · {rasgo}
            </em>
          </div>
          <span className="carta-dorso__pista">toca para volver</span>
        </div>
      </div>
    </div>
  );
}
