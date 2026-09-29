"use client";

import { useEffect, useState } from "react";
import type { PuntoReferencia } from "@/components/professors-map";
import { ProfessorsMap } from "@/components/professors-map";
import { RADIO_LISTA_KM, type PublicProfessor } from "@/lib/professors";

/** Lo mismo que pregunta el directorio: un poco mas alla del circulo que se dibuja. */
const RADIO_REFERENCIAS_KM = 30;

/**
 * El mapa de la pagina publica de un profe.
 *
 * Es el mismo mapa del directorio —mismo estilo, mismo agrupado, misma atribucion— pero abierto
 * mirando UN punto: donde ese profe da las clases. No hay "tu ubicacion" porque quien entra no
 * vino a buscar cerca suyo, vino a ver a esta persona.
 *
 * Los puntos de referencia (escuelas, predios, clubes del barrio, de OpenStreetMap) van aca con
 * mas razon que en el directorio: una ficha sola en un mapa vacio no dice nada, y saber que da
 * clases a tres cuadras de la escuela del barrio si. Es lo que convierte una chinche perdida en
 * una ubicacion que se entiende.
 *
 * Es un componente de cliente y no de servidor porque el mapa ya lo es (WebGL en el navegador) y
 * porque Overpass se pide desde el cliente: la ruta /api/reference-points cachea por zona, asi que
 * cien visitas a la misma ficha generan un pedido, no cien.
 */
export function ProfessorOwnMap({ professor }: { professor: PublicProfessor }) {
  const [referencias, setReferencias] = useState<PuntoReferencia[]>([]);
  const lat = typeof professor.latitude === "number" ? professor.latitude : null;
  const lng = typeof professor.longitude === "number" ? professor.longitude : null;

  useEffect(() => {
    if (lat === null || lng === null) return;
    let active = true;
    const consulta = new URLSearchParams({
      lat: String(lat),
      lng: String(lng),
      km: String(RADIO_REFERENCIAS_KM)
    });
    (async () => {
      try {
        const respuesta = await fetch(`/api/reference-points?${consulta.toString()}`);
        if (!respuesta.ok) throw new Error(`Respondio ${respuesta.status}`);
        const datos = await respuesta.json();
        if (active) setReferencias(Array.isArray(datos?.puntos) ? datos.puntos : []);
      } catch {
        // Sin puntos de referencia el mapa sigue sirviendo: muestra el punto y el barrio.
        if (active) setReferencias([]);
      }
    })();
    return () => {
      active = false;
    };
  }, [lat, lng]);

  // Sin coordenadas no hay mapa que mostrar. No es un error: el profe cargo la ficha sin ubicacion
  // (el paso es opcional), y la pantalla ya avisa que no aparece en el mapa.
  if (lat === null || lng === null) return null;

  return (
    <ProfessorsMap
      foco={{ latitude: lat, longitude: lng }}
      professors={[professor]}
      radioListaKm={RADIO_LISTA_KM}
      referencias={referencias}
      /* La ficha que se esta mirando: es lo que hace que el mapa diga "Donde queda" en un club o una
         federacion, y "Donde dan las clases" en un profe. */
      tipo={professor.kind}
      userLocation={null}
      zonaKm={RADIO_LISTA_KM}
    />
  );
}
