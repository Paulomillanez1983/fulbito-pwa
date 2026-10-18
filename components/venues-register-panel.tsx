"use client";

import type { ReactNode } from "react";
import { ChevronDown, MapPinned } from "lucide-react";

type VenuesRegisterPanelProps = {
  children: ReactNode;
  open: boolean;
  onToggle: () => void;
  /*
    EL TITULO DEPENDE DE QUIEN MIRA (18/10/2026).

    "Registrar una cancha" es la frase de quien todavia no tiene ninguna: se registra en Fulbito.
    Para el dueno que ya tiene siete, la accion es otra -sumar una mas a las suyas-, y decirle
    "registrar" lo hace dudar de si esta creando una cuenta nueva o agregando una sede.

    Se resuelve con una prop y no con dos componentes: el panel es el mismo, cambia la palabra.
  */
  yaTieneCanchas?: boolean;
};

export function VenuesRegisterPanel({ children, open, onToggle, yaTieneCanchas = false }: VenuesRegisterPanelProps) {
  return (
    <section className={`venue-register-panel ${open ? "is-open" : "is-collapsed"}`}>
      <button aria-expanded={open} onClick={onToggle} type="button">
        <span>
          <MapPinned size={18} />
          {yaTieneCanchas ? "Agregar cancha" : "Registrar una cancha"}
        </span>
        <ChevronDown className={open ? "is-open" : ""} size={18} />
      </button>
      {open ? children : (
        <div className="venue-register-panel__preview">
          <p>
            {yaTieneCanchas
              ? "Sumá otra sede a tu cuenta: nombre, barrio, WhatsApp, fotos y precios."
              : "Alta guiada para publicar una sede real desde tu cuenta, sin pedir permisos internos."}
          </p>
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
