"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { LocateFixed, MapPinned, Search, Share2, X } from "lucide-react";
import { VenueMapPreview, VenueRow, VenueSpotlight } from "@/components/venues-marketplace";
import { VenuesEmptyMapPrompt } from "@/components/venues-empty-map-prompt";
import { VenuesMenuHub } from "@/components/venues-menu-hub";
import { VenuesPitchHero } from "@/components/venues-pitch-hero";
import { VenuesRegisterPanel } from "@/components/venues-register-panel";
import type { ArenaVenue, FieldMode } from "@/lib/types";
import { venueHeroImage, venueIsPro, type VenueGeoPoint } from "@/lib/venues/public-venue";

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

function VenuesNearbyEmptyState() {
  return (
    <section className="empty-arena-state">
      <span><MapPinned /></span>
      <div>
        <strong>No hay canchas registradas cerca</strong>
        <p>Se muestran solo sedes reales cargadas por usuarios. Registra la tuya para que aparezca en el mapa.</p>
      </div>
    </section>
  );
}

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
      {/* El buscador va ANTES del mapa porque su funcion es achicar el mapa, no al reves. */}
      {nearbyVenues.length > 1 ? (
        <section aria-label="Buscar y filtrar canchas" className="venue-filters">
          <label className="venue-filters__buscador">
            <Search size={16} />
            <input
              onChange={(event) => setBusqueda(event.target.value)}
              placeholder="Buscar por nombre o barrio"
              type="search"
              value={busqueda}
            />
            {busqueda ? (
              <button aria-label="Borrar la busqueda" onClick={() => setBusqueda("")} type="button">
                <X size={15} />
              </button>
            ) : null}
          </label>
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
        </section>
      ) : null}

      <section className="venues-marketplace">
        <header>
          <div>
            <span>Sedes activas</span>
            <small>Toca un pin para ver fotos, precios y acceso a Maps.</small>
          </div>
          <strong>{hayFiltros ? `${venuesFiltradas.length} de ${nearbyVenues.length}` : marketplaceState}</strong>
        </header>
        {venuesFiltradas.length ? (
          <VenueMap onSelectVenue={onPreviewVenue} selectedVenueId={activeVenueId} userLocation={venueLocation} venues={venuesFiltradas} />
        ) : (
          <VenuesEmptyMapPrompt onRegisterVenue={onRegisterVenue} onUseLocation={onRequestLocation} />
        )}
        {venuesFiltradas.length ? (
          <>
            {previewVenue ? (
              <VenueMapPreview
                onClose={onClearVenuePreview}
                onOpen={() => onOpenVenue(previewVenue.id)}
                venue={previewVenue}
              />
            ) : null}
            {selectedVenue ? (
              <VenueSpotlight venue={selectedVenue} />
            ) : (
              <section className="venue-select-hint">
                <MapPinned size={20} />
                <div>
                  <strong>Toca una sede del mapa</strong>
                  <span>Vas a ver una vista previa con fotos, precios, WhatsApp y Maps. Despues podes abrir la ficha completa.</span>
                </div>
              </section>
            )}
            <section className="venue-stack" aria-label="Canchas cercanas">
              {venuesFiltradas.map((venue) => <VenueRow key={venue.id} onOpen={() => onOpenVenue(venue.id)} venue={venue} />)}
            </section>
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
            </div>
          </section>
        ) : (
          <VenuesNearbyEmptyState />
        )}
      </section>
      {fixtureShareMessage ? <p className="venue-share-message">{fixtureShareMessage}</p> : null}
      <VenuesRegisterPanel open={showVenueForm} onToggle={onToggleVenueForm}>
        {registerForm}
      </VenuesRegisterPanel>
    </div>
  );
}
