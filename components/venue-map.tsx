"use client";

/*
 * LA HOJA DE ESTILOS DE MAPLIBRE. NO ES OPCIONAL.
 *
 * Sin ella los controles del mapa son HTML crudo y la ATRIBUCION —que es obligatoria— se dibuja como
 * un parrafo enorme encima del mapa en vez de quedar en el botoncito (i) de la esquina. El resultado es
 * peor que no tener credito: parece un error de la app, con el texto tapando las calles. El mapa de
 * profesores ya tenia este import (y su comentario); el de canchas nacio sin el.
 *
 * Se importa aca y no en `globals.css` para que lo descargue solo la pantalla que abre un mapa, en vez
 * de engordar todas las hojas de la app con estilos de algo que la mayoria no usa.
 */
import "maplibre-gl/dist/maplibre-gl.css";

import { useEffect, useMemo, useRef, useState } from "react";
import { MapPinOff, MapPinned } from "lucide-react";
import { ATRIBUCION_MAPA, ESTILO_MAPA, FUENTE_MAPA_FUERTE } from "@/lib/map-base";
import type { ArenaVenue } from "@/lib/types";

/**
 * EL MAPA DE CANCHAS.
 *
 * ============================================================================
 * DEFECTO 1 (EL QUE ROMPIA CON DOS O TRES CANCHAS)
 * ============================================================================
 *
 * El mapa anterior tenia seis coordenadas de Buenos Aires escritas a mano, y a cada cancha SIN
 * ubicacion cargada le asignaba una de esas seis por turno (`index % 6`). Con dos o tres canchas sin
 * coordenadas, todas caian sobre los mismos puntos inventados: el mapa mostraba sedes donde no hay
 * ninguna. Afirmar una ubicacion falsa es peor que no mostrar nada, porque el que mira decide con eso.
 *
 * Y ademas estaba clavado: `dragPan`, `scrollZoom`, `touchZoomRotate`, `doubleClickZoom` y `keyboard`
 * en `false`, con el encuadre fijo en `points[0]`. Con el mapa inmovil, la segunda y la tercera cancha
 * quedaban fuera de la vista sin forma de alcanzarlas.
 *
 * ============================================================================
 * DEFECTO 2 (EL QUE HIZO QUE NO SE VIERA NINGUN PIN EN PRODUCCION)
 * ============================================================================
 *
 * Este archivo, en su primera version, llamaba a `addSource` y `addLayer` INMEDIATAMENTE despues de
 * crear el mapa. MapLibre NO lo permite: la fuente y las capas se agregan cuando el estilo termino de
 * cargar. Las llamadas fallaban, el `catch` marcaba el mapa como caido, y el usuario veia el aviso
 * "El mapa no se pudo cargar" sobre unas teselas que si se veian — porque el mapa SI estaba, lo que
 * no estaban eran los pines. Se arregla moviendo todo eso adentro de `map.on("load")`.
 *
 * Y habia un segundo problema en el mismo lugar: el efecto dependia de la identidad del objeto
 * `venues` y de la funcion `onSelectVenue`. Como cambian en cada render, el mapa se DESTRUIDA y se
 * VOLVIA A CREAR todo el tiempo. Ahora:
 *   - el mapa se crea UNA vez (dependencias vacias);
 *   - los datos se actualizan con `setData` sobre la fuente que ya existe;
 *   - la cancha seleccionada se resalta con `setPaintProperty`, sin reconstruir nada;
 *   - el callback vive en un `ref`, asi que no participa de las dependencias.
 *
 * ============================================================================
 * COMO ESTA HECHO AHORA
 * ============================================================================
 *
 *  1. Solo ubica lo que tiene coordenadas reales. Una cancha sin ubicacion NO se dibuja: se cuenta y
 *     se avisa, porque decir "no la tenemos ubicada" es honesto y marcar un punto falso no lo es.
 *  2. Se puede arrastrar, pellizcar y hacer zoom con teclado. La rotacion se apaga: nadie necesita
 *     torcer el barrio para encontrar una cancha.
 *  3. Agrupamiento nativo (GeoJSON + capas, no marcadores DOM). Con miles de canchas esto dibuja un
 *     puñado de circulos en vez de miles de nodos, que es la diferencia entre un mapa fluido y uno que
 *     se arrastra. https://maplibre.org/maplibre-gl-js/docs/examples/create-and-style-clusters/
 *  4. Encuadra TODAS las canchas en pantalla al abrir, y si hay una sola la centra con zoom de barrio.
 *     Antes el encuadre dependia de cual cancha venia primera en la lista.
 *
 * CONTRATO DE ATRIBUCION: los estilos base son de CARTO sobre datos de OpenStreetMap y los dos exigen
 * que se los nombre. Sin credito el mapa se ve impecable y el sitio queda fuera de los terminos del
 * proveedor, sin ningun error que lo delate.
 */

