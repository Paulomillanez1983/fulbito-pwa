"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, LocateFixed } from "lucide-react";
import type { Map, Marker } from "maplibre-gl";
import { ATRIBUCION_MAPA, ESTILO_MAPA } from "@/lib/map-base";

/**
 * Selector de ubicacion: "usar mi ubicacion actual", tocar el mapa o arrastrar el
 * pin. Es el mismo comportamiento que ya usan las canchas.
 *
 * La diferencia con el de canchas es que este es CONTROLADO: recibe las
 * coordenadas y avisa por props, en vez de escribir en inputs del formulario por
 * DOM. Asi se puede usar desde un formulario de React, como el alta de
 * profesores, donde el estado lo maneja React y no el navegador.
 *
 * Reutiliza los estilos de `.venue-picker` a proposito: es el mismo control, y
 * duplicar el CSS seria mantener dos veces lo mismo.
 */

export type PickerCoordinates = { latitude: number; longitude: number };

/**
 * Centro por defecto: LA ZONA DONDE ESTAN LAS FICHAS, no Buenos Aires.
 *
 * Arrancaba en Buenos Aires con el comentario de que era "una ciudad real", y eso mandaba al profe
 * de Cordoba a mirar un mapa a 700 km de su barrio: tenia que arrastrar el pin a mano hasta
 * encontrarlo, o creer que la ubicacion se habia tomado mal. Se vio en el telefono, en el alta: el
 * mapa mostraba BUENOS AIRES mientras las tres fichas publicadas estan en Villa Allende.
 */
const defaultCenter: PickerCoordinates = { latitude: -31.31, longitude: -64.2753 };

export function LocationPicker({
  value,
  onChange,
  onAddress,
  hint,
  footer
}: {
  value: PickerCoordinates | null;
  onChange: (coordinates: PickerCoordinates) => void;
  /** Avisa el barrio y la direccion que sugiere el mapa, para autocompletar. */
  onAddress?: (address: { neighborhood: string; address: string }) => void;
  hint?: string;
  footer?: string;
}) {
  const [locating, setLocating] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [status, setStatus] = useState(hint ?? "Usa tu ubicacion actual, toca el mapa o arrastra el pin.");
  const mapNode = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const geocodeRequestRef = useRef(0);

  // El mapa se monta una sola vez. Si los callbacks estuvieran en las
  // dependencias del efecto, cada render los cambiaria y el mapa se remontaria
  // perdiendo el pin: por eso van por ref.
  const onChangeRef = useRef(onChange);
  const onAddressRef = useRef(onAddress);
  useEffect(() => {
    onChangeRef.current = onChange;
    onAddressRef.current = onAddress;
  }, [onChange, onAddress]);

  async function reverseGeocode(point: PickerCoordinates) {
    const requestId = geocodeRequestRef.current + 1;
    geocodeRequestRef.current = requestId;
    setGeocoding(true);
    try {
      const params = new URLSearchParams({ lat: String(point.latitude), lon: String(point.longitude) });
      const response = await fetch(`/api/reverse-geocode?${params.toString()}`);
      if (!response.ok) throw new Error("No se pudo leer la direccion.");
      const result = (await response.json()) as { neighborhood?: string | null; address?: string | null };
      // Si mientras tanto se movio el pin otra vez, esta respuesta ya es vieja.
      if (geocodeRequestRef.current !== requestId) return;
      onAddressRef.current?.({ neighborhood: result.neighborhood ?? "", address: result.address ?? "" });
      setStatus(
        result.neighborhood || result.address
          ? "Ubicacion tomada y zona sugerida. Si no es exacta, arrastra el pin."
          : "Ubicacion tomada. Completa el barrio a mano."
      );
    } catch {
      if (geocodeRequestRef.current === requestId) {
        setStatus("Ubicacion tomada. No se pudo sugerir la zona; completala a mano.");
      }
    } finally {
      if (geocodeRequestRef.current === requestId) setGeocoding(false);
    }
  }

  function applyPoint(next: PickerCoordinates, message: string) {
    onChangeRef.current(next);
    markerRef.current?.setLngLat([next.longitude, next.latitude]);
    mapRef.current?.flyTo({ center: [next.longitude, next.latitude], zoom: 15 });
    setStatus(message);
    void reverseGeocode(next);
  }

  useEffect(() => {
    let cancelled = false;

    async function mountMap() {
      if (!mapNode.current) return;
      const maplibregl = await import("maplibre-gl");
      if (cancelled || !mapNode.current) return;

      const markerNode = document.createElement("span");
      markerNode.className = "venue-picker-marker";
      markerNode.innerHTML = "<i></i>";

      const start = value ?? defaultCenter;

      const map = new maplibregl.Map({
        container: mapNode.current,
        style: ESTILO_MAPA,
        center: [start.longitude, start.latitude],
        zoom: value ? 15 : 12.4,
        /* La atribucion estaba APAGADA (`attributionControl: false`), que es una de las dos cosas que
           los terminos del proveedor prohiben: sin credito, el sitio queda fuera de las condiciones del
           servicio y no hay ningun error que lo delate. Se muestra resumida en el boton (i). */
        attributionControl: { compact: true, customAttribution: ATRIBUCION_MAPA },
        dragPan: false,
        dragRotate: false,
        scrollZoom: false,
        touchZoomRotate: false,
        doubleClickZoom: false,
        keyboard: false
      });

      const marker = new maplibregl.Marker({ element: markerNode, draggable: true })
        .setLngLat([start.longitude, start.latitude])
        .addTo(map);

      marker.on("dragend", () => {
        const point = marker.getLngLat();
        applyPoint(
          { latitude: Number(point.lat.toFixed(6)), longitude: Number(point.lng.toFixed(6)) },
          "Ubicacion ajustada desde el pin."
        );
      });

      map.on("click", (event) => {
        applyPoint(
          { latitude: Number(event.lngLat.lat.toFixed(6)), longitude: Number(event.lngLat.lng.toFixed(6)) },
          "Ubicacion confirmada desde el mapa."
        );
      });

      mapRef.current = map;
      markerRef.current = marker;
    }

    void mountMap();
    return () => {
      cancelled = true;
      markerRef.current?.remove();
      mapRef.current?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setStatus("Tu navegador no permite tomar la ubicacion actual. Toca el mapa para marcar el punto.");
      return;
    }

    setLocating(true);
    setStatus("Buscando tu ubicacion actual...");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        applyPoint(
          {
            latitude: Number(position.coords.latitude.toFixed(6)),
            longitude: Number(position.coords.longitude.toFixed(6))
          },
          "Ubicacion actual tomada. Si no es exacta, arrastra el pin."
        );
        setLocating(false);
      },
      () => {
        setStatus("No se pudo tomar tu ubicacion. Toca el mapa o mueve el pin.");
        setLocating(false);
      },
      { enableHighAccuracy: true, maximumAge: 60000, timeout: 12000 }
    );
  }

  return (
    <div className="venue-picker">
      <div className="venue-location-tools">
        <button disabled={locating} onClick={useCurrentLocation} type="button">
          {locating ? <LoaderCircle className="button-spinner" size={16} /> : <LocateFixed size={16} />}
          {locating ? "Buscando ubicacion" : "Usar mi ubicacion actual"}
        </button>
        <span className={value ? "is-ready" : ""}>
          {geocoding ? "Leyendo zona" : value ? "Ubicacion lista" : "Falta la ubicacion"}
        </span>
      </div>
      <div className="venue-picker__map" ref={mapNode} />
      <p>{status}</p>
      {footer ? <small>{footer}</small> : null}
    </div>
  );
}
