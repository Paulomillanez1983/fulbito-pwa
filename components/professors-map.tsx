"use client";

/*
 * LA HOJA DE ESTILOS DE MAPLIBRE, QUE FALTABA.
 *
 * No es opcional: sin ella los controles del mapa son HTML crudo. La atribucion —que es
 * obligatoria y por eso esta— se dibujaba como un parrafo enorme encima del mapa en vez de quedar
 * en el botoncito (i) de la esquina. En la captura del telefono se veia el credito gigante tapando
 * las calles, que es peor que no tener credito: parece un error de la app.
 *
 * Se importa aca y no en `globals.css` para que lo cargue solo la pantalla que usa el mapa, en vez
 * de engordar todas las hojas de la app con estilos de un mapa que la mayoria no abre.
 */
import "maplibre-gl/dist/maplibre-gl.css";

import { ATRIBUCION_MAPA, ESTILO_MAPA as ESTILO, FUENTE_MAPA as FUENTE, FUENTE_MAPA_FUERTE as FUENTE_FUERTE } from "@/lib/map-base";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { MapPinned } from "lucide-react";
import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import type { PublicProfessor } from "@/lib/professors";
import {
  RADIO_LISTA_KM,
  RADIO_MAPA_KM,
  disciplineLabel,
  distanceKm,
  palabrasDelMapa,
  professorInitials,
  professorKindLabel,
  professorPhotoUrl,
  professorWhatsAppLink,
  professorsWithLocation
} from "@/lib/professors";
import { PROFESSOR_ICON_SVG } from "@/lib/professor-icon";

/**
 * Mapa de profesores.
 *
 * El alta pedia la ubicacion "para aparecer en el mapa" y despues ese mapa no existia: el
 * profesor marcaba donde daba las clases y no habia donde verlo. Este es ese mapa.
 *
 * TRES CAMBIOS DE FONDO respecto de la version anterior:
 *
 * 1. LOS MOSAICOS SON LIBRES. Antes se consumia el basemap de CARTO sin API key y con la
 *    atribucion apagada, que son las dos cosas que sus terminos prohiben. Ahora el estilo sale de
 *    OpenFreeMap (datos de OpenStreetMap), que es gratis, no pide key, no tiene tope de vistas y
 *    permite uso comercial. La atribucion queda a la vista: es la condicion del servicio.
 *
 * 2. LOS PROFES SON UNA CAPA, NO MIL MARCadores. Antes habia un nodo del navegador por persona
 *    (un `document.createElement` con foto, birrete y popup cada uno). Con 300 andaba; con 3.000
 *    el telefono se caia. Ahora todos los profes van en UNA fuente GeoJSON agrupada por MapLibre:
 *    MapLibre decide cuantos chinches dibujar segun el zoom, y cuando hay muchos junta varios en
 *    un circulo con el numero. Es la diferencia entre "aguanta el barrio" y "aguanta la provincia".
 *
 * 3. EL MAPA SE PUEDE USAR. Antes estaba clavado a proposito (sin arrastre, sin zoom). Para
 *    buscar en serio hay que poder moverse, asi que se habilito.
 *
 * Lo que NO cambio: el marcador propio sigue siendo un nodo del navegador (hay uno solo, el de
 * "tu ubicacion", y no vale la pena meterlo en la capa), el mapa nunca desaparece aunque no haya
 * nadie publicado, y si MapLibre no carga se dibuja el plan B con los nombres.
 */

/** Donde se centra el mapa cuando no hay nigun profe y nadie dio su ubicacion. */
const CENTRO_POR_DEFECTO = { latitude: -34.6037, longitude: -58.3816 };

/* El estilo, la atribucion y las tipografias viven en `lib/map-base.ts` y este archivo los importa
   con los nombres de siempre para no tocar el resto.
 *
 * Antes estaban definidos ACA, y eso tuvo una consecuencia concreta: al construir el mapa de canchas
 * se copio el basemap de CARTO —el que estaba mal— porque era lo que habia a mano en las otras
 * pantallas. Un arreglo encerrado en un solo archivo no arregla nada: se vuelve a elegir el camino
 * equivocado apenas otra pantalla necesita un mapa. */
export { ATRIBUCION_MAPA };

const RADIO_TIERRA_KM = 6371;

