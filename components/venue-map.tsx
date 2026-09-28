"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MapPinOff, MapPinned } from "lucide-react";
import type { ArenaVenue } from "@/lib/types";

/**
 * EL MAPA DE CANCHAS.
 *
 * QUE ESTABA MAL, Y POR QUE ROMPIA CON DOS O TRES CANCHAS
 *
 * El mapa anterior tenia seis coordenadas de Buenos Aires escritas a mano, y a cada cancha SIN
 * ubicacion cargada le asignaba una de esas seis por turno (`index % 6`). Con dos o tres canchas sin
 * coordenadas, todas caian sobre los mismos puntos inventados: el mapa mostraba sedes donde no hay
 * ninguna. Era peor que no mostrar nada, porque el mapa AFIRMA una ubicacion.
 *
 * Y ademas estaba clavado: `dragPan`, `scrollZoom`, `touchZoomRotate`, `doubleClickZoom` y `keyboard`
 * en `false`, y el encuadre fijo en `points[0]`. O sea: la segunda y la tercera cancha quedaban
 * encima o fuera de la vista, y no habia forma de mover el mapa para alcanzarlas. Un mapa que no se
 * puede mover solo es correcto cuando es una MINIATURA decorativa; en cuanto es la herramienta para
 * encontrar una cancha, es un error.
 *
 * QUE HACE AHORA
 *
 *  1. Solo ubica lo que tiene coordenadas reales. Una cancha sin ubicacion NO se dibuja: se cuenta y
 *     se avisa, porque decir "no la tenemos ubicada" es honesto y marcar un punto falso no lo es.
 *  2. Se puede arrastrar, pellizcar y hacer zoom con teclado. La rotacion se apaga: nadie necesita
 *     torcer el barrio para encontrar una cancha.
 *  3. Agrupamiento nativo de MapLibre (GeoJSON + capas, no marcadores DOM). Con miles de canchas esto
 *     dibuja un puñado de circulos en vez de miles de nodos, que es la diferencia entre un mapa fluido
 *     y uno que se arrastra. Fuente: https://maplibre.org/maplibre-gl-js/docs/examples/create-and-style-clusters/
 *  4. Encuadra TODAS las canchas en pantalla al abrir (`fitBounds`), y si hay una sola la centra con
 *     zoom de barrio. Antes el encuadre dependia de cual venia primera en la lista.
 */

type VenuePoint = { venue: ArenaVenue; coordinates: [number, number] };

type VenueMapProps = {
  venues: ArenaVenue[];
  selectedVenueId?: string;
  onSelectVenue: (venueId: string) => void;
  userLocation?: { latitude: number; longitude: number } | null;
  /** Una sola cancha, para la ficha publica: centra ahi en vez de encuadrar el conjunto. */
  foco?: { latitude: number; longitude: number } | null;
};

/** Las dos primeras iniciales, para el punto cuando no hay foto. */
function venueInitials(venue: ArenaVenue) {
  return (
    venue.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase() || "C"
  );
}

function tieneUbicacion(
  venue: ArenaVenue
): venue is ArenaVenue & { latitude: number; longitude: number } {
  return (
    typeof venue.latitude === "number" &&
    typeof venue.longitude === "number" &&
    Number.isFinite(venue.latitude) &&
    Number.isFinite(venue.longitude)
  );
}