type VenuePoint = { venue: ArenaVenue; coordinates: [number, number] };

/**
 * El tipo del mapa, tomado del modulo que se carga con `import()` dinamico.
 *
 * Es una anotacion de TIPO: no trae codigo de MapLibre al bundle, solo deja que TypeScript compruebe
 * que los metodos que se usan existen y reciben lo que corresponde. `InstanceType` es necesario porque
 * `typeof import(...).Map` es el tipo del CONSTRUCTOR, no el de la instancia.
 */
type MapaReal = InstanceType<typeof import("maplibre-gl").Map>;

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
  const mapRef = useRef<MapaReal | null>(null);
  const maplibreRef = useRef<typeof import("maplibre-gl") | null>(null);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [listo, setListo] = useState(false);
  const [showSinUbicar, setShowSinUbicar] = useState(false);

  /* El callback vive en un ref para que NO sea una dependencia del efecto: si lo fuera, cada render
     del padre destruiria y reconstruiria el mapa. */
  const selectRef = useRef(onSelectVenue);
  useEffect(() => {
    selectRef.current = onSelectVenue;
  }, [onSelectVenue]);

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

  /* Claves PRIMITIVAS: el efecto no puede depender de identidades de objeto, porque esas cambian en
     cada render aunque los datos sean los mismos. */
  const clavePuntos = useMemo(
    () => ubicables.map((point) => `${point.venue.id}:${point.coordinates.join(",")}`).join("|"),
    [ubicables]
  );
  const claveFoco = foco ? `${foco.latitude},${foco.longitude}` : "";
  const claveUsuario = userLocation ? `${userLocation.latitude},${userLocation.longitude}` : "";

  /* -------------------------------------------------------------------------------------------
     1. CREAR EL MAPA, UNA SOLA VEZ
     -------------------------------------------------------------------------------------------
     Dependencias vacias a proposito. Fuente, capas y gestos se agregan dentro de `load`: antes de
     que el estilo termine de cargar, MapLibre rechaza `addSource` y `addLayer`. */
  useEffect(() => {
    let cancelled = false;

    async function mountMap() {
      if (!containerRef.current || mapRef.current) return;
      try {
        const maplibregl = await import("maplibre-gl");
        if (cancelled || !containerRef.current || mapRef.current) return;

        const map = new maplibregl.Map({
          container: containerRef.current,
          style: ESTILO_MAPA,
          center: [-58.3816, -34.6037],
          zoom: 11,
          /* El mapa vuelve a ser un mapa: antes estas cinco estaban en `false` y no habia manera de
             llegar a una cancha que no fuera la primera. La rotacion si queda apagada: torcer el barrio
             no ayuda a encontrar una cancha, y en mobile se activa sin querer. */
          dragRotate: false,
          /* La atribucion es obligatoria y no se toca: es la contraprestacion por usar un mapa libre y
             gratuito. No es un adorno legal — sacarla es la via mas rapida de perder los mosaicos, y
             sin mosaicos no hay mapa. `compact` la resume en el boton (i) para que no tape las calles. */
          attributionControl: { compact: true, customAttribution: ATRIBUCION_MAPA }
        });

        map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
        map.touchZoomRotate.disableRotation();
        mapRef.current = map;
        maplibreRef.current = maplibregl;

        map.on("load", () => {
          if (cancelled) return;

          map.addSource("canchas", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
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
              "text-font": FUENTE_MAPA_FUERTE
            },
            paint: { "text-color": "#f6efdc" }
          });

          map.addLayer({
            id: "canchas-puntos",
            type: "circle",
            source: "canchas",
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-color": "#1b3a2f",
              "circle-radius": 8,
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
              "text-font": FUENTE_MAPA_FUERTE
            },
            paint: { "text-color": "#f6efdc" }
          });

          /* Toque en un grupo: se abre. Es el gesto que la gente ya espera de un mapa con numeros. */
          map.on("click", "canchas-clusters", (event) => {
            const feature = map.queryRenderedFeatures(event.point, { layers: ["canchas-clusters"] })[0];
            if (!feature) return;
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
            if (typeof venueId === "string" && venueId) selectRef.current(venueId);
          });

          for (const capa of ["canchas-clusters", "canchas-puntos"]) {
            map.on("mouseenter", capa, () => {
              map.getCanvas().style.cursor = "pointer";
            });
            map.on("mouseleave", capa, () => {
              map.getCanvas().style.cursor = "";
            });
          }

          /* Recien aca el mapa esta en condiciones de mostrar algo: hasta que el estilo no carga, el
             contenedor esta vacio y no hay que taparlo con un aviso de error. */
          setListo(true);
          setMapUnavailable(false);
        });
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
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- se monta una sola vez: los datos y la
       seleccion se actualizan en los efectos de abajo, sin reconstruir el mapa. */
  }, []);

  /* -------------------------------------------------------------------------------------------
     2. ACTUALIZAR LOS PUNTOS (sin reconstruir el mapa)
     -------------------------------------------------------------------------------------------
     `setData` sobre la fuente existente: es lo que hace que esto aguante miles de canchas. El encuadre
     se recalcula solo cuando CAMBIA LA CANTIDAD de puntos ubicables: si se reencuadrara en cada
     actualizacion, se pelearía con el usuario que esta arrastrando el mapa. */
  const cantidadPreviaRef = useRef(0);
  useEffect(() => {
    const map = mapRef.current;
    if (!listo || !map) return;
    /* `getSource` devuelve el tipo generico `Source`, que no declara `setData`: esa funcion existe en
       la fuente GeoJSON, que es la que se crea en el montaje. */
    const source = map.getSource("canchas") as unknown as
      | { setData: (data: unknown) => void }
      | undefined;
    if (!source) return;

    source.setData({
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
    });

    const ubicacionFoco = foco ? [foco.longitude, foco.latitude] as [number, number] : null;
    const cambioLaCantidad = ubicables.length !== cantidadPreviaRef.current;
    cantidadPreviaRef.current = ubicables.length;
    if (!cambioLaCantidad) return;

    if (ubicacionFoco) {
      map.easeTo({ center: ubicacionFoco, zoom: 14.4 });
    } else if (ubicables.length === 1) {
      map.easeTo({ center: ubicables[0].coordinates, zoom: 14.2 });
    } else if (ubicables.length > 1) {
      let oeste = ubicables[0].coordinates[0];
      let este = ubicables[0].coordinates[0];
      let sur = ubicables[0].coordinates[1];
      let norte = ubicables[0].coordinates[1];
      for (const point of ubicables) {
        oeste = Math.min(oeste, point.coordinates[0]);
        este = Math.max(este, point.coordinates[0]);
        sur = Math.min(sur, point.coordinates[1]);
        norte = Math.max(norte, point.coordinates[1]);
      }
      /* Se arma la caja con las esquinas: alcanza para `fitBounds` y evita construir un `LngLatBounds`,
         que exigiria volver a tocar el modulo de MapLibre ya cargado. */
      map.fitBounds(
        [
          [oeste, sur],
          [este, norte]
        ],
        { padding: { top: 48, bottom: 48, left: 40, right: 40 }, maxZoom: 14.6, duration: 0 }
      );
    }
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- `clavePuntos` resume los puntos; el
       objeto `ubicables` cambia de identidad en cada render aunque los datos sean los mismos. */
  }, [clavePuntos, claveFoco, listo]);

  /* -------------------------------------------------------------------------------------------
     3. RESALTAR LA SELECCIONADA (sin reconstruir el mapa)
     ------------------------------------------------------------------------------------------- */
  useEffect(() => {
    const map = mapRef.current;
    if (!listo || !map) return;
    try {
      map.setPaintProperty("canchas-puntos", "circle-color", [
        "case",
        ["==", ["get", "venueId"], selectedVenueId ?? ""],
        "#eec15c",
        "#1b3a2f"
      ]);
      map.setPaintProperty("canchas-puntos", "circle-radius", [
        "case",
        ["==", ["get", "venueId"], selectedVenueId ?? ""],
        13,
        8
      ]);
    } catch {
      /* Si la capa todavia no existe, no hay nada que resaltar y no es un error. */
    }
  }, [listo, selectedVenueId]);

  /*
   * EL MARCADOR DEL USUARIO, EN SU PROPIO EFECTO.
   *
   * No puede ir dentro de `load`: ahi el marcador solo apareceria si la ubicacion YA se conocia al
   * montar el mapa. La pantalla pide la ubicacion justamente cuando el mapa ya esta abierto, asi que
   * el marcador no se dibujaria nunca — que es el sintoma de "active la ubicacion y no pasa nada".
   */
  const marcadorRef = useRef<{ remove: () => void } | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = maplibreRef.current;
    if (!listo || !map || !maplibregl) return;

    marcadorRef.current?.remove();
    marcadorRef.current = null;
    if (!userLocation) return;

    const elemento = document.createElement("span");
    elemento.className = "venue-user-marker";
    elemento.innerHTML = "<i></i>";
    marcadorRef.current = new maplibregl.Marker({ element: elemento, anchor: "center" })
      .setLngLat([userLocation.longitude, userLocation.latitude])
      .setPopup(new maplibregl.Popup({ closeButton: false, offset: 16 }).setText("Tu ubicacion"))
      .addTo(map);

    return () => {
      marcadorRef.current?.remove();
      marcadorRef.current = null;
    };
  }, [claveUsuario, listo, userLocation]);

  const hayMapa = ubicables.length > 0 || Boolean(userLocation) || Boolean(foco);

  return (
    <section className="venue-map-console">
      <div className="venue-map-head">
        <MapPinned size={18} />
        <div>
          <strong>Mapa de sedes</strong>
          <span>
            {ubicables.length === 1 ? "1 cancha ubicada" : `${ubicables.length} canchas ubicadas`}
            {sinUbicar.length ? ` · ${sinUbicar.length} sin ubicar` : ""}
          </span>
        </div>
      </div>

      {hayMapa && !mapUnavailable ? (
        /* El canvas va SOLO. Antes el respaldo se dibujaba ADENTRO de este div —que es el contenedor
           de MapLibre— y las dos cosas aparecian juntas: las teselas del mapa y el cartel de "no se
           pudo cargar" encima. */
        <div className="venue-map-canvas" ref={containerRef} />
      ) : (
        /* Sin mapa NO se inventan posiciones. Antes, este respaldo distribuia las canchas en una grilla
           con porcentajes fijos que parecia un mapa y no lo era: el que miraba creia que la cancha
           estaba ahi. Un respaldo honesto es una lista. */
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
      )}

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