const COLECCION_VACIA = { type: "FeatureCollection" as const, features: [] as unknown[] };

export type PuntoReferencia = {
  id: string;
  name: string;
  kind: string;
  latitude: number;
  longitude: number;
};

/**
 * Un circulo de verdad sobre la esfera, no un circulo dibujado en pantalla.
 *
 * La diferencia importa: un circulo en pantalla se deforma al hacer zoom y no representa los
 * kilometros que dice representar. Este se calcula con la formula de destino (rumbo y distancia
 * sobre la Tierra) y por eso el borde cae donde tiene que caer en cualquier zoom.
 */
function anilloKm(centro: { latitude: number; longitude: number }, radioKm: number, pasos = 72) {
  const anillo: Array<[number, number]> = [];
  const latRad = (centro.latitude * Math.PI) / 180;
  const lngRad = (centro.longitude * Math.PI) / 180;
  const angular = radioKm / RADIO_TIERRA_KM;

  for (let i = 0; i <= pasos; i += 1) {
    const rumbo = (i / pasos) * Math.PI * 2;
    const lat = Math.asin(
      Math.sin(latRad) * Math.cos(angular) + Math.cos(latRad) * Math.sin(angular) * Math.cos(rumbo)
    );
    const lng = lngRad + Math.atan2(
      Math.sin(rumbo) * Math.sin(angular) * Math.cos(latRad),
      Math.cos(angular) - Math.sin(latRad) * Math.sin(lat)
    );
    anillo.push([(lng * 180) / Math.PI, (lat * 180) / Math.PI]);
  }

  return anillo;
}

