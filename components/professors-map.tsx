"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { MapPinned } from "lucide-react";
import { PROFESSOR_ICON_SVG } from "@/lib/professor-icon";
import type { PublicProfessor } from "@/lib/professors";
import { disciplineLabel, distanceKm, professorInitials, professorPhotoUrl, professorsWithLocation } from "@/lib/professors";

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

// El dibujo del birrete vive en `lib/professor-icon.ts`: es el mismo en la pestaña, en el mapa y
// en el aviso para profes, y tenerlo suelto aca era la forma de que se desincronicen.

/**
 * Donde se centra el mapa cuando no hay ningun profe y nadie dio su ubicacion.
 *
 * Existe para que el mapa NUNCA desaparezca. Antes, con el directorio vacio, el mapa no se dibujaba
 * y la pantalla quedaba como una pila de cajas de texto: el que entra concluye que esta roto. Un
 * mapa en el barrio, aunque todavia no tenga chinches, dice de que se trata esta pantalla mejor que
 * cualquier parrafo. Buenos Aires es el punto de partida del circuito barrial; cuando haya profes
 * publicados, manda el primero de ellos y este valor deja de usarse.
 */
const CENTRO_POR_DEFECTO = { latitude: -34.6037, longitude: -58.3816 };

export function ProfessorsMap({
  professors,
  userLocation,
  zonaKm = null
}: {
  professors: PublicProfessor[];
  userLocation?: { latitude: number; longitude: number } | null;
  /**
   * Radio de "tu zona" en kilometros. Solo se usa si ademas hay ubicacion.
   *
   * Cuando viene, el mapa deja de mostrar el pais entero y pasa a mostrar lo que hay cerca de quien
   * esta buscando: se centra en su ubicacion, se acerca, y los profes que quedan lejos no se
   * dibujan. Antes el mapa elegia el centro solo (el primer profe de la lista), asi que pedir
   * "cerca mio" no cambiaba nada de lo que se veia.
   */
  zonaKm?: number | null;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<{ remove: () => void } | null>(null);
  const [mapUnavailable, setMapUnavailable] = useState(false);

  const points = useMemo(
    () =>
      professorsWithLocation(professors).map((professor) => ({
        coordinates: [professor.longitude, professor.latitude] as [number, number],
        professor
      })),
    [professors]
  );

  /**
   * Los que caen dentro de "tu zona".
   *
   * Si no queda ninguno adentro del radio no se deja el mapa pelado: se muestran todos otra vez y el
   * encabezado lo dice. Un mapa sin marcadores despues de tocar "Cerca mio" parece una app rota, y
   * justo en ese momento lo que hace falta es lo contrario: ver que hay, aunque este lejos.
   */
  const enZona = useMemo(() => {
    if (!userLocation || !zonaKm) return null;
    return points.filter(
      (point) =>
        distanceKm(userLocation, { latitude: point.professor.latitude, longitude: point.professor.longitude }) <= zonaKm
    );
  }, [points, userLocation, zonaKm]);

  const visibles = enZona && enZona.length ? enZona : points;
  const ampliado = enZona !== null && enZona.length === 0;

  useEffect(() => {
    let cancelled = false;

    async function mountMap() {
      if (!containerRef.current) return;
      try {
        const maplibregl = await import("maplibre-gl");
        if (cancelled || !containerRef.current) return;

        const map = new maplibregl.Map({
          container: containerRef.current,
          style: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
          // Con ubicacion, el mapa arranca mirando a quien busca y no al primer profe de la lista:
          // tocar "Cerca mio" tiene que cambiar lo que se ve, y el zoom de barrio es la diferencia
          // entre "estoy en Buenos Aires" y "estos son los que tengo a mano".
          center: userLocation
            ? [userLocation.longitude, userLocation.latitude]
            : visibles[0]
              ? visibles[0].coordinates
              : [CENTRO_POR_DEFECTO.longitude, CENTRO_POR_DEFECTO.latitude],
          zoom: userLocation ? 12.2 : visibles.length ? 11.4 : 10.6,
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

        visibles.forEach((point) => {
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
          cap.innerHTML = PROFESSOR_ICON_SVG;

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
  }, [visibles, userLocation]);

  // Ya no se esconde cuando no hay profes: el mapa es la pantalla, no un extra que aparece cuando
  // hay suerte. Si no hay chinches, el cartel de abajo explica que va a pasar y que hacer.

  return (
    <section className="venue-map-console professor-map-console">
      <div className="venue-map-head">
        <MapPinned size={18} />
        <div>
          <strong>{enZona ? "Los que tenes cerca" : "Donde dan las clases"}</strong>
          <span>
            {!visibles.length
              ? "Todavia no hay ninguno publicado"
              : ampliado
                ? `Ninguno a menos de ${zonaKm} km: te mostramos todos (${visibles.length})`
                : `${visibles.length} profe${visibles.length === 1 ? "" : "s"} ${enZona ? `a menos de ${zonaKm} km` : "en el mapa"}`}
          </span>
        </div>
      </div>
      <div className="venue-map-canvas" ref={containerRef}>
        {/* El estado vacio va ADENTRO del mapa y no en lugar del mapa: es lo que enseña de que se
            trata la pantalla. Dice que va a pasar y que puede hacer el que mira, en ese orden. */}
        {!visibles.length ? (
          <div className="professor-map-vacio">
            <strong>Todavia no hay profes en el mapa</strong>
            <p>
              Cuando se publique el primero, aparece aca con su foto y su barrio. Si das clases vos,
              publicá tu perfil gratis: los que buscan entran por este mapa.
            </p>
          </div>
        ) : null}
        {mapUnavailable ? (
          <div className="venue-map-fallback">
            {visibles.map((point, index) => (
              <article
                className="professor-map-fallback-item"
                key={point.professor.id}
                style={{ "--x": `${18 + (index % 3) * 30}%`, "--y": `${28 + Math.floor(index / 3) * 34}%` } as CSSProperties}
              >
                <span className="professor-map-marker__cap">{PROFESSOR_ICON_SVG}</span>
                <b>{point.professor.name}</b>
              </article>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
