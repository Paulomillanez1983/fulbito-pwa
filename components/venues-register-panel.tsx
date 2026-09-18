"use client";

import type { ReactNode } from "react";
import { ChevronDown, MapPinned } from "lucide-react";

type VenuesRegisterPanelProps = {
  children: ReactNode;
  open: boolean;
  onToggle: () => void;
};

export function VenuesRegisterPanel({ children, open, onToggle }: VenuesRegisterPanelProps) {
  return (
    <section className={`venue-register-panel ${open ? "is-open" : "is-collapsed"}`}>
      <button aria-expanded={open} onClick={onToggle} type="button">
        <span>
          <MapPinned size={18} />
          Registrar una cancha
        </span>
        <ChevronDown className={open ? "is-open" : ""} size={18} />
      </button>
      {open ? children : (
        <div className="venue-register-panel__preview">
          <p>Alta guiada para publicar una sede real desde tu cuenta, sin pedir permisos internos.</p>
          <ol>
            <li><b>1</b><span>Nombre y barrio</span></li>
            <li><b>2</b><span>Maps y WhatsApp</span></li>
            <li><b>3</b><span>Fotos y precios</span></li>
          </ol>
        </div>
      )}
    </section>
  );
}
