"use client";

import { VenueMap } from "@/components/venue-map";
import type { ArenaVenue } from "@/lib/types";

/**
 * El mapa de la ficha publica de una cancha.
 *
 * Es el mismo mapa del directorio —mismo estilo, mismo agrupamiento, misma atribucion— abierto
 * mirando UN punto: donde esta esa cancha. No hay "tu ubicacion" porque quien entra por un enlace no
 * vino a buscar cerca suyo, vino a ver esta cancha.
 *
 * Existe como componente de cliente y no se usa `VenueMap` directo desde la pagina por una razon
 * tecnica, no de gusto: la pagina es un componente de servidor y `onSelectVenue` es una funcion. Las
 * funciones no cruzan la frontera servidor/cliente, asi que la unica forma de pasar una es declararla
 * de este lado. Aca seleccionar no hace nada —la ficha ya muestra esa cancha— pero el mapa necesita
 * el prop igual.
 */
export function VenueOwnMap({ cancha }: { cancha: ArenaVenue }) {
  const lat = typeof cancha.latitude === "number" ? cancha.latitude : null;
  const lng = typeof cancha.longitude === "number" ? cancha.longitude : null;

  /* Sin coordenadas no hay mapa que mostrar, y no es un error: el mapa dibuja lo que sabe. Cuando el
     dueño cargue la direccion, aparece solo. */
  if (lat === null || lng === null) return null;

  return (
    <VenueMap
      foco={{ latitude: lat, longitude: lng }}
      onSelectVenue={() => {}}
      selectedVenueId={cancha.id}
      userLocation={null}
      venues={[{ ...cancha, latitude: lat, longitude: lng }]}
    />
  );
}
