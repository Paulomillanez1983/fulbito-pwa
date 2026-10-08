"use client";

import { useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { CheckCircle2, Clock3, ExternalLink, ImagePlus, LoaderCircle, MapPin, ShieldCheck, Upload, XCircle } from "lucide-react";
import { FrameHiddenInputs, ImageFrameTuner, defaultImageFrame, framePreviewStyle } from "@/components/image-frame-controls";
import type { ImageFrameDraft } from "@/components/image-frame-controls";
import { formatAdminVenueDate, adminVenueOwnerLabel, venueRequestGoogleMapsUrl, venueRequestMetaText, type AdminProfile, type AdminVenue } from "@/lib/admin-venues";
import type { PaymentRequest, PaymentRequestStatus } from "@/lib/types";
import { formatPaymentMoney, paymentStatusMeta } from "@/lib/payments";
import { getPhoneCountry, normalizePhoneNational, southAmericanPhoneCountries, venueSurfaceLabel, venueSurfaceOptions, venueSurfacesFromStored } from "@/lib/venue-options";
import type { ImageFrameOptions } from "@/lib/image-optimizer";

const statusIcons: Record<PaymentRequestStatus, typeof Clock3> = {
  checkout_pending: Clock3,
  pending_review: Clock3,
  approved: CheckCircle2,
  rejected: XCircle,
  cancelled: XCircle
};

export function AdminVenuePhotoFrameField({ currentUrl }: { currentUrl?: string | null }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [filename, setFilename] = useState("");
  const [frame, setFrame] = useState<ImageFrameDraft>(() => defaultImageFrame("venue"));

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setFilename(file?.name ?? "");
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return file ? URL.createObjectURL(file) : null;
    });
  }

  return (
    <div className="admin-venue-frame-field">
      <label className="admin-ad-logo-field admin-venue-photo-field">
        <Upload size={16} />
        <span>{filename || (currentUrl ? "Reemplazar foto WebP" : "Cargar foto Pro")}</span>
        {/* `image/*`: la lista de formatos es un filtro del selector del telefono y esconde las HEIC antes de que lleguen a la app. */}
        <input accept="image/*" name="coverFile" onChange={onFileChange} type="file" />
        <FrameHiddenInputs frame={frame} name="coverFile" />
      </label>
      {preview || currentUrl ? (
        <div className="admin-venue-frame-preview">
          <span data-frame-shape={frame.shape} style={framePreviewStyle(frame)}>
            <img alt="" src={preview || currentUrl || ""} />
          </span>
          <ImageFrameTuner allowNoShape frame={frame} label="Corregir encuadre" onFrameChange={setFrame} variant="venue" />
        </div>
      ) : null}
    </div>
  );
}

export function frameForVenueDerivative(frameOptions: ImageFrameOptions | null | undefined, shape: ImageFrameOptions["shape"] = "none") {
  return { ...(frameOptions ?? {}), shape };
}

export function FlagCountrySelect({ defaultValue, name }: { defaultValue: string; name: string }) {
  const selected = getPhoneCountry(defaultValue);
  return (
    <label className="flag-country-select" title={`${selected.name} ${selected.dialCode}`}>
      <span>{selected.flag}</span>
      <select aria-label={`Pais del WhatsApp: ${selected.name}`} defaultValue={selected.iso} name={name}>
        {southAmericanPhoneCountries.map((country) => <option key={country.iso} value={country.iso}>{country.flag}</option>)}
      </select>
    </label>
  );
}

export function AdminVenuesDashboard({
  freeCount,
  pendingCount,
  pendingVenueCount,
  photoCount,
  proCount,
  totalCount
}: {
  freeCount: number;
  pendingCount: number;
  pendingVenueCount: number;
  photoCount: number;
  proCount: number;
  totalCount: number;
}) {
  return (
    <section className="admin-ops-dashboard admin-venues-dashboard" aria-label="Resumen de canchas">
      <article><MapPin size={18} /><div><strong>{totalCount}</strong><span>Canchas cargadas</span></div></article>
      <article><ShieldCheck size={18} /><div><strong>{freeCount}</strong><span>Gratis visibles</span></div></article>
      <article className={proCount ? "is-live" : ""}><ImagePlus size={18} /><div><strong>{proCount}</strong><span>Cancha Pro activa</span></div></article>
      <article className={pendingCount ? "is-hot" : ""}><Clock3 size={18} /><div><strong>{pendingCount}</strong><span>Pagos pendientes</span></div></article>
      <article><Upload size={18} /><div><strong>{photoCount}</strong><span>Con foto</span></div></article>
      <article><XCircle size={18} /><div><strong>{pendingVenueCount}</strong><span>Requieren revision</span></div></article>
    </section>
  );
}