export function VenueMap({ venues, selectedVenueId, onSelectVenue, userLocation, foco }: VenueMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<{ remove: () => void } | null>(null);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [showSinUbicar, setShowSinUbicar] = useState(false);

  /* Se separa lo que se puede ubicar de lo que no. La lista de "sin ubicar" no es un descarte: es
     informacion, y es la que le dice al dueño de esa cancha que le falta cargar la direccion. */
  const ubicables = useMemo<VenuePoint[]>(
    () =>
      venues
        .filter(tieneUbicacion)
        .map((venue) => ({ venue, coordinates: [venue.longitude, venue.latitude] as [number, number] })),
    [venues]
  );
  const sinUbicar = useMemo(() => venues.filter((venue) => !tieneUbicacion(venue)), [venues]);

  useEffect(() => {
    let cancelled = false;

    async function mountMap() {
      if (!containerRef.current) return;
      if (!ubicables.length && !userLocation && !foco) return;
      try {
        const maplibregl = await import("maplibre-gl");
        if (cancelled || !containerRef.current) return;

        const userCoordinates: [number, number] | null = userLocation
          ? [userLocation.longitude, userLocation.latitude]
          : null;
        const focoCoordinates: [number, number] | null = foco ? [foco.longitude, foco.latitude] : null;
        const seleccionada = ubicables.find((point) => point.venue.id === selectedVenueId);

        const map = new maplibregl.Map({
          container: containerRef.current,
          style: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
          center: focoCoordinates ?? userCoordinates ?? [-58.3816, -34.6037],
          zoom: focoCoordinates ? 14.4 : 11,
          /* El mapa vuelve a ser un mapa: antes estas cinco estaban en `false` y no habia manera de
             llegar a una cancha que no fuera la primera. La rotacion si queda apagada: torcer el
             barrio no ayuda a encontrar una cancha, y en mobile se activa sin querer. */
          dragRotate: false,
          /* EL CREDITO NO SE PUEDE APAGAR. Los estilos base son de CARTO sobre datos de
             OpenStreetMap y los dos exigen que se los nombre; sin credito el mapa se ve impecable y
             el sitio queda fuera de los terminos del proveedor, sin ningun error que lo delate. */
          attributionControl: { compact: true, customAttribution: "© CARTO · © OpenStreetMap contributors" }
        });

        map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
        map.touchZoomRotate.disableRotation();

        if (userCoordinates) {
          const userMarker = document.createElement("span");
          userMarker.className = "venue-user-marker";
          userMarker.innerHTML = "<i></i>";
          new maplibregl.Marker({ element: userMarker, anchor: "center" })
            .setLngLat(userCoordinates)
            .setPopup(new maplibregl.Popup({ closeButton: false, offset: 16 }).setText("Tu ubicacion"))
            .addTo(map);
        }

        /* Un solo origen de datos con agrupamiento: MapLibre decide que se junta y que se separa. */
        map.addSource("canchas", {
          type: "geojson",
          data: {
            type: "FeatureCollection",
            features: ubicables.map((point) => ({
              type: "Feature" as const,
              geometry: { type: "Point" as const, coordinates: point.coordinates },
              properties: {
                venueId: point.venue.id,
                name: point.venue.name,
                initial: venueInitials(point.venue)
              }
            }))
          },
          cluster: true,
          clusterRadius: 52,
          clusterMaxZoom: 15
        });

        map.addLayer({
          id: "canchas-clusters",
          type: "circle",
          source: "canchas",
          filter: ["has", "point_count"],
          paint: {
            "circle-color": "#1b3a2f",
            "circle-opacity": 0.92,
            "circle-stroke-width": 2,
            "circle-stroke-color": "#eec15c",
            "circle-radius": ["step", ["get", "point_count"], 18, 10, 22, 50, 27, 200, 33]
          }
        });

        map.addLayer({
          id: "canchas-cluster-count",
          type: "symbol",
          source: "canchas",
          filter: ["has", "point_count"],
          layout: {
            "text-field": ["get", "point_count_abbreviated"],
            "text-size": 13,
            "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"]
          },
          paint: { "text-color": "#f6efdc" }
        });

        map.addLayer({
          id: "canchas-puntos",
          type: "circle",
          source: "canchas",
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-color": [
              "case",
              ["==", ["get", "venueId"], selectedVenueId ?? ""],
              "#eec15c",
              "#1b3a2f"
            ],
            "circle-radius": [
              "case",
              ["==", ["get", "venueId"], selectedVenueId ?? ""],
              13,
              8
            ],
            "circle-stroke-width": 2,
            "circle-stroke-color": "#eec15c"
          }
        });

        map.addLayer({
          id: "canchas-puntos-inicial",
          type: "symbol",
          source: "canchas",
          filter: ["!", ["has", "point_count"]],
          layout: {
            "text-field": ["get", "initial"],
            "text-size": 10,
            "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"]
          },
          paint: { "text-color": "#f6efdc" }
        });

        /* Toque en un grupo: se abre. Es el gesto que la gente ya espera de un mapa con numeros. */
        map.on("click", "canchas-clusters", (event) => {
          const feature = map.queryRenderedFeatures(event.point, { layers: ["canchas-clusters"] })[0];
          if (!feature) return;
          /* El tipo generico `Source` no declara los metodos de agrupamiento: existen en la fuente
             GeoJSON, que es la que se crea mas arriba. Se castea pasando por `unknown` a proposito,
             que es la unica forma que TypeScript acepta para este caso. */
          const source = map.getSource("canchas") as unknown as {
            getClusterExpansionZoom: (
              id: number,
              callback: (error: unknown, zoom: number) => void
            ) => void;
          };
          if (!source || typeof source.getClusterExpansionZoom !== "function") return;
          source.getClusterExpansionZoom(Number(feature.properties?.cluster_id), (error, zoom) => {
            if (error) return;
            const [lng, lat] = (feature.geometry as { coordinates: [number, number] }).coordinates;
            map.easeTo({ center: [lng, lat], zoom });
          });
        });

        /* Toque en una cancha: selecciona, que es lo que el resto de la pantalla espera. */
        map.on("click", "canchas-puntos", (event) => {
          const feature = map.queryRenderedFeatures(event.point, { layers: ["canchas-puntos"] })[0];
          const venueId = feature?.properties?.venueId;
          if (typeof venueId === "string" && venueId) onSelectVenue(venueId);
        });

        map.on("mouseenter", "canchas-clusters", () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "canchas-clusters", () => {
          map.getCanvas().style.cursor = "";
        });
        map.on("mouseenter", "canchas-puntos", () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "canchas-puntos", () => {
          map.getCanvas().style.cursor = "";
        });

        /* El encuadre sale de los DATOS, no del orden de la lista. Con una sola cancha, fitBounds
           no tiene con que encuadrar: se centra con zoom de barrio. */
        if (focoCoordinates) {
          map.easeTo({ center: focoCoordinates, zoom: 14.4, duration: 0 });
        } else if (ubicables.length === 1) {
          map.easeTo({ center: ubicables[0].coordinates, zoom: 14.2, duration: 0 });
        } else {
          const bounds = new maplibregl.LngLatBounds();
          ubicables.forEach((point) => bounds.extend(point.coordinates));
          if (userCoordinates) bounds.extend(userCoordinates);
          if (!bounds.isEmpty()) {
            map.fitBounds(bounds, {
              padding: { top: 48, bottom: 48, left: 40, right: 40 },
              maxZoom: 14.6,
              duration: 0
            });
          }
        }

        /* MapLibre no necesita el mapa cargado para recibir la fuente, pero si para el primer
           encuadre si el contenedor todavia no tiene tamaño. */
        map.once("load", () => {
          if (seleccionada) map.easeTo({ center: seleccionada.coordinates, zoom: 15 });
        });

        mapRef.current = map;
      } catch {
        if (!cancelled) setMapUnavailable(true);
      }
    }

    mountMap();

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [foco, onSelectVenue, selectedVenueId, ubicables, userLocation]);

  const hayMapa = ubicables.length > 0 || Boolean(userLocation) || Boolean(foco);

  return (
    <section className="venue-map-console">
      <div className="venue-map-head">
        <MapPinned size={18} />
        <div>
          <strong>Mapa de sedes</strong>
          <span>
            {ubicables.length === 1
              ? "1 cancha ubicada"
              : `${ubicables.length} canchas ubicadas`}
            {sinUbicar.length ? ` · ${sinUbicar.length} sin ubicar` : ""}
          </span>
        </div>
      </div>

      <div className="venue-map-canvas" ref={containerRef}>
        {mapUnavailable || !hayMapa ? (
          /* Sin mapa NO se inventan posiciones. Antes, este respaldo distribuia las canchas en una
             grilla con porcentajes fijos que parecia un mapa y no lo era: eso es peor que decir que
             no hay mapa, porque el que mira cree que la cancha esta ahi. */
          <div className="venue-map-fallback">
            <p className="venue-map-fallback__aviso">
              {mapUnavailable
                ? "El mapa no se pudo cargar. Podes ver las canchas en la lista."
                : "Todavia no hay canchas con ubicacion cargada."}
            </p>
            <ul className="venue-map-fallback__lista">
              {venues.slice(0, 12).map((venue) => (
                <li key={venue.id}>
                  <button
                    className={venue.id === selectedVenueId ? "is-active" : ""}
                    onClick={() => onSelectVenue(venue.id)}
                    type="button"
                  >
                    <i />
                    <span>{venue.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {sinUbicar.length ? (
        <div className="venue-map-sin-ubicar">
          <button onClick={() => setShowSinUbicar((current) => !current)} type="button">
            <MapPinOff size={15} />
            {sinUbicar.length === 1
              ? "1 cancha sin ubicacion cargada"
              : `${sinUbicar.length} canchas sin ubicacion cargada`}
          </button>
          {showSinUbicar ? (
            <ul>
              {sinUbicar.map((venue) => (
                <li key={venue.id}>
                  <button
                    className={venue.id === selectedVenueId ? "is-active" : ""}
                    onClick={() => onSelectVenue(venue.id)}
                    type="button"
                  >
                    {venue.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export type { VenueMapProps };
