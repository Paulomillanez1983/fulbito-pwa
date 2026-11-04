"use client";

/*
 * EmptyState, mudada de components/arena-experience.tsx para bajar el peso de esa pantalla
 * (tope de 270.000 bytes). Se movio VERBATIM, sin retocar una linea: los imports de abajo son los que
 * el bloque ya usaba adentro del archivo grande, repetidos para que compile solo.
 */

import type { CSSProperties, FormEvent, ReactNode } from "react";

export function EmptyState({
  icon,
  title,
  children,
  action
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="empty-arena-state">
      <span>{icon}</span>
      <div>
        <strong>{title}</strong>
        <p>{children}</p>
        {action ? <div className="empty-arena-state__accion">{action}</div> : null}
      </div>
    </section>
  );
}
