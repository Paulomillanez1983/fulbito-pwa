"use client";

import { LocateFixed, MapPinned, Plus } from "lucide-react";

type VenuesEmptyMapPromptProps = {
  onRegisterVenue: () => void;
  onUseLocation: () => void;
};

export function VenuesEmptyMapPrompt({ onRegisterVenue, onUseLocation }: VenuesEmptyMapPromptProps) {
  return (
    <section className="venue-map-empty-prompt" aria-label="Mapa de canchas pendiente">
      <span>
        <MapPinned size={22} />
      </span>
      <div>
        <strong>El mapa se activa con sedes reales</strong>
        <p>Cuando haya canchas cargadas, aca aparecen los pines, fotos, precios y contacto directo.</p>
      </div>
      <div>
        <button onClick={onUseLocation} type="button">
          <LocateFixed size={16} />
          Buscar por zona
        </button>
        <button onClick={onRegisterVenue} type="button">
          <Plus size={16} />
          Registrar sede
        </button>
      </div>
    </section>
  );
}
