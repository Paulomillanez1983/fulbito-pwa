"use client";

import { Camera, MapPinned, MessageCircle, Search } from "lucide-react";

export function VenuesPitchHero() {
  return (
    <section className="venues-pitch-hero" aria-label="Canchas Fulbito">
      <div className="venues-pitch-hero__field" aria-hidden="true">
        <span className="venues-pitch-hero__goal venues-pitch-hero__goal--left" />
        <span className="venues-pitch-hero__goal venues-pitch-hero__goal--right" />
        <span className="venues-pitch-hero__box venues-pitch-hero__box--left" />
        <span className="venues-pitch-hero__box venues-pitch-hero__box--right" />
        <span className="venues-pitch-hero__midline" />
        <span className="venues-pitch-hero__circle" />
      </div>

      <div className="venues-pitch-hero__center">
        <span>Alta de sede</span>
        <h1>Canchas</h1>
        <p>Mapa, fotos, precios y contacto directo para jugar o mostrar tu sede en Fulbito.</p>
      </div>

      <div className="venues-pitch-hero__plays" aria-label="Acciones de canchas">
        <span className="venues-pitch-hero__play venues-pitch-hero__play--search">
          <Search size={16} />
          Buscar canchas
        </span>
        <span className="venues-pitch-hero__play venues-pitch-hero__play--photos">
          <Camera size={16} />
          Mira fotos
        </span>
        <span className="venues-pitch-hero__play venues-pitch-hero__play--whatsapp">
          <MessageCircle size={16} />
          Consulta por WhatsApp
        </span>
        <span className="venues-pitch-hero__play venues-pitch-hero__play--register">
          <MapPinned size={16} />
          Registra tu sede
        </span>
      </div>
    </section>
  );
}
