"use client";

import { BadgePercent, ChevronRight, Handshake, Trophy } from "lucide-react";
import { IconPinPitch, IconWhistle } from "@/components/mode-card-icons";

/**
 * Las tarjetas grandes de la pantalla de inicio.
 *
 * Por que existe este archivo: las mismas cuatro tarjetas estaban escritas DOS
 * veces, una en `home-boot-shell.tsx` (la home sin sesion) y otra en
 * `arena-experience-loader.tsx` (el arranque de la app). Con el markup duplicado
 * alcanza con tocar una para que las dos pantallas empiecen a verse distinto —
 * que es exactamente lo que pasaba. Con una sola definicion, la UI es la misma
 * entre por donde se entre.
 *
 * Cada pantalla decide el comportamiento (link o boton con callback) y este
 * componente decide como se ve.
 */

export type ModeCardKey = "friendly" | "tournament" | "venues" | "professors" | "stores";

export type ModeCardEntry = {
  key: ModeCardKey;
  /** Si viene, la tarjeta es un link. */
  href?: string;
  /** Si viene, la tarjeta es un boton. */
  onClick?: () => void;
  disabled?: boolean;
  /** Texto que reemplaza al nombre mientras se resuelve, por ejemplo "Entrando". */
  pendingLabel?: string;
};

type ModeCardDefinition = {
  name: string;
  hint: string;
  tone: "teal" | "gold" | "green" | "purple" | "magenta";
  /** Ocupa las dos columnas: se usa para la tarjeta que cierra la grilla. */
  wide?: boolean;
  /** Todavia no tiene a donde llevar. */
  soon?: boolean;
};

const modeCardCatalog: Record<ModeCardKey, ModeCardDefinition> = {
  friendly: { name: "Amistoso", hint: "Jugá ya", tone: "teal" },
  tournament: { name: "Torneos", hint: "Competí", tone: "gold" },
  venues: { name: "Canchas", hint: "Publicitá tu complejo", tone: "green" },
  professors: { name: "Profes y Escuelas", hint: "Escuelas y DTs", tone: "purple" },
  // Todavia no hay seccion de tiendas en la app. La tarjeta existe y se ve
  // terminada, pero marcada como proximamente en vez de mandar a un link roto:
  // un link que no lleva a ningun lado se lee como bug.
  stores: { name: "Tiendas y otros descuentos", hint: "Próximamente", tone: "magenta", wide: true, soon: true }
};

/**
 * El tamano es mas grande que el de un icono comun: en la maqueta el icono es el
 * protagonista de la tarjeta, no un detalle al lado del texto.
 */
const iconSize = 32;

function ModeCardIcon({ cardKey }: { cardKey: ModeCardKey }) {
  switch (cardKey) {
    case "friendly":
      return <Handshake aria-hidden="true" size={iconSize} strokeWidth={1.7} />;
    case "tournament":
      return <Trophy aria-hidden="true" size={iconSize} strokeWidth={1.7} />;
    case "venues":
      return <IconPinPitch size={iconSize} />;
    case "professors":
      return <IconWhistle size={iconSize} />;
    case "stores":
      return <BadgePercent aria-hidden="true" size={iconSize} strokeWidth={1.7} />;
    default:
      return null;
  }
}

function ModeCardBody({ cardKey, entry }: { cardKey: ModeCardKey; entry: ModeCardEntry }) {
  const definition = modeCardCatalog[cardKey];
  return (
    <>
      <span className="hero-mode-card__icon">
        <ModeCardIcon cardKey={cardKey} />
      </span>
      <span className="hero-mode-card__body">
        <strong className="hero-mode-card__name">{entry.pendingLabel ?? definition.name}</strong>
        <small className="hero-mode-card__hint">{definition.hint}</small>
      </span>
      {definition.soon ? null : <ChevronRight aria-hidden="true" className="hero-mode-card__chevron" size={16} />}
    </>
  );
}

export function ModeCardGrid({ entries }: { entries: ModeCardEntry[] }) {
  return (
    <div className="hero-mode-cards">
      {entries.map((entry) => {
        const definition = modeCardCatalog[entry.key];
        const className = [
          "hero-mode-card",
          `is-${definition.tone}`,
          definition.wide ? "is-wide" : "",
          definition.soon ? "is-soon" : "",
          entry.pendingLabel ? "is-pending" : ""
        ]
          .filter(Boolean)
          .join(" ");

        // Sin destino y sin accion no se puede tocar: se dibuja como bloque para
        // que no quede un boton que no hace nada.
        if (definition.soon || (!entry.href && !entry.onClick)) {
          return (
            <div aria-disabled="true" className={className} key={entry.key}>
              <ModeCardBody cardKey={entry.key} entry={entry} />
            </div>
          );
        }

        if (entry.href) {
          return (
            <a className={className} href={entry.href} key={entry.key}>
              <ModeCardBody cardKey={entry.key} entry={entry} />
            </a>
          );
        }

        return (
          <button className={className} disabled={entry.disabled} key={entry.key} onClick={entry.onClick} type="button">
            <ModeCardBody cardKey={entry.key} entry={entry} />
          </button>
        );
      })}
    </div>
  );
}
