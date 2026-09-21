"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { MapPinned } from "lucide-react";
import type { PublicProfessor } from "@/lib/professors";
import { disciplineLabel, professorInitials, professorPhotoUrl, professorsWithLocation } from "@/lib/professors";

/**
 * Mapa de profesores.
 *
 * El alta pedia la ubicacion "para aparecer en el mapa" y despues ese mapa no existia: el
 * profesor marcaba donde daba las clases y no habia donde verlo. Este es ese mapa.
 *
 * El marcador es un birrete y no un pin generico: en el mismo mapa del barrio conviven sedes y
 * profesores, y lo que se busca de un vistazo es quien ENSENA, no donde se juega. Ademas, si el
 * profesor subio su foto, la foto va adentro del marcador: se reconoce antes al profe que al
 * barrio.
 *
 * El marco (borde, alto y encabezado) reusa los estilos del mapa de sedes: es el mismo control,
 * y tener dos seria mantener dos veces lo mismo.
 */

/**
 * El dibujo del birrete: el mismo icono que usa la pestaña Profes (lucide, licencia ISC).
 * Va como texto y no como componente porque el marcador se arma con DOM, no con React.
 */
const capSvg = [
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">',
  '<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" />',
  '<path d="M22 10v6" />',
  '<path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />',
  "</svg>"
].join("");

export function ProfessorsMap({
  professors,
  userLocation
}: {
  professors: PublicProfessor[];
  userLocation?: { latitude: number; longitude: number } | null;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<{ remove: () => void } | null>(null);
  const [mapUnavailable, setMapUnavailable] = useState(false);

  const points = useMemo(
    () => professorsWithLocation(professors).map((professor) => ({
      coordinates: [professor.longitude, professor.latitude] as [number, number],
      professor
    })),
    [professors]
  );

  useEffect(() => {
    let cancelled = false;

    async function mountMap() {
      if (!containerRef.current || !points.length) return;
      try {
        const maplibregl = await import("maplibre-gl");
        if (cancelled || !containerRef.current) return;

        const map = new maplibregl.Map({
          container: containerRef.current,
          style: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
          center: points[0].coordinates,
          zoom: 11.4,
          dragPan: false,
          dragRotate: false,
          scrollZoom: false,
          touchZoomRotate: false,
          doubleClickZoom: false,
          keyboard: false,
          attributionControl: false
        });

        map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");

        if (userLocation) {
          const userMarker = document.createElement("span");
          userMarker.className = "venue-user-marker";
          userMarker.innerHTML = "<i></i>";
          new maplibregl.Marker({ element: userMarker, anchor: "center" })
            .setLngLat([userLocation.longitude, userLocation.latitude])
            .setPopup(new maplibregl.Popup({ closeButton: false, offset: 16 }).setText("Tu ubicacion"))
            .addTo(map);
        }

        points.forEach((point) => {
          const photo = professorPhotoUrl(point.professor);
          const markerNode = document.createElement("button");
          markerNode.type = "button";
          markerNode.className = photo ? "professor-map-marker has-photo" : "professor-map-marker";
          markerNode.setAttribute("aria-label", `${point.professor.name}, ${point.professor.neighborhood}`);

          const face = document.createElement("span");
          face.className = "professor-map-marker__face";
          if (photo) {
            // El `img` se arma con DOM y no con texto: una direccion con comillas no puede
            // romper el marcador ni colar nada raro.
            const image = document.createElement("img");
            image.alt = "";
            image.src = photo;
            face.appendChild(image);
          } else {
            const initials = document.createElement("b");
            initials.textContent = professorInitials(point.professor.name);
            face.appendChild(initials);
          }

          const cap = document.createElement("span");
          cap.className = "professor-map-marker__cap";
          cap.innerHTML = capSvg;

          markerNode.appendChild(face);
          markerNode.appendChild(cap);

          const disciplines = (point.professor.disciplines ?? []).filter(Boolean).map(disciplineLabel).join(" · ");
          new maplibregl.Marker({ element: markerNode, anchor: "bottom" })
            .setLngLat(point.coordinates)
            .setPopup(new maplibregl.Popup({ closeButton: false, offset: 24 }).setText(
              [point.professor.name, point.professor.neighborhood, disciplines].filter(Boolean).join(" · ")
            ))
            .addTo(map);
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
  }, [points, userLocation]);

  if (!points.length) return null;

  return (
    <section className="venue-map-console professor-map-console">
      <div className="venue-map-head">
        <MapPinned size={18} />
        <div>
          <strong>Donde dan las clases</strong>
          <span>{points.length} profe{points.length === 1 ? "" : "s"} en el mapa</span>
        </div>
      </div>
      <div className="venue-map-canvas" ref={containerRef}>
        {mapUnavailable ? (
          <div className="venue-map-fallback">
            {points.map((point, index) => (
              <article
                className="professor-map-fallback-item"
                key={point.professor.id}
                style={{ "--x": `${18 + (index % 3) * 30}%`, "--y": `${28 + Math.floor(index / 3) * 34}%` } as CSSProperties}
              >
                <span className="professor-map-marker__cap">{capSvg}</span>
                <b>{point.professor.name}</b>
              </article>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
