"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

type GameTabItem<T extends string> = {
  id: T;
  label: string;
  icon: LucideIcon;
  /**
   * La pestaña va SOLO con el icono, sin texto.
   *
   * Es para las dos que tienen que reconocerse de un vistazo —Canchas y Profes— y va acompañado de un
   * color propio en el CSS. La etiqueta no se borra: sigue en `label` para el lector de pantalla y
   * para el `aria-label`, asi que la pestaña no pierde su nombre por quedarse sin texto visible.
   */
  soloIcono?: boolean;
};

type GameTopbarProps = {
  /**
   * Accesos fijos de la barra de arriba, antes del menu del usuario.
   *
   * Es un hueco aparte y no parte del menu del usuario porque no es del usuario: es un destino de
   * la app -hoy la tienda- y tiene que estar a un toque desde cualquier pantalla, no escondido
   * adentro de un desplegable.
   */
  actions?: ReactNode;
  adminNotifications?: ReactNode;
  onHome: () => void;
  sourceLabel: string;
  userMenu: ReactNode;
};

type GameTabbarProps<T extends string> = {
  active: T;
  getItemClassName?: (item: GameTabItem<T>) => string;
  items: readonly GameTabItem<T>[];
  onSelect: (id: T) => void;
};

export function GameTopbar({ actions, adminNotifications, onHome, sourceLabel, userMenu }: GameTopbarProps) {
  return (
    <header className="game-topbar">
      <button className="game-brand" onClick={onHome} type="button">
        <img alt="" className="game-brand__logo" height={48} src="/assets/icon.svg" width={48} />
        <span>
          <strong>Fulbito Arena</strong>
          <small>{sourceLabel}</small>
        </span>
      </button>
      {actions}
      {userMenu}
      {adminNotifications}
    </header>
  );
}

export function GameTabbar<T extends string>({ active, getItemClassName, items, onSelect }: GameTabbarProps<T>) {
  return (
    <nav className="game-tabbar" aria-label="Navegacion principal">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <button
            aria-current={active === item.id ? "page" : undefined}
            aria-label={item.soloIcono ? item.label : undefined}
            className={`${active === item.id ? "is-active" : ""} ${item.soloIcono ? "is-solo-icono" : ""} ${getItemClassName?.(item) ?? ""}`.trim()}
            key={item.id}
            onClick={() => onSelect(item.id)}
            type="button"
          >
            <Icon size={item.soloIcono ? 30 : 19} />
            {item.soloIcono ? null : <span>{item.label}</span>}
          </button>
        );
      })}
    </nav>
  );
}
