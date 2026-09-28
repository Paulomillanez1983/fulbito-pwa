"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { LocateFixed, MapPinOff, MapPinned, Search, Share2, X } from "lucide-react";
import { VenueMapPreview, VenueRow, VenueSpotlight } from "@/components/venues-marketplace";
import { VenuesEmptyMapPrompt } from "@/components/venues-empty-map-prompt";
import { VenuesMenuHub } from "@/components/venues-menu-hub";
import { VenuesPitchHero } from "@/components/venues-pitch-hero";
import { VenuesRegisterPanel } from "@/components/venues-register-panel";
import type { ArenaVenue, FieldMode } from "@/lib/types";
import {
  distanceKm,
  hasVenueCoordinates,
  venueHeroImage,
  venueIsPro,
  type VenueGeoPoint
} from "@/lib/venues/public-venue";

const VenueMap = dynamic(() => import("@/components/venue-map").then((mod) => mod.VenueMap), {
  ssr: false,
  loading: () => null
});

type VenuePromoCopy = {
  badge: string;
  title: string;
  detail: string;
  renewal: string;
  amount: number;
};

type VenuesScreenProps = {
  fixtureShareMessage: string;
  nearbyVenues: ArenaVenue[];
  onClearVenuePreview: () => void;
  onFindVenue: () => void;
  onManageVenues: () => void;
  onOpenVenue: (venueId: string) => void;
  onPreviewVenue: (venueId: string) => void;
  onRegisterVenue: () => void;
  onRequestLocation: () => void;
  onShareVenues: () => void;
  onToggleVenueForm: () => void;
  ownerId?: string | null;
  previewVenue?: ArenaVenue;
  registerForm: ReactNode;
  selectedVenue?: ArenaVenue;
  showVenueForm: boolean;
  venueLocation: VenueGeoPoint | null;
  venueLocationStatus: string;
  venuePromo: VenuePromoCopy;
  venues: ArenaVenue[];
};

/*
 * `VenuesNearbyEmptyState` se elimino: solo informaba que no habia canchas y no ofrecia ninguna
 * accion. Su lugar lo toma `VenuesEmptyMapPrompt`, que ademas de explicar da las dos salidas utiles.
 * Dejar un componente sin usar es peor que borrarlo: parece disponible y no lo esta.
 */

