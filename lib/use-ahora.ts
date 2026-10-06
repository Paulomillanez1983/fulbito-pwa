"use client";

import { useEffect, useMemo, useState } from "react";
import { proximoPartido, type PartidoConEstado } from "@/lib/estado-de-partido";

/**
 * LA HORA DEL NAVEGADOR, SOLO DESPUES DE MONTAR.
 *
 * POR QUE NO SE PUEDE LEER LA HORA DIRECTAMENTE DURANTE EL DIBUJADO
 *
 * En un componente de cliente el primer dibujado ocurre DOS veces: una en el servidor, para armar el
 * HTML que se manda, y otra en el navegador, al hidratar. Si en ese primer dibujado se mirara la hora,
 * el servidor y el navegador podrian no coincidir —y no hace falta que esten muy lejos: basta un
 * partido cerca del limite de los dos dias que separa "programado" de "sin resultado"— y React
 * descarta TODO el HTML del servidor y lo vuelve a dibujar. Ese es el error `#418`, y en este proyecto
 * ya paso una vez y costo meses encontrarlo.
 *
 * COMO SE EVITA
 *
 * Arranca en `null`, que quiere decir "todavia no se la hora". Con eso el primer dibujado es identico
 * en los dos lados, y el valor real llega apenas monta. El costo es que lo que dependa de la fecha
 * aparece un instante despues; el beneficio es que no puede romper la hidratacion.
 *
 * POR QUE VIVE ACA Y NO EN LAS PANTALLAS
 *
 * `components/arena-experience.tsx` tiene un tope de tamano que el proyecto vigila con una prueba, y
 * que tiene que seguir bajando. Esto es lo mismo para la pantalla de la app y para la tabla de la liga:
 * repetirlo en cada una es engordar las dos.
 */
export function useAhora(): number | null {
  const [ahora, setAhora] = useState<number | null>(null);

  useEffect(() => {
    setAhora(Date.now());
  }, []);

  return ahora;
}

/**
 * El proximo partido QUE DE VERDAD VIENE, o null si no queda ninguno por jugar.
 *
 * Envuelve las dos cosas que un componente de cliente necesita juntas y que no puede hacer durante el
 * primer dibujado: saber la hora, y elegir por fecha. Poner el `useMemo` aca y no en la pantalla es a
 * proposito: `components/arena-experience.tsx` tiene un tope de tamano que una prueba vigila.
 */
export function useProximoPartido<T extends PartidoConEstado>(partidos: T[]): T | null {
  const ahora = useAhora();
  return useMemo(() => (ahora === null ? null : proximoPartido(partidos, ahora)), [partidos, ahora]);
}