export function AdminVenueRequestCard({
  busyId,
  onOpenProof,
  onReviewRequest,
  owner,
  request,
  venue
}: {
  busyId: string;
  onOpenProof: (request: PaymentRequest) => void;
  onReviewRequest: (request: PaymentRequest, status: "approved" | "rejected") => void;
  owner?: AdminProfile | null;
  request: PaymentRequest;
  venue?: AdminVenue | null;
}) {
  const meta = paymentStatusMeta[request.status];
  const StatusIcon = statusIcons[request.status];
  const busy = busyId === `review-${request.id}`;
  const promoText = venueRequestMetaText(request);
  const mapsUrl = venueRequestGoogleMapsUrl(request, venue);
  const proofBusy = busyId === `proof-${request.id}`;
  const hasProof = Boolean(request.proof_path);
  const hasMercadoPagoLink = Boolean(request.checkout_url);
  const canOpenPaymentEvidence = hasProof || hasMercadoPagoLink;
  const ownerName = adminVenueOwnerLabel(owner);

  return (
    <article className="admin-payment-card admin-ad-request-card">
      <header>
        <div className="admin-requester">
          <span>{ownerName[0] ?? "F"}</span>
          <div>
            <strong>{ownerName}</strong>
            <small>Solicitante</small>
          </div>
        </div>
        <b className={`payment-status payment-status--${meta.tone}`}><StatusIcon size={15} />{meta.label}</b>
      </header>
      <div className="admin-payment-card__body">
        <div>
          <span>Cancha destacada</span>
          <h2>{request.title}</h2>
          <strong>{formatPaymentMoney(request.amount)} / mes</strong>
          <small>{formatAdminVenueDate(request.created_at)} / {promoText || "membresia mensual estandar"}</small>
          {venue ? <p><MapPin size={15} /> {venue.name} / {venue.neighborhood} / {venue.phone || "sin WhatsApp"}</p> : null}
          {promoText ? <small>{promoText}</small> : null}
          {mapsUrl ? <a href={mapsUrl} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Ver ficha Google Maps</a> : <p>Sin link de Google Maps cargado.</p>}
        </div>
        <button disabled={proofBusy || !canOpenPaymentEvidence} onClick={() => onOpenProof(request)} type="button">
          {proofBusy ? <LoaderCircle className="button-spinner" size={17} /> : <ExternalLink size={17} />}
          {hasProof ? "Ver comprobante" : hasMercadoPagoLink ? "Ver Mercado Pago" : "Sin comprobante"}
        </button>
      </div>
      <div className="admin-review-actions">
        <button disabled={busy} onClick={() => onReviewRequest(request, "approved")} type="button">
          {busy ? <LoaderCircle className="button-spinner" size={17} /> : <ShieldCheck size={17} />}
          Aprobar Cancha Pro
        </button>
        <button disabled={busy} onClick={() => onReviewRequest(request, "rejected")} type="button"><XCircle size={17} />Rechazar</button>
      </div>
    </article>
  );
}

export function AdminVenueCard({
  busy,
  isPro,
  onUpdateVenue,
  owner,
  venue
}: {
  busy: boolean;
  isPro: boolean;
  onUpdateVenue: (event: FormEvent<HTMLFormElement>, venue: AdminVenue) => void;
  owner?: AdminProfile | null;
  venue: AdminVenue;
}) {
  const selectedModes = venueSurfacesFromStored(venue.field_modes, venue.surface);
  const formatPrices = venue.format_prices ?? {};
  const selectedPhoneCountry = getPhoneCountry(venue.phone_country_iso);
  const coverPreview = venue.hero_url || venue.card_url || venue.cover_url || venue.logo_url;

  return (
    <article className={`admin-venue-card ${isPro ? "is-pro" : "is-free"}`}>
      <div className="admin-venue-cover">
        {coverPreview ? <img alt="" src={coverPreview} /> : <ImagePlus size={26} />}
        <b>{isPro ? "Cancha Pro" : "Gratis"}</b>
      </div>
      <form onSubmit={(event) => onUpdateVenue(event, venue)}>
        <header>
          <div>
            <span>{venue.status}</span>
            <h3>{venue.name}</h3>
            <small>{adminVenueOwnerLabel(owner)} / creada {formatAdminVenueDate(venue.created_at)}</small>
          </div>
        </header>
        <div className="admin-venue-fields">
          <input defaultValue={venue.name} name="name" placeholder="Nombre" />
          <input defaultValue={venue.neighborhood} name="neighborhood" placeholder="Barrio" />
          <input defaultValue={venue.address ?? ""} name="address" placeholder="Direccion" />
          <div className="admin-venue-phone-row">
            <FlagCountrySelect defaultValue={selectedPhoneCountry.iso} name="phoneCountryIso" />
            <input defaultValue={venue.phone_national ?? normalizePhoneNational(venue.phone ?? "")} inputMode="tel" name="phoneNational" placeholder={selectedPhoneCountry.placeholder} />
          </div>
          <div className="admin-venue-mode-checks">
            {venueSurfaceOptions.map((option) => (
              <label key={option.value}>
                <input defaultChecked={selectedModes.includes(option.value)} name="surface" type="checkbox" value={option.value} />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
          <div className="admin-venue-price-grid">
            {venueSurfaceOptions.map((option) => (
              <label key={option.value}>
                <span>{venueSurfaceLabel(option.value)}</span>
                <input defaultValue={formatPrices[option.value] || (selectedModes.includes(option.value) ? venue.price_per_hour || "" : "")} inputMode="numeric" name={`price_${option.value}`} placeholder="Precio hora" />
              </label>
            ))}
          </div>
          <input defaultValue={venue.inscription_fee || ""} inputMode="numeric" name="reserveFee" placeholder="Sena de reserva opcional" />
          <input defaultValue={venue.open_hours ?? ""} name="openHours" placeholder="Horarios" />
          <input defaultValue={venue.google_maps_url ?? ""} name="googleMapsUrl" placeholder="Link de Google Maps" />
          <input defaultValue={venue.verification_note ?? ""} name="verificationNote" placeholder="Nota de verificacion" />
          <select defaultValue={venue.status} name="status">
            <option value="listed">Gratis visible</option>
            <option value="pending_pro">Pendiente Pro</option>
            <option value="verified">Verificada / Pro</option>
            <option value="paused">Pausada</option>
            <option value="rejected">Rechazada</option>
          </select>
          <AdminVenuePhotoFrameField currentUrl={venue.logo_url || venue.cover_url} />
        </div>
        <button disabled={busy} type="submit">
          {busy ? <LoaderCircle className="button-spinner" size={17} /> : <ShieldCheck size={17} />}
          Guardar cancha
        </button>
      </form>
    </article>
  );
}
