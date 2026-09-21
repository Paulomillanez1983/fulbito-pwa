"use client";

import { ChevronRight } from "lucide-react";
import { IconPinPitch, IconSoccerBall, IconStorefront, IconTrophyCup, IconWhistle } from "@/components/mode-card-icons";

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
  // Tiendas ya tiene seccion: el directorio de comercios del barrio con los
  // descuentos vigentes. Se saca `soon`, asi la tarjeta navega y muestra la flecha
  // como las otras cuatro; antes era el unico bloque de la grilla que no llevaba a
  // ningun lado.
  // El nombre es corto a pedido de Fulbito: "Tiendas". El subtitulo sigue el patron de
  // las otras cuatro tarjetas, que son acciones (Juga ya, Competi, Publicita tu
  // complejo): aca la accion es comprar y vender.
  stores: { name: "Tiendas", hint: "Comprá y vendé", tone: "magenta", wide: true }
};

/**
 * El icono tiene que ocupar el halo, no flotar adentro. Medido: con 40px dentro
 * del circulo de 64px quedaba en 63% y se veia un aire de 12px por lado, que es
 * justo lo que hacia que las tarjetas se vieran pobres al lado de la maqueta.
 * Con 48px queda en 75%, que es la proporcion de la maqueta.
 */
const iconSize = 48;
/** La tarjeta ancha tiene el circulo mas chico: 52px, asi que el icono baja. */
const wideIconSize = 40;

function ModeCardIcon({ cardKey, wide }: { cardKey: ModeCardKey; wide?: boolean }) {
  const size = wide ? wideIconSize : iconSize;
  switch (cardKey) {
    case "friendly":
      return <IconSoccerBall size={size} />;
    case "tournament":
      return <IconTrophyCup size={size} />;
    case "venues":
      return <IconPinPitch size={size} />;
    case "professors":
      return <IconWhistle size={size} />;
    case "stores":
      return <IconStorefront size={size} />;
    default:
      return null;
  }
}

function ModeCardBody({ cardKey, entry }: { cardKey: ModeCardKey; entry: ModeCardEntry }) {
  const definition = modeCardCatalog[cardKey];
  return (
    <>
      <span className="hero-mode-card__icon">
        <ModeCardIcon cardKey={cardKey} wide={definition.wide} />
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
