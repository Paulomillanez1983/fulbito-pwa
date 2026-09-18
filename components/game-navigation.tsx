"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

type GameTabItem<T extends string> = {
  id: T;
  label: string;
  icon: LucideIcon;
};

type GameTopbarProps = {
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

export function GameTopbar({ adminNotifications, onHome, sourceLabel, userMenu }: GameTopbarProps) {
  return (
    <header className="game-topbar">
      <button className="game-brand" onClick={onHome} type="button">
        <img alt="" className="game-brand__logo" height={48} src="/assets/icon.svg" width={48} />
        <span>
          <strong>Fulbito Arena</strong>
          <small>{sourceLabel}</small>
        </span>
      </button>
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
            className={`${active === item.id ? "is-active" : ""} ${getItemClassName?.(item) ?? ""}`.trim()}
            key={item.id}
            onClick={() => onSelect(item.id)}
            type="button"
          >
            <Icon size={19} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