export function VenuesScreen({
  fixtureShareMessage,
  nearbyVenues,
  onClearVenuePreview,
  onFindVenue,
  onManageVenues,
  onOpenVenue,
  onPreviewVenue,
  onRegisterVenue,
  onRequestLocation,
  onShareVenues,
  onToggleVenueForm,
  ownerId,
  previewVenue,
  registerForm,
  selectedVenue,
  showVenueForm,
  venueLocation,
  venueLocationStatus,
  venuePromo,
  venues
}: VenuesScreenProps) {
  const proVenueCount = nearbyVenues.filter(venueIsPro).length;
  const ownedVenueCount = ownerId ? venues.filter((venue) => venue.owner_id === ownerId).length : 0;
  const locationSummary = venueLocation
    ? `${nearbyVenues.length} sedes hasta 50 km`
    : venues.length
      ? `${venues.length} sedes cargadas`
      : "Mapa listo";
  const marketplaceState = venueLocation ? `${nearbyVenues.length} a 50 km` : "Activa ubicacion";
  const activeVenueId = previewVenue?.id ?? selectedVenue?.id;

  /*
   * BUSCADOR Y FILTROS.
   *
   * Con dos o tres canchas no hacen falta; con las que va a haber, la lista sola no alcanza: el que
   * busca "una de futbol 5 en su barrio" no puede leer cien fichas una por una.
   *
   * Y por la misma razon que en el mapa, el filtro se aplica TAMBIEN al mapa y no solo a la lista. Si
   * la lista se filtra y el mapa no, la misma pantalla dice dos cosas distintas al mismo tiempo, y el
   * que mira no sabe cual de las dos creer.
   */
  const [busqueda, setBusqueda] = useState("");
  const [formato, setFormato] = useState<FieldMode | "todos">("todos");
  const [soloConFoto, setSoloConFoto] = useState(false);

  /* Solo se ofrecen los formatos que existen de verdad entre las canchas cargadas: un filtro que no
     puede devolver nada es una promesa vacia. */
  const formatosDisponibles = useMemo(() => {
    const presentes = new Set<string>();
    nearbyVenues.forEach((venue) => (venue.field_modes ?? []).forEach((modo) => presentes.add(modo)));
    return (["5v5", "7v7", "11v11"] as FieldMode[]).filter((modo) => presentes.has(modo));
  }, [nearbyVenues]);

  const venuesFiltradas = useMemo(() => {
    const termino = busqueda.trim().toLowerCase();
    return nearbyVenues.filter((venue) => {
      if (termino) {
        const texto = `${venue.name} ${venue.neighborhood} ${venue.address ?? ""}`.toLowerCase();
        if (!texto.includes(termino)) return false;
      }
      if (formato !== "todos" && !(venue.field_modes ?? []).includes(formato)) return false;
      if (soloConFoto && !venueHeroImage(venue)) return false;
      return true;
    });
  }, [busqueda, formato, nearbyVenues, soloConFoto]);

  const hayFiltros = Boolean(busqueda.trim()) || formato !== "todos" || soloConFoto;
  const limpiarFiltros = () => {
    setBusqueda("");
    setFormato("todos");
    setSoloConFoto(false);
  };

  /*
   * LOS FILTROS APLICADOS, A LA VISTA Y CON SU BOTON DE SACAR.
   *
   * Baymard midio que dos de cada tres buscadores dejan los filtros aplicados invisibles: el usuario
   * ve pocos resultados, no entiende por que, y se va pensando que no hay oferta. Con el resumen
   * visible y removible, cada filtro se puede deshacer de un toque, sin abrir el panel.
   */
  const filtrosAplicados: Array<{ clave: string; etiqueta: string; quitar: () => void }> = [];
  if (busqueda.trim()) {
    filtrosAplicados.push({ clave: "busqueda", etiqueta: `"${busqueda.trim()}"`, quitar: () => setBusqueda("") });
  }
  if (formato !== "todos") {
    filtrosAplicados.push({
      clave: "formato",
      etiqueta: formato.replace("v", " vs "),
      quitar: () => setFormato("todos")
    });
  }
  if (soloConFoto) {
    filtrosAplicados.push({ clave: "foto", etiqueta: "Con foto", quitar: () => setSoloConFoto(false) });
  }

  /*
   * LA VISTA: LISTA O MAPA.
   *
   * El mapa ocupaba el lugar principal y empujaba el listado abajo del pliegue: habia que scrollear
   * una pantalla entera para ver la primera cancha. La lista pasa a ser la vista principal —es la que
   * se lee, se compara y se toca— y el mapa queda como vista secundaria, a un toque.
   */
  const [vista, setVista] = useState<"lista" | "mapa">("lista");
  const [orden, setOrden] = useState<"relevancia" | "distancia" | "precio">("relevancia");

  /* La distancia se calcula una vez y se muestra en cada tarjeta: sin ella, "cerca" no significa nada. */
  const conDistancia = useMemo(
    () =>
      venuesFiltradas.map((venue) => ({
        distancia:
          venueLocation && hasVenueCoordinates(venue) ? distanceKm(venueLocation, venue) : null,
        venue
      })),
    [venueLocation, venuesFiltradas]
  );

  const venuesOrdenadas = useMemo(() => {
    const lista = [...conDistancia];
    if (orden === "distancia") {
      lista.sort((a, b) => (a.distancia ?? Number.POSITIVE_INFINITY) - (b.distancia ?? Number.POSITIVE_INFINITY));
    } else if (orden === "precio") {
      lista.sort(
        (a, b) =>
          (a.venue.price_per_hour ?? Number.POSITIVE_INFINITY) -
          (b.venue.price_per_hour ?? Number.POSITIVE_INFINITY)
      );
    }
    return lista;
  }, [conDistancia, orden]);

  /*
   * LAS SIN UBICACION VAN AL FINAL, EN UN BLOQUE ROTULADO. NUNCA ESCONDIDAS.
   *
   * Antes desaparecian del directorio (ver el arreglo en `lib/arena-data.ts`). Ahora aparecen, pero
   * separadas: mezclarlas con las que tienen distancia rompe la lectura —no se puede comparar "a 2 km"
   * con "no sabemos donde queda"— y esconderlas deja al dueño sin entender por que su cancha no se ve.
   */
  const venuesConDistancia = venuesOrdenadas.filter((item) => item.distancia !== null);
  const venuesSinDistancia = venuesOrdenadas.filter((item) => item.distancia === null);

  const distanciaDe = (km: number | null) => {
    if (km === null) return null;
    return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1).replace(".", ",")} km`;
  };

  return (
    <div className="venues-screen-flow">
      <VenuesPitchHero />
      <VenuesMenuHub
        locationEnabled={Boolean(venueLocation)}
        nearbyCount={nearbyVenues.length}
        onFindVenue={onFindVenue}
        onManageVenues={onManageVenues}
        onRegisterVenue={onRegisterVenue}
        onShareVenues={onShareVenues}
        ownedVenueCount={ownedVenueCount}
        proVenueCount={proVenueCount}
        totalVenueCount={venues.length}
      />
      {/*
        EL BUSCADOR VA PRIMERO, ANTES DE TODO LO DEMAS.

        Baymard: en una pantalla de directorio, buscar es lo primero que se hace, y tenerlo abajo obliga
        a recorrer la pantalla antes de poder pedir lo que se vino a buscar. Con 3 canchas no se nota;
        con 300 decide si la pantalla sirve.

        Y lleva BOTON de buscar ademas de la tecla del teclado: en el celular mucha gente no asocia el
        "intro" del teclado con buscar y se queda esperando sin tocar nada. El boton dice que se puede
        hacer, con el dedo.
      */}
      {nearbyVenues.length > 1 ? (
        <section aria-label="Buscar y filtrar canchas" className="venue-filters">
          <form
            className="venue-filters__buscador"
            onSubmit={(event) => {
              event.preventDefault();
              setVista("lista");
            }}
          >
            <Search size={16} />
            <input
              onChange={(event) => setBusqueda(event.target.value)}
              placeholder="Barrio, nombre o dirección"
              type="search"
              value={busqueda}
            />
            {busqueda ? (
              <button aria-label="Borrar la busqueda" onClick={() => setBusqueda("")} type="button">
                <X size={15} />
              </button>
            ) : null}
            <button className="venue-filters__submit" type="submit">
              Buscar
            </button>
          </form>

          <div className="venue-filters__chips">
            {formatosDisponibles.map((modo) => (
              <button
                className={formato === modo ? "is-active" : ""}
                key={modo}
                onClick={() => setFormato(formato === modo ? "todos" : modo)}
                type="button"
              >
                {modo.replace("v", " vs ")}
              </button>
            ))}
            <button
              className={soloConFoto ? "is-active" : ""}
              onClick={() => setSoloConFoto((current) => !current)}
              type="button"
            >
              Con foto
            </button>
          </div>

          {/*
            LO QUE ESTA FILTRADO, DICHO EN VOZ ALTA Y CON SU BOTON DE SACAR.

            Dos de cada tres buscadores dejan los filtros invisibles, y el usuario ve pocos resultados
            sin entender por que: se va pensando que no hay oferta, cuando en realidad se filtro el
            mismo. Con el resumen a la vista, cada filtro se saca de un toque, sin abrir nada.
          */}
          {filtrosAplicados.length ? (
            <div className="venue-filters__aplicados">
              <span>Filtrando por</span>
              {filtrosAplicados.map((filtro) => (
                <button key={filtro.clave} onClick={filtro.quitar} type="button">
                  {filtro.etiqueta}
                  <X size={13} />
                </button>
              ))}
              <button className="venue-filters__limpiar" onClick={limpiarFiltros} type="button">
                Limpiar todo
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="venue-founder-public-banner" aria-label="Promocion para canchas y escuelas">
        <div>
          <span>{venuePromo.badge}</span>
          <strong>{venuePromo.title}</strong>
          <p>{venuePromo.detail} {venuePromo.renewal} Fulbito valida la sede en Google Maps antes de activar Pro.</p>
        </div>
        <button onClick={onRegisterVenue} type="button">
          Solicitar bonificacion
        </button>
      </section>
      <section className="venue-discovery-console">
        <div className="venue-discovery-console__copy">
          <span>Mapa barrial</span>
          <strong>Encontra sede, precio y contacto sin salir de Fulbito.</strong>
          <p>{venueLocationStatus}</p>
        </div>
        <div className="venue-discovery-console__actions">
          <button onClick={onRequestLocation} type="button">
            <LocateFixed size={17} />
            {venueLocation ? "Actualizar zona" : "Activar ubicacion"}
          </button>
          <button className="venue-share-directory" onClick={onShareVenues} type="button">
            <Share2 size={18} />
            <span>
              <strong>Compartir canchas</strong>
              <small>Enviar mapa a jugadores</small>
            </span>
          </button>
        </div>
        <div className="venue-discovery-console__stats">
          <article>
            <b>{locationSummary}</b>
            <small>{venueLocation ? "Radio real" : "Vista general"}</small>
          </article>
          <article>
            <b>{proVenueCount}</b>
            <small>Canchas PRO</small>
          </article>
          <article>
            <b>WhatsApp</b>
            <small>Consulta directa</small>
          </article>
        </div>
      </section>
      {/*
        LOS RESULTADOS. LA LISTA ES LA VISTA PRINCIPAL; EL MAPA, LA SECUNDARIA.

        Antes el mapa ocupaba el lugar de arriba y empujaba el listado mas alla del pliegue: habia que
        scrollear una pantalla entera antes de ver la primera cancha. Un mapa no se puede leer rapido
        —no dice precio, ni horario, ni telefono— asi que sirve para UBICARSE, no para ELEGIR. La lista
        si se lee, se compara y se toca, y por eso va primero; el mapa queda a un toque.
      */}
      <section className="venues-marketplace">
        <header className="venue-results-head">
          <div>
            {/* El conteo SIEMPRE visible: sin el, no se sabe si hay 3 canchas o 300, ni si el filtro
                dejo una sola. */}
            <strong>
              {venuesFiltradas.length === 1 ? "1 cancha" : `${venuesFiltradas.length} canchas`}
            </strong>
            <small>
              {hayFiltros ? `de ${nearbyVenues.length} · con filtros` : venueLocation ? "cerca tuyo" : "activa tu zona para ver distancias"}
            </small>
          </div>
          <div aria-label="Como ver los resultados" className="venue-view-switch" role="group">
            <button
              aria-pressed={vista === "lista"}
              className={vista === "lista" ? "is-active" : ""}
              onClick={() => setVista("lista")}
              type="button"
            >
              Lista
            </button>
            <button
              aria-pressed={vista === "mapa"}
              className={vista === "mapa" ? "is-active" : ""}
              onClick={() => setVista("mapa")}
              type="button"
            >
              <MapPinned size={15} />
              Mapa
            </button>
          </div>
        </header>

        {vista === "lista" && venueLocation && venuesFiltradas.length > 1 ? (
          <div aria-label="Ordenar resultados" className="venue-sort" role="group">
            <span>Ordenar:</span>
            {(["distancia", "precio"] as const).map((clave) => (
              <button
                aria-pressed={orden === clave}
                className={orden === clave ? "is-active" : ""}
                key={clave}
                onClick={() => setOrden(orden === clave ? "relevancia" : clave)}
                type="button"
              >
                {clave === "distancia" ? "Más cerca" : "Más barata"}
              </button>
            ))}
          </div>
        ) : null}

        {venuesFiltradas.length ? (
          <>
            {vista === "mapa" ? (
              <>
                <VenueMap
                  onSelectVenue={onPreviewVenue}
                  selectedVenueId={activeVenueId}
                  userLocation={venueLocation}
                  venues={venuesFiltradas}
                />
                {previewVenue ? (
                  <VenueMapPreview
                    onClose={onClearVenuePreview}
                    onOpen={() => onOpenVenue(previewVenue.id)}
                    venue={previewVenue}
                  />
                ) : null}
              </>
            ) : (
              <>
                {selectedVenue ? <VenueSpotlight venue={selectedVenue} /> : null}
                {venuesConDistancia.length ? (
                  <section aria-label="Canchas cerca" className="venue-stack">
                    {venuesConDistancia.map((item) => (
                      <VenueRow
                        distancia={distanciaDe(item.distancia)}
                        key={item.venue.id}
                        onOpen={() => onOpenVenue(item.venue.id)}
                        venue={item.venue}
                      />
                    ))}
                  </section>
                ) : null}
                {/*
                  LAS SIN UBICACION, AL FINAL Y CON SU PROPIO ROTULO.
                  No se mezclan con las que tienen distancia —no se puede comparar "a 2 km" con "no
                  sabemos donde queda"— y no se esconden: el dueño que todavia no cargo la direccion
                  tiene que poder ver que su cancha esta, y entender por que no aparece en el mapa.
                */}
                {venuesSinDistancia.length ? (
                  <section aria-label="Canchas sin ubicacion cargada" className="venue-stack venue-stack--sin-ubicar">
                    <header>
                      <MapPinOff size={16} />
                      <div>
                        <strong>Sin ubicación cargada</strong>
                        <span>Estas sedes están publicadas, pero todavía no cargaron dónde quedan.</span>
                      </div>
                    </header>
                    {venuesSinDistancia.map((item) => (
                      <VenueRow key={item.venue.id} onOpen={() => onOpenVenue(item.venue.id)} venue={item.venue} />
                    ))}
                  </section>
                ) : null}
              </>
            )}
          </>
        ) : hayFiltros && nearbyVenues.length ? (
          /* Hay canchas, pero ninguna cumple el filtro. Se dice ESO, con la salida a mano: un "no hay
             canchas registradas" a secas haria pensar que el barrio esta vacio, cuando lo que pasa es
             que el filtro quedo mas chico que la oferta. */
          <section className="empty-arena-state">
            <span><Search /></span>
            <div>
              <strong>Ninguna cancha coincide</strong>
              <p>Hay {nearbyVenues.length} sedes cargadas, pero ninguna cumple lo que pediste.</p>
              <button onClick={limpiarFiltros} type="button">Limpiar filtros</button>
              {/* Reencuadre, no callejon sin salida: si el filtro no encontro nada y hay pocas
                  canchas, la salida no es insistir con el filtro, es sumar oferta. Y es justo el
                  momento en que alguien que tiene una cancha piensa "aca falta la mia". */}
              <button className="empty-arena-state__cta" onClick={onRegisterVenue} type="button">
                Sumar mi cancha
              </button>
            </div>
          </section>
        ) : (
          /*
            SIN CANCHAS NO ES UN CARTEL: ES UNA SALIDA.

            Aca habia `VenuesNearbyEmptyState`, que solo decia "No hay canchas registradas cerca" — un
            callejon sin salida, justo el patron que la investigacion de UX marca como error (Baymard:
            la pantalla de "sin resultados" tiene que reencuadrar y ofrecer una accion, no informar).

            `VenuesEmptyMapPrompt` hace lo que corresponde: explica por que esta vacio y ofrece las dos
            cosas utiles — buscar por zona, y registrar la sede propia. Y es, de paso, el momento en que
            alguien que tiene una cancha piensa "aca falta la mia".
          */
          <VenuesEmptyMapPrompt onRegisterVenue={onRegisterVenue} onUseLocation={onRequestLocation} />
        )}
      </section>
      {fixtureShareMessage ? <p className="venue-share-message">{fixtureShareMessage}</p> : null}
      <VenuesRegisterPanel open={showVenueForm} onToggle={onToggleVenueForm}>
        {registerForm}
      </VenuesRegisterPanel>
    </div>
  );
}