export function ProfessorsMap({
  professors,
  userLocation,
  foco,
  zonaKm = RADIO_MAPA_KM,
  radioListaKm = RADIO_LISTA_KM,
  referencias = [],
  tipo = null
}: {
  professors: PublicProfessor[];
  userLocation?: { latitude: number; longitude: number } | null;
  /**
   * El punto que el mapa tiene que mostrar cuando NO hay ubicacion de quien mira: la pagina
   * publica de un profe abre mirando donde da las clases, no mirando una ciudad por defecto.
   */
  foco?: { latitude: number; longitude: number } | null;
  /** Radio del mapa: hasta aca se dibuja. */
  zonaKm?: number | null;
  /** Radio de la lista de abajo. */
  radioListaKm?: number | null;
  /** Instituciones de OpenStreetMap, solo para ubicarse. No son fichas de Fulbito. */
  referencias?: PuntoReferencia[];
  /**
   * QUE TIPO DE FICHA SE ESTA MIRANDO. Cambia solo las palabras —el encabezado, el plural y el estado
   * vacio—, nunca el comportamiento.
   *
   * Sin esto, el mapa de una federacion o de un club decia "Donde dan las clases" y "1 profe en el
   * mapa": el texto estaba escrito para un profe particular y no miraba de que ficha se trataba. En el
   * perfil de una federacion eso se lee como que la app anda mal, y con razon.
   */
  tipo?: string | null;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const marcadorPropioRef = useRef<{ remove: () => void } | null>(null);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [listo, setListo] = useState(false);

  const puntos = useMemo(
    () =>
      professorsWithLocation(professors).map((professor) => ({
        coordinates: [professor.longitude, professor.latitude] as [number, number],
        professor
      })),
    [professors]
  );

  /**
   * Los que caen dentro del radio del mapa.
   *
   * Si no queda ninguno adentro se muestran todos y el encabezado lo dice. Un mapa sin marcadores
   * despues de pedir cercania parece una app rota, y justo en ese momento hace falta lo contrario:
   * ver que hay, aunque este lejos.
   */
  const enZona = useMemo(() => {
    if (!userLocation || !zonaKm) return null;
    return puntos.filter(
      (point) => distanceKm(userLocation, { latitude: point.professor.latitude, longitude: point.professor.longitude }) <= zonaKm
    );
  }, [puntos, userLocation, zonaKm]);

  const visibles = enZona && enZona.length ? enZona : puntos;
  const ampliado = enZona !== null && enZona.length === 0;

  /**
   * Una sola coleccion para todos los profes, ya agrupados por MapLibre.
   *
   * Los nombres de las propiedades van cortos a proposito (`n`, `b`, `i`, `d`, `w`, `p`): con
   * miles de puntos, cada letra se multiplica por miles y el JSON viaja al telefono.
   */
  const geojsonProfes = useMemo(() => {
    return {
      type: "FeatureCollection" as const,
      features: visibles.map((point) => ({
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: point.coordinates },
        properties: {
          n: point.professor.name,
          b: point.professor.neighborhood,
          i: professorInitials(point.professor.name),
          d: (point.professor.disciplines ?? []).filter(Boolean).map(disciplineLabel).join(" · "),
          w:
            professorWhatsAppLink(
              point.professor.phone,
              point.professor.name,
              point.professor.kind,
              point.professor.disciplines
            ) ?? "",
          p: professorPhotoUrl(point.professor) ?? "",
          k: point.professor.kind ?? "profe",
          /* El slug hace falta para poder ENLAZAR a la ficha cuando varios comparten la direccion: en
             ese caso el mapa no puede separarlos y la unica salida es la lista. */
          s: point.professor.slug ?? ""
        }
      }))
    };
  }, [visibles]);

  const geojsonReferencias = useMemo(() => {
    return {
      type: "FeatureCollection" as const,
      features: referencias.map((punto) => ({
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [punto.longitude, punto.latitude] as [number, number] },
        properties: { n: punto.name, k: punto.kind }
      }))
    };
  }, [referencias]);

  // 1. El mapa se crea una sola vez. Los datos entran despues, por los efectos de abajo.
  useEffect(() => {
    let cancelled = false;

    async function montarMapa() {
      if (!containerRef.current) return;
      try {
        const maplibregl = await import("maplibre-gl");
        if (cancelled || !containerRef.current) return;

        const map = new maplibregl.Map({
          container: containerRef.current,
          style: ESTILO,
          center: [CENTRO_POR_DEFECTO.longitude, CENTRO_POR_DEFECTO.latitude],
          zoom: 10.6,
          dragRotate: false,
          // La atribucion es obligatoria y no se toca: es la contraprestacion por usar un mapa
          // libre y gratuito. `compact` la resume en el boton (i) para que no tape el mapa.
          attributionControl: { compact: true, customAttribution: ATRIBUCION_MAPA }
        });

        map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");

        map.on("load", () => {
          if (cancelled) return;

          map.addSource("zonas", { type: "geojson", data: COLECCION_VACIA });
          map.addSource("referencias", { type: "geojson", data: COLECCION_VACIA });
          map.addSource("profes", {
            type: "geojson",
            data: COLECCION_VACIA,
            cluster: true,
            clusterRadius: 55,
            clusterMaxZoom: 14,
            maxzoom: 12
          });

          // Las zonas van primero: son el fondo sobre el que se leen los chinches.
          const colorZona: unknown = ["match", ["get", "km"], 15, "#f1c75b", "#38bdf8"];
          map.addLayer({
            id: "zonas-relleno",
            type: "fill",
            source: "zonas",
            paint: { "fill-color": colorZona as never, "fill-opacity": 0.05 }
          });
          map.addLayer({
            id: "zonas-borde",
            type: "line",
            source: "zonas",
            paint: {
              "line-color": colorZona as never,
              "line-width": 1,
              "line-dasharray": [3, 2],
              "line-opacity": 0.6
            }
          });

          /* Los puntos de referencia van apagados y sin nombre hasta que la persona se acerca.
             Son el barrio, no la oferta: si compiten con los chinches amarillos el mapa deja de
             decir lo que vino a decir. */
          map.addLayer({
            id: "referencias-punto",
            type: "circle",
            source: "referencias",
            minzoom: 9,
            paint: {
              "circle-radius": 3,
              "circle-color": "#8b93a7",
              "circle-opacity": 0.55,
              "circle-stroke-width": 1,
              "circle-stroke-color": "#05070d"
            }
          });
          map.addLayer({
            id: "referencias-nombre",
            type: "symbol",
            source: "referencias",
            minzoom: 13,
            layout: {
              "text-field": ["get", "n"],
              "text-font": FUENTE,
              "text-size": 10,
              "text-offset": [0, 1.1],
              "text-anchor": "top",
              "text-optional": true
            },
            paint: { "text-color": "#9aa3b8", "text-halo-color": "#05070d", "text-halo-width": 1 }
          });

          // Los agrupados: un circulo por grupo, con el numero adentro.
          map.addLayer({
            id: "profes-grupo",
            type: "circle",
            source: "profes",
            filter: ["has", "point_count"],
            paint: {
              "circle-color": ["step", ["get", "point_count"], "#f1c75b", 10, "#ffd98a", 50, "#38bdf8"],
              "circle-radius": ["step", ["get", "point_count"], 15, 10, 20, 50, 26],
              "circle-opacity": 0.92,
              "circle-stroke-width": 2,
              "circle-stroke-color": "#05070d"
            }
          });
          map.addLayer({
            id: "profes-grupo-numero",
            type: "symbol",
            source: "profes",
            filter: ["has", "point_count"],
            layout: {
              "text-field": ["get", "point_count_abbreviated"],
              "text-font": FUENTE_FUERTE,
              "text-size": 12
            },
            paint: { "text-color": "#05070d" }
          });

          // Los sueltos: el chinche con las iniciales. `text-allow-overlap` corta el calculo de
          // colisiones, que es lo que mas CPU come cuando hay mucha gente junta.
          map.addLayer({
            id: "profes-punto",
            type: "circle",
            source: "profes",
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-radius": 12,
              "circle-color": ["match", ["get", "k"], "club", "#f1c75b", "escuela", "#38bdf8", "federacion", "#c084fc", "#f1c75b"],
              "circle-stroke-width": 2,
              "circle-stroke-color": "#05070d"
            }
          });
          map.addLayer({
            id: "profes-punto-inicial",
            type: "symbol",
            source: "profes",
            filter: ["!", ["has", "point_count"]],
            layout: {
              "text-field": ["get", "i"],
              "text-font": FUENTE_FUERTE,
              "text-size": 10,
              "text-allow-overlap": true
            },
            paint: { "text-color": "#05070d" }
          });

          /* Agrupado: se acerca hasta que el grupo se abre. Es el gesto que todo el mundo espera
             de un mapa con chinches, y sin esto el numero es un callejon sin salida. */
          map.on("click", "profes-grupo", async (event) => {
            const feature = event.features?.[0];
            const grupo = feature?.properties?.cluster_id;
            const fuente = map.getSource("profes") as GeoJSONSource | undefined;
            const geometry = feature?.geometry;
            if (grupo === undefined || !fuente || geometry?.type !== "Point") return;

            const coordenadas = geometry.coordinates as [number, number];

            /*
              ANTES DE ACERCAR, SE MIRA SI ACERCAR SIRVE.
              El usuario lo reporto como "no funciona, no abre": con varios profes en la MISMA
              direccion —la misma cancha, el mismo club— el grupo no se puede partir. El algoritmo
              agrupa por cercania, y si los puntos estan exactamente en el mismo lugar no hay distancia
              que los separe: por mas que se acerque, siguen los dos en el mismo pixel y el segundo es
              inalcanzable. Acercar era un callejon sin salida disfrazado de solucion.
            */
            /* A CUANTOS METROS SE CONSIDERAN "EL MISMO LUGAR".
               No alcanza con "exactamente la misma coordenada": los datos reales muestran dos fichas
               a 13 METROS una de la otra —comparten la casa, no el numero— y a esa distancia tampoco
               hay zoom que las separe. Con una tolerancia de centimetros (1e-6 grados) esta salida no
               se habria activado nunca, que es el error que se encontro justamente por mirar los
               datos antes de dar el arreglo por bueno.
               40 metros es la referencia util: mas cerca que eso, los dos chinches caen a menos de un
               dedo de distancia y el segundo es inalcanzable. */
            const RADIO_MISMO_LUGAR_METROS = 40;
            const metrosEntre = (a: [number, number], b: [number, number]) => {
              const porGradoDeLatitud = 111_320;
              const dx = (a[0] - b[0]) * porGradoDeLatitud * Math.cos((a[1] * Math.PI) / 180);
              const dy = (a[1] - b[1]) * porGradoDeLatitud;
              return Math.hypot(dx, dy);
            };

            const hojas = await fuente.getClusterLeaves(Number(grupo), 25, 0);
            const mismoLugar =
              hojas.length > 1 &&
              hojas.every((hoja) => {
                const punto = (hoja.geometry as { coordinates?: [number, number] } | undefined)?.coordinates;
                return punto && metrosEntre(punto, coordenadas) <= RADIO_MISMO_LUGAR_METROS;
              });

            if (mismoLugar) {
              /* Se abre la lista: es la unica forma de que el segundo profe exista para el dedo. Cada
                 uno enlaza a su ficha, que es donde estan sus datos y su WhatsApp. */
              const caja = document.createElement("div");
              caja.className = "professor-map-popup";

              const titulo = document.createElement("strong");
              titulo.textContent =
                hojas.length === 2 ? "2 profes en esta dirección" : `${hojas.length} profes en esta dirección`;
              caja.appendChild(titulo);

              const aclaracion = document.createElement("small");
              aclaracion.textContent = "Dan clases en el mismo lugar. Elegí uno para ver su ficha.";
              caja.appendChild(aclaracion);

              for (const hoja of hojas) {
                const props = (hoja.properties ?? {}) as Record<string, unknown>;
                const slug = String(props.s ?? "");
                const nombre = String(props.n ?? "");
                if (!slug || !nombre) continue;
                const enlace = document.createElement("a");
                enlace.className = "professor-map-popup__hoja";
                enlace.href = `/p/${slug}`;
                enlace.textContent = nombre;
                caja.appendChild(enlace);
              }

              /*
                EL POPUP SE ANCLA POR ABAJO, O SEA QUE SE ABRE HACIA ARRIBA.

                Probado en el telefono: por defecto se abria hacia abajo y quedaba CORTADO por el borde
                del mapa —el grupo estaba en la mitad de abajo—, con los nombres de los dos profes
                fuera de la vista y la atribucion de OpenStreetMap montada encima. El arreglo abria,
                pero no se podia usar. Se vio solo mirando la pantalla del aparato; ninguna medicion
                del DOM lo habria mostrado, porque el popup existe completo, simplemente no entra.
              */
              new maplibregl.Popup({ anchor: "bottom", closeButton: true, maxWidth: "260px", offset: 16 })
                .setLngLat(coordenadas)
                .setDOMContent(caja)
                .addTo(map);
              return;
            }

            const zoom = await fuente.getClusterExpansionZoom(Number(grupo));
            map.easeTo({ center: coordenadas, zoom });
          });

          /* Suelto: la ficha minima, con la salida a WhatsApp. La foto vuelve aca: en el chinche
             no entra, pero en la ficha es lo primero que mira quien busca. */
          map.on("click", "profes-punto", (event) => {
            const feature = event.features?.[0];
            const geometry = feature?.geometry;
            if (geometry?.type !== "Point") return;
            const props = (feature?.properties ?? {}) as Record<string, unknown>;
            const coordenadas = geometry.coordinates as [number, number];

            const caja = document.createElement("div");
            caja.className = "professor-map-popup";

            /* La fila de arriba es la cara y el nombre.
               LA FOTO ACA NO ES ADORNO, ES REPARAR UNA PROMESA QUE EL CODIGO NO CUMPLIA: el
               comentario de arriba ya decia que la foto "vuelve" en la ficha, y la propiedad `p`
               viaja en CADA punto hasta el telefono... para que no la dibujara nadie. Es lo primero
               que mira quien busca, y es lo unico que distingue a dos profes del mismo barrio. */
            const fila = document.createElement("div");
            fila.className = "professor-map-popup__fila";
            caja.appendChild(fila);

            const foto = String(props.p ?? "");
            if (foto.startsWith("https://")) {
              const marco = document.createElement("span");
              marco.className = "professor-map-popup__foto";
              const imagen = document.createElement("img");
              imagen.alt = "";
              imagen.loading = "lazy";
              imagen.src = foto;
              marco.appendChild(imagen);
              fila.appendChild(marco);
            }

            const texto = document.createElement("div");
            texto.className = "professor-map-popup__texto";
            fila.appendChild(texto);

            const nombre = document.createElement("strong");
            nombre.textContent = String(props.n ?? "");
            texto.appendChild(nombre);

            /* El tipo va primero en la linea: es lo que hay que entender antes que nada, igual que
               en la placa y en la ficha publica. */
            const detalle = document.createElement("small");
            detalle.textContent = [professorKindLabel(String(props.k ?? "")), props.b, props.d]
              .filter(Boolean)
              .map(String)
              .join(" · ");
            texto.appendChild(detalle);

            const enlace = String(props.w ?? "");
            if (enlace.startsWith("https://")) {
              const whatsapp = document.createElement("a");
              whatsapp.href = enlace;
              whatsapp.target = "_blank";
              whatsapp.rel = "noopener noreferrer";
              whatsapp.textContent = "Escribir por WhatsApp";
              caja.appendChild(whatsapp);
            }

            new maplibregl.Popup({ closeButton: false, offset: 16 })
              .setLngLat(coordenadas)
              .setDOMContent(caja)
              .addTo(map);
          });

          for (const capa of ["profes-grupo", "profes-punto"]) {
            map.on("mouseenter", capa, () => {
              map.getCanvas().style.cursor = "pointer";
            });
            map.on("mouseleave", capa, () => {
              map.getCanvas().style.cursor = "";
            });
          }

          setListo(true);
        });

        mapRef.current = map;
      } catch {
        if (!cancelled) setMapUnavailable(true);
      }
    }

    montarMapa();

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      setListo(false);
    };
  }, []);

  // 2. Los datos entran y salen sin rehacer el mapa (antes cada cambio lo reconstruia entero).
  useEffect(() => {
    if (!listo) return;
    const fuente = mapRef.current?.getSource("profes") as GeoJSONSource | undefined;
    fuente?.setData(geojsonProfes as never);
  }, [listo, geojsonProfes]);

  useEffect(() => {
    if (!listo) return;
    const fuente = mapRef.current?.getSource("referencias") as GeoJSONSource | undefined;
    fuente?.setData(geojsonReferencias as never);
  }, [listo, geojsonReferencias]);

  /* 3. Las zonas y el encuadre. Con ubicacion, el mapa deja de mostrar el pais entero y pasa a
     mostrar lo que hay cerca de quien busca: se centra en su ubicacion y encuadra el circulo. */
  useEffect(() => {
    if (!listo) return;
    const map = mapRef.current;
    if (!map) return;

    const fuente = map.getSource("zonas") as GeoJSONSource | undefined;
    marcadorPropioRef.current?.remove();
    marcadorPropioRef.current = null;

    /*
     * El centro del encuadre es el de quien mira (el buscador) o, si no hay nadie mirando desde
     * ningun lado, el foco. El foco es la pagina publica de un profe: ahi no hay "tu ubicacion",
     * hay "aca doy las clases", y el mapa tiene que abrir mirando ese punto y no Buenos Aires.
     */
    const centro = userLocation ?? foco;
    if (!centro) {
      fuente?.setData(COLECCION_VACIA as never);

      /*
       * SIN UBICACION Y SIN FOCO, EL MAPA NO SE QUEDA EN BUENOS AIRES.
       *
       * Esto era un bug visible y tonto: si nadie dio su ubicacion y no hay un foco declarado, el
       * mapa se quedaba en el centro por defecto —Buenos Aires— mientras todas las fichas estaban
       * en Cordoba. El encabezado decia "1 profe en el mapa" y en el mapa no habia nadie: la
       * persona concluye, con razon, que la app anda mal.
       *
       * Ahora, en ese caso, el mapa se encuadra en las fichas. Que es lo que el titulo promete:
       * "donde dan las clases" tiene que mostrar donde dan las clases, no una ciudad cualquiera.
       */
      if (puntos.length) {
        let minLng = Infinity;
        let minLat = Infinity;
        let maxLng = -Infinity;
        let maxLat = -Infinity;
        for (const punto of puntos) {
          const [lng, lat] = punto.coordinates;
          minLng = Math.min(minLng, lng);
          maxLng = Math.max(maxLng, lng);
          minLat = Math.min(minLat, lat);
          maxLat = Math.max(maxLat, lat);
        }
        // Una ficha sola da una caja de area cero, y `fitBounds` con eso hace un zoom absurdo.
        // El margen le da barrio alrededor para que la ficha se entienda en contexto.
        const margen = 0.04;
        map.fitBounds(
          [
            [minLng - margen, minLat - margen],
            [maxLng + margen, maxLat + margen]
          ],
          { padding: 26, duration: 0, maxZoom: 12 }
        );
      }
      return;
    }

    const radios = [zonaKm, radioListaKm].filter((km): km is number => typeof km === "number" && km > 0);
    const unicos = [...new Set(radios)];

    fuente?.setData({
      type: "FeatureCollection",
      features: unicos.map((km) => ({
        type: "Feature",
        properties: { km },
        geometry: { type: "Polygon", coordinates: [anilloKm(centro, km)] }
      }))
    } as never);

    /* El marcador propio ("estas aca") SOLO se dibuja cuando hay ubicacion de quien mira. En la
       pagina publica de un profe no hay nadie mirando desde ningun lado: poner un pin verde ahi
       seria mentirle al que entra, porque ese punto es la cancha del profe, no donde esta el. */
    if (userLocation) {
      // El marcador propio sigue siendo un nodo del navegador: hay uno solo, no vale la pena
      // meterlo en la capa, y asi se puede estilar con el mismo circulo que usa el mapa de sedes.
      const nodo = document.createElement("span");
      nodo.className = "venue-user-marker";
      nodo.innerHTML = "<i></i>";
      marcadorPropioRef.current = { remove: () => nodo.remove() };

      void (async () => {
        const maplibregl = await import("maplibre-gl");
        if (mapRef.current !== map) return;
        const marcador = new maplibregl.Marker({ element: nodo, anchor: "center" })
          .setLngLat([userLocation.longitude, userLocation.latitude])
          .addTo(map);
        marcadorPropioRef.current = marcador;
      })();
    }

    // Encuadre al radio mas grande: el mapa tiene que decir "hasta aca llego", no "el primer profe
    // de la lista", que era lo que hacia antes. Cuando el centro es un foco (pagina publica) el
    // circulo todavia no tiene sentido como encuadre —alli no hay "hasta aca llego" de nadie—, asi
    // que se abre derecho sobre el punto, con el barrio a la vista.
    const mayor = unicos.length ? Math.max(...unicos) : (zonaKm ?? RADIO_MAPA_KM);
    const anillo = anilloKm(centro, userLocation ? mayor : Math.min(mayor, 6));
    const lngs = anillo.map(([lng]) => lng);
    const lats = anillo.map(([, lat]) => lat);
    map.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)]
      ],
      { padding: 22, duration: 0, maxZoom: userLocation ? 13 : 14 }
    );
  }, [listo, userLocation, foco, zonaKm, radioListaKm, puntos]);

  /* Las palabras cambian con el tipo de ficha que se mira; el mapa es exactamente el mismo. */
  /* `enZona` es la lista ya filtrada (o null si no hay ubicacion desde donde mirar): lo que decide el
     enunciado es si hay zona o no, no cuantos quedaron adentro. */
  const palabras = palabrasDelMapa(tipo, Boolean(enZona));

  // Ya no se esconde cuando no hay profes: el mapa es la pantalla, no un extra que aparece cuando
  // hay suerte. Si no hay chinches, el cartel de abajo explica que va a pasar y que hacer.
  return (
    <section className="venue-map-console professor-map-console">
      <div className="venue-map-head">
        <MapPinned size={18} />
        <div>
          <strong>{palabras.titulo}</strong>
          <span>
            {!visibles.length
              ? "Todavia no hay ninguno publicado"
              : ampliado
                ? `Ninguno a menos de ${zonaKm} km: te mostramos todos (${visibles.length})`
                : `${visibles.length} ${visibles.length === 1 ? palabras.singular : palabras.plural} ${enZona ? `a menos de ${zonaKm} km` : "en el mapa"}`}
            {referencias.length ? ` · ${referencias.length} punto${referencias.length === 1 ? "" : "s"} de referencia` : ""}
          </span>
        </div>
      </div>
      <div className="venue-map-canvas" ref={containerRef}>
        {/* El estado vacio va ADENTRO del mapa y no en lugar del mapa: es lo que enseña de que se
            trata la pantalla. Dice que va a pasar y que puede hacer el que mira, en ese orden. */}
        {!visibles.length ? (
          <div className="professor-map-vacio">
            <strong>{palabras.vacioTitulo}</strong>
            <p>{palabras.vacioTexto}</p>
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
