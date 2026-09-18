"use client";

import { ArrowRight, BadgeCheck, LocateFixed, MapPinned, Share2, ShieldCheck, Store, Users } from "lucide-react";

type VenuesMenuHubProps = {
  locationEnabled: boolean;
  nearbyCount: number;
  ownedVenueCount: number;
  proVenueCount: number;
  totalVenueCount: number;
  onFindVenue: () => void;
  onManageVenues: () => void;
  onRegisterVenue: () => void;
  onShareVenues: () => void;
};

export function VenuesMenuHub({
  locationEnabled,
  nearbyCount,
  ownedVenueCount,
  proVenueCount,
  totalVenueCount,
  onFindVenue,
  onManageVenues,
  onRegisterVenue,
  onShareVenues
}: VenuesMenuHubProps) {
  const visibleVenueCount = locationEnabled ? nearbyCount : totalVenueCount;

  return (
    <section className="venues-menu-hub" aria-label="Menu de canchas">
      <header>
        <span>Canchas</span>
        <div>
          <h2>Que queres hacer?</h2>
          <p>Elegis si venis a jugar, si queres registrar una sede o si ya gestionas tus canchas.</p>
        </div>
      </header>

      <div className="venues-menu-hub__actions">
        <button className="venues-menu-card venues-menu-card--find" onClick={onFindVenue} type="button">
          <span><LocateFixed size={20} /></span>
          <strong>Buscar</strong>
          <small>Mapa, precios y WhatsApp.</small>
          <b>{visibleVenueCount || "Mapa"} sedes</b>
          <ArrowRight size={17} />
        </button>

        <button className="venues-menu-card venues-menu-card--register" onClick={onRegisterVenue} type="button">
          <span><MapPinned size={20} /></span>
          <strong>Registrar sede</strong>
          <small>Alta guiada en 3 pasos.</small>
          <b>Gratis + Pro opcional</b>
          <ArrowRight size={17} />
        </button>

        <button className="venues-menu-card venues-menu-card--manage" onClick={onManageVenues} type="button">
          <span><Store size={20} /></span>
          <strong>Gestionar</strong>
          <small>{ownedVenueCount ? "Editar perfil, precios y Maps." : "Para duenos de cancha."}</small>
          <b>{ownedVenueCount ? `${ownedVenueCount} cargadas` : "Requiere login"}</b>
          <ArrowRight size={17} />
        </button>
      </div>

      <ol className="venues-menu-hub__steps" aria-label="Alta guiada de sede">
        <li><b>1</b><span>Datos</span></li>
        <li><b>2</b><span>Ubicacion</span></li>
        <li><b>3</b><span>Contacto</span></li>
      </ol>

      <div className="venues-menu-hub__metrics">
        <span><Users size={15} />{totalVenueCount} sedes cargadas</span>
        <span><BadgeCheck size={15} />{proVenueCount} Canchas PRO</span>
        <span><ShieldCheck size={15} />{locationEnabled ? "Zona activa" : "Ubicacion opcional"}</span>
        <button onClick={onShareVenues} type="button">
          <Share2 size={15} />
          Compartir canchas
        </button>
      </div>
    </section>
  );
}
