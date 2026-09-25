"use client";

/**
 * EL CONTROL DE DENSIDAD
 *
 * Va con los controles de cada lista, que es donde molesta o ayuda: no en una pantalla de
 * preferencias que nadie visita. La eleccion es una sola para todo el panel y se recuerda.
 *
 * POR QUE EL PRIMER DIBUJO ES SIEMPRE EL NEUTRO
 *
 * El estado arranca en el modo neutro, igual que en el servidor, asi que el primer dibujo de los
 * dos lados coincide y no hay error de hidratacion. La eleccion guardada se lee despues, en el
 * efecto. Que no se vea el salto lo garantiza el guion del encabezado (`lib/densidad.ts`), que
 * aplica el atributo antes del primer pintado.
 *
 * Si el almacenamiento esta bloqueado, se pierde recordar la eleccion y nada mas: el modo elegido
 * sigue funcionando mientras la pantalla este abierta.
 */

import { useEffect, useState } from "react";

import { atributoDeDensidad, claveDeDensidad, densidadDe, descripcionDeDensidad, densidades, nombreDeDensidad, type Densidad } from "@/lib/densidad";

function aplicar(densidad: Densidad) {
  document.documentElement.setAttribute(atributoDeDensidad, densidad);
}

export function DensidadDeLaLista() {
  const [densidad, setDensidad] = useState<Densidad>(densidadDe(null));

  useEffect(() => {
    let guardada: string | null = null;
    try {
      guardada = window.localStorage.getItem(claveDeDensidad);
    } catch {
      guardada = null;
    }
    const elegida = densidadDe(guardada);
    setDensidad(elegida);
    aplicar(elegida);
  }, []);

  function elegir(valor: Densidad) {
    setDensidad(valor);
    aplicar(valor);
    try {
      window.localStorage.setItem(claveDeDensidad, valor);
    } catch {
      // Sin almacenamiento la eleccion no se recuerda, pero la pantalla queda como se pidio.
    }
  }

  return (
    <label className="admin-field admin-field--en-linea">
      <span className="admin-field__nombre">Densidad</span>
      <select
        aria-label="Densidad de la lista"
        onChange={(evento) => elegir(densidadDe(evento.target.value))}
        value={densidad}
      >
        {densidades.map((valor) => (
          <option key={valor} title={descripcionDeDensidad[valor]} value={valor}>
            {nombreDeDensidad[valor]}
          </option>
        ))}
      </select>
    </label>
  );
}
