"use client";

import { useState } from "react";
import { Flag, MapPinned, Share2, Shield, Trophy } from "lucide-react";

export function FirstRunTutorial({ onClose }: { onClose: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const steps = [
    { icon: <Flag size={18} />, title: "Amistoso", text: "Crea un partido, elegi equipo, fecha, hora y manda el desafio por WhatsApp." },
    { icon: <Trophy size={18} />, title: "Torneos", text: "Mira torneos vinculados o crea una liga por fechas con equipos, fixture y tabla." },
    { icon: <Shield size={18} />, title: "Equipo", text: "Entra a la canchita 5vs5, toca jugadores, mira cards y compartilas." },
    { icon: <MapPinned size={18} />, title: "Canchas", text: "Busca sedes, registra una cancha o promociona escuelas deportivas." },
    { icon: <Share2 size={18} />, title: "Compartir", text: "Las cards, plantillas, partidos e invitaciones ayudan a mover Fulbito por redes." }
  ];
  return (
    <section className={`first-run-tutorial ${expanded ? "is-expanded" : ""}`.trim()} aria-label="Tutorial de primer uso">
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
}
