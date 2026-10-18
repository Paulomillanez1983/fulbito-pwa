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
  /*
    VOLVER A TOCAR LA PESTANA ACTIVA, CON UN DESTINO (18/10/2026).

    Hasta ahora, tocar la pestana en la que ya estabas solo subia la pantalla al principio. Para
    Canchas eso deja al dueno mirando el directorio cuando lo que quiere es su panel: la misma
    pestana tiene dos caras y no habia gesto para pasar de una a otra.

    El destino se declara desde afuera -la barra no sabe que existe "mis canchas"- y solo aplica a
    la pestana que ya esta activa. Si la pestana no declara destino, todo sigue igual que antes.
  */
  reselectHref?: Partial<Record<T, string>>;
};

export function GameTopbar({ adminNotifications, onHome, sourceLabel, userMenu }: GameTopbarProps) {
  /*
   * DE DONDE VIENEN LOS DATOS, DICHO CON COLOR Y NO SOLO CON LA PALABRA.
   *
   * `sourceLabel` vale "Online" cuando los datos salen de Supabase y "Demo" cuando son de ejemplo
   * (lo decide `arena-experience.tsx`). O sea: SI CUMPLE UNA FUNCION -avisa si lo que se ve es real-,
   * asi que no se saca.
   *
   * Lo que estaba mal es el color: el `small` era verde SIEMPRE por hoja de estilo, asi que decir
   * "Demo" se veia igual de verde -y de sano- que decir "Online". El color contradecia el texto. Ahora
   * el estado viaja en una clase y el verde queda solo para lo que de verdad esta en vivo; el modo de
   * ejemplo se pinta en ambar, que es el color con el que el resto de la app ya dice "ojo con esto".
   */
  const enVivo = sourceLabel === "Online";
  return (
    <header className="game-topbar">
      <button className="game-brand" onClick={onHome} type="button">
        <img alt="" className="game-brand__logo" height={48} src="/assets/icon.svg" width={48} />
        <span>
          <strong>Fulbito Arena</strong>
          <small className={enVivo ? "is-online" : "is-demo"}>{sourceLabel}</small>
        </span>
      </button>
      {userMenu}
      {adminNotifications}
    </header>
  );
}

export function GameTabbar<T extends string>({ active, getItemClassName, items, onSelect, reselectHref }: GameTabbarProps<T>) {
  return (
    <nav className="game-tabbar" aria-label="Navegacion principal">
      {items.map((item) => {
        const Icon = item.icon;
        const destinoAlRepetir = active === item.id ? reselectHref?.[item.id] : undefined;
        return (
          <button
            aria-current={active === item.id ? "page" : undefined}
            aria-label={item.soloIcono ? item.label : undefined}
            className={`${active === item.id ? "is-active" : ""} ${item.soloIcono ? "is-solo-icono" : ""} ${getItemClassName?.(item) ?? ""}`.trim()}
            key={item.id}
            onClick={() => {
              if (destinoAlRepetir) {
                window.location.assign(destinoAlRepetir);
                return;
              }
              onSelect(item.id);
            }}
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
