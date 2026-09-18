"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import { LocateFixed, MapPinned, Share2 } from "lucide-react";
import { VenueMapPreview, VenueRow, VenueSpotlight } from "@/components/venues-marketplace";
import { VenuesEmptyMapPrompt } from "@/components/venues-empty-map-prompt";
import { VenuesMenuHub } from "@/components/venues-menu-hub";
import { VenuesPitchHero } from "@/components/venues-pitch-hero";
import { VenuesRegisterPanel } from "@/components/venues-register-panel";
import type { ArenaVenue } from "@/lib/types";
import { venueIsPro, type VenueGeoPoint } from "@/lib/venues/public-venue";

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
      <section className="venues-marketplace">
        <header>
          <div>
            <span>Sedes activas</span>
            <small>Toca un pin para ver fotos, precios y acceso a Maps.</small>
          </div>
          <strong>{marketplaceState}</strong>
        </header>
        {nearbyVenues.length ? (
          <VenueMap onSelectVenue={onPreviewVenue} selectedVenueId={activeVenueId} userLocation={venueLocation} venues={nearbyVenues} />
        ) : (
          <VenuesEmptyMapPrompt onRegisterVenue={onRegisterVenue} onUseLocation={onRequestLocation} />
        )}
        {nearbyVenues.length ? (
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
              {nearbyVenues.map((venue) => <VenueRow key={venue.id} onOpen={() => onOpenVenue(venue.id)} venue={venue} />)}
            </section>
          </>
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
