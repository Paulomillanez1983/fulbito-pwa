"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Flag, MapPinned, Share2, Shield, Trophy } from "lucide-react";

/**
 * LA GUIA RAPIDA NO SE PODIA CERRAR (26/10/2026).
 *
 * Medido en el telefono y en el navegador, con una cuenta nueva:
 *
 *   1. `.first-run-tutorial__panel` tenia `pointer-events: none`. Los botones "Omitir" y "Entendido"
 *      existian, se veian, y NINGUN clic les llegaba. El unico cierre era por codigo, y no habia otro.
 *   2. El panel se dibujaba con `position: fixed` dentro de `.game-app-shell`. Ese contenedor tiene
 *      `overflow-x: clip`, asi que el panel quedaba anclado a la caja del shell y no al viewport: en una
 *      ventana de 1229 px CSS solo se veia su borde izquierdo y los botones caian fuera de la pantalla.
 *   3. Sin poder cerrarla, `fulbito:first-run-tutorial:v1` nunca se guardaba en `localStorage`: la guia
 *      volvia a aparecer en CADA carga. Un usuario nuevo quedaba encerrado en el tutorial.
 *
 * LA SALIDA ES LA MAS SIMPLE QUE ELIMINA LAS TRES CAUSAS A LA VEZ:
 *
 *   - El panel se monta en `document.body` por portal. Un `position: fixed` fuera del shell no hereda
 *     ni el recorte ni la caja de nadie: se mide contra la ventana, que es lo que siempre quiso ser.
 *   - Los botones vuelven a recibir el clic (`pointer-events: auto` en la hoja de estilos, y el
 *     contenedor queda `pointer-events: none` para no tapar la pantalla de atras).
 *   - `Escape` y el clic fuera del panel tambien cierran: tres formas de salir, ninguna obligatoria.
 *
 * NO SE CAMBIA EL TEXTO NI EL ORDEN DE LOS PASOS: es el mismo tutorial, ahora usable.
 */
export function FirstRunTutorial({ onClose }: { onClose: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const [montado, setMontado] = useState(false);

  /* El portal necesita `document`. Montarlo recien despues del primer efecto evita romper el render
     del servidor, que no tiene DOM. */
  useEffect(() => setMontado(true), []);

  useEffect(() => {
    function alTeclear(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    }
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [onClose]);

  const steps = [
    { icon: <Flag size={18} />, title: "Amistoso", text: "Crea un partido, elegi equipo, fecha, hora y manda el desafio por WhatsApp." },
    { icon: <Trophy size={18} />, title: "Torneos", text: "Mira torneos vinculados o crea una liga por fechas con equipos, fixture y tabla." },
    { icon: <Shield size={18} />, title: "Equipo", text: "Entra a la canchita 5vs5, toca jugadores, mira cards y compartilas." },
    { icon: <MapPinned size={18} />, title: "Canchas", text: "Busca sedes, registra una cancha o promociona escuelas deportivas." },
    { icon: <Share2 size={18} />, title: "Compartir", text: "Las cards, plantillas, partidos e invitaciones ayudan a mover Fulbito por redes." }
  ];

  const contenido = (
    <section
      aria-label="Tutorial de primer uso"
      aria-modal="false"
      className={`first-run-tutorial ${expanded ? "is-expanded" : ""}`.trim()}
      onClick={(event) => {
        /* Clic en el fondo (fuera del panel): cierra. El contenedor no recibe el puntero de la pagina
           de atras, asi que esto solo se dispara cuando el clic cae en el propio contenedor. */
        if (event.target === event.currentTarget) onClose();
      }}
      role="dialog"
    >
      <div className={`first-run-tutorial__panel ${expanded ? "is-expanded" : ""}`.trim()}>
        <header>
          <span>Guia rapida</span>
          <strong>Como usar Fulbito</strong>
          <button onClick={onClose} type="button">Omitir</button>
        </header>
        <button className="first-run-tutorial__expand" onClick={() => setExpanded(true)} type="button">Ver guia</button>
        <div className="first-run-tutorial__steps">
          {steps.map((step, index) => (
            <article key={step.title}>
              <b>{index + 1}</b>
              <span>{step.icon}</span>
              <div>
                <strong>{step.title}</strong>
                <small>{step.text}</small>
              </div>
            </article>
          ))}
        </div>
        <button className="first-run-tutorial__done" onClick={onClose} type="button">Entendido</button>
      </div>
    </section>
  );

  if (!montado) return contenido;
  return createPortal(contenido, document.body);
}
